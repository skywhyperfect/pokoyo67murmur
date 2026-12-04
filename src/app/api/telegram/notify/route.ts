import type { Alert } from "@/app/api/alerts/route";
import { verifyAlert } from "@/lib/alertsig";
import { saveState, type Lang } from "@/lib/bot";
import { templateAlerts } from "@/lib/fallback";
import { rateLimited, tooMany } from "@/lib/ratelimit";
import { computeRisk, sanitizeScenario, scenarioKey } from "@/lib/risk";
import { getServerSupabase } from "@/lib/supabase";
import { botLink, sendMessage, telegramEnabled } from "@/lib/telegram";
import { waReplyButtons } from "@/lib/wabot";
import { waButtons, waEnabled } from "@/lib/whatsapp";

// Штаб → Telegram и WhatsApp: рассылка оповещений подписчикам бота по их сёлам.
// Риск пересчитывается здесь правилами (клиенту не доверяем). Текст ИИ берём, только если он подписан
// нашим /api/alerts; иначе — шаблон из тех же фактов.
export const maxDuration = 30;

export type NotifyResponse = {
  enabled: boolean; subscribers: number; notified?: number; villages?: number; link: string; error?: string;
  wa?: { enabled: boolean; subscribers: number; notified?: number; expired?: number };
};

async function countSubscribers() {
  const { count } = (await getServerSupabase()?.from("tg_subscribers").select("chat_id", { count: "exact", head: true }).not("village_id", "is", null)) ?? {};
  return count ?? 0;
}

async function countWa() {
  if (!waEnabled()) return { enabled: false, subscribers: 0 };
  const { count } = (await getServerSupabase()?.from("wa_subscribers").select("wa_id", { count: "exact", head: true }).not("village_id", "is", null)) ?? {};
  return { enabled: true, subscribers: count ?? 0 };
}

export async function GET() {
  const enabled = (telegramEnabled() || waEnabled()) && getServerSupabase() !== null;
  return Response.json({ enabled, subscribers: enabled ? await countSubscribers() : 0, link: botLink(), wa: await countWa() } satisfies NotifyResponse, { headers: { "Cache-Control": "no-store" } });
}

/** Защита от двойного нажатия: одну и ту же обстановку не рассылаем чаще раза в минуту. */
let last = { key: "", at: 0 };

export async function POST(request: Request) {
  if (rateLimited(request, "tg-notify", 6)) return tooMany();
  const db = getServerSupabase();
  if (!(telegramEnabled() || waEnabled()) || !db) return Response.json({ enabled: false, subscribers: 0, link: botLink() } satisfies NotifyResponse);

  let body: { scenario?: unknown; alerts?: (Alert & { sig?: unknown })[] };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Неверный запрос." }, { status: 400 });
  }
  const scenario = sanitizeScenario(body.scenario);
  const key = scenarioKey(scenario);
  if (last.key === key && Date.now() - last.at < 60_000) {
    return Response.json({ enabled: true, subscribers: await countSubscribers(), notified: 0, villages: 0, link: botLink(), error: "Эта обстановка уже разослана минуту назад." } satisfies NotifyResponse);
  }
  last = { key, at: Date.now() };
  await saveState(scenario);

  const targets = computeRisk(scenario).villages.filter((v) => v.level !== "low");
  const signed = new Map((Array.isArray(body.alerts) ? body.alerts : []).filter((a) => a && typeof a === "object" && verifyAlert(a)).map((a) => [a.villageId, a]));
  const texts = new Map(targets.map((t) => [t.village.id, signed.get(t.village.id) ?? templateAlerts([t]).alerts[0]]));

  const { data: subs, error } = await db.from("tg_subscribers").select("chat_id, village_id, lang").in("village_id", [...texts.keys()]);
  if (error) {
    console.error("tg notify select", error.message);
    return Response.json({ error: "База недоступна." }, { status: 502 });
  }

  let notified = 0;
  const list = (subs ?? []) as { chat_id: number; village_id: string; lang: Lang }[];
  // Лимит Telegram ~30 сообщений/с — шлём пачками по 25.
  for (let i = 0; i < list.length; i += 25) {
    const res = await Promise.all(
      list.slice(i, i + 25).map((s) => {
        const a = texts.get(s.village_id)!;
        const text =
          s.lang === "kk"
            ? `🚨 ТЖД ескертуі — «Сыр Сақшысы»\n\n${a.kk}\n\n📊 Толығырақ: /status · Көмек: /sos`
            : `🚨 Оповещение ДЧС — «Сыр Сақшысы»\n\n${a.ru}\n\n📊 Подробнее: /status · Помощь: /sos`;
        return sendMessage(s.chat_id, text);
      }),
    );
    notified += res.filter(Boolean).length;
    if (i + 25 < list.length) await new Promise((r) => setTimeout(r, 1000));
  }

  // WhatsApp: оповещение с кнопками ответа. Cloud API пропускает свободные сообщения только тем,
  // кто писал боту за последние 24 ч (иначе нужен одобренный шаблон) — таких считаем в expired.
  const wa = await countWa();
  if (wa.enabled) {
    const { data: waSubs } = await db.from("wa_subscribers").select("wa_id, village_id, lang").in("village_id", [...texts.keys()]);
    let ok = 0, expired = 0;
    for (const s of (waSubs ?? []) as { wa_id: string; village_id: string; lang: Lang }[]) {
      const a = texts.get(s.village_id)!;
      const body = s.lang === "kk" ? `🚨 ТЖД ескертуі — «Сыр Сақшысы»\n\n${a.kk}\n\nЖауап беріңіз:` : `🚨 Оповещение ДЧС — «Сыр Сақшысы»\n\n${a.ru}\n\nОтветьте штабу:`;
      const r = await waButtons(s.wa_id, body, waReplyButtons(s.lang));
      if (r.ok) ok++;
      else if (r.code === 131047) expired++;
    }
    Object.assign(wa, { notified: ok, expired });
  }

  return Response.json({ enabled: true, subscribers: await countSubscribers(), notified, villages: texts.size, link: botLink(), wa } satisfies NotifyResponse);
}

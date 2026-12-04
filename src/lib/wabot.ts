// WhatsApp-бот «Сыр Сақшысы» (Cloud API): подписка на село, оповещения штаба с кнопками
// «Я в безопасности» / «Нужна помощь», ответы помощника Покойо. Ответы жителей попадают в ленту штаба.
// Храним только номер WhatsApp, село и язык — для демо с номерами команды; /stop удаляет запись.
import { villages } from "@/data/syr";
import { addIncident, getState, statusText, type Lang } from "@/lib/bot";
import { limitedKey } from "@/lib/ratelimit";
import { getServerSupabase } from "@/lib/supabase";
import { askTyrna, isKk, villageRisk } from "@/lib/tyrna";
import { waButtons, waText } from "@/lib/whatsapp";

type Sub = { village_id: string | null; lang: Lang };
const L = (lang: Lang, kk: string, ru: string) => (lang === "kk" ? kk : ru);

export const WA_BTN = {
  safe: { id: "safe", kk: "✅ Мен қауіпсізмін", ru: "✅ Я в безопасности" },
  sos: { id: "sos", kk: "🆘 Көмек керек", ru: "🆘 Нужна помощь" },
  status: { id: "status", kk: "📊 Жағдай", ru: "📊 Обстановка" },
};
export const waReplyButtons = (lang: Lang) => [WA_BTN.safe, WA_BTN.sos, WA_BTN.status].map((b) => ({ id: b.id, title: b[lang] }));

async function getSub(wa: string): Promise<Sub | null> {
  const { data } = (await getServerSupabase()?.from("wa_subscribers").select("village_id, lang").eq("wa_id", wa).maybeSingle()) ?? {};
  return (data as Sub | null) ?? null;
}
async function saveSub(wa: string, patch: Partial<Sub>) {
  const now = new Date().toISOString();
  const { error } = (await getServerSupabase()?.from("wa_subscribers").upsert({ wa_id: wa, ...patch, last_in: now, updated_at: now })) ?? {};
  if (error) console.error("wa_subscribers upsert", error.message);
}

const villageList = (lang: Lang) =>
  villages.map((v, i) => `${i + 1}. ${lang === "kk" ? v.nameKk : v.nameRu}`).join("\n");

const askVillage = (wa: string, lang: Lang) =>
  waText(
    wa,
    L(
      lang,
      `Сәлеметсіз бе! Бұл — «Сыр Сақшысы», Сырдариядағы су тасқыны туралы ескерту.\nҚай ауылдасыз? Нөмірін не атын жазыңыз:\n\n${villageList(lang)}`,
      `Здравствуйте! Это «Сыр Сақшысы» — оповещения о паводке на Сырдарье.\nВ каком вы селе? Напишите номер или название:\n\n${villageList(lang)}`,
    ),
  );

const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-яәіңғүұқөһ0-9]/gi, "");

function findVillage(text: string) {
  const t = text.trim();
  const n = Number(t);
  if (Number.isInteger(n) && n >= 1 && n <= villages.length) return villages[n - 1];
  const k = norm(t);
  if (!k) return undefined;
  return villages.find((v) => v.id === t.toLowerCase() || norm(v.nameRu) === k || norm(v.nameKk) === k);
}

export type WaMessage = {
  from: string;
  type: string;
  text?: { body: string };
  interactive?: { type: string; button_reply?: { id: string; title: string } };
  button?: { payload?: string; text?: string };
};

export async function handleWaMessage(m: WaMessage) {
  const wa = m.from.replace(/\D/g, "");
  if (!wa || limitedKey(`wa|${wa}`, 15, 60_000)) return;
  const sub = await getSub(wa);
  const text = (m.text?.body ?? m.button?.text ?? "").trim();
  const lang: Lang = sub?.lang ?? (text && !isKk(text) && /[а-яё]/i.test(text) ? "ru" : "kk");
  const btn = m.interactive?.button_reply?.id ?? m.button?.payload;

  // START <село> — из ссылки wa.me на сайте; «стоп» — отписка.
  const lower = text.toLowerCase();
  if (/^(stop|стоп|тоқтат)/.test(lower)) {
    await getServerSupabase()?.from("wa_subscribers").delete().eq("wa_id", wa);
    return waText(wa, L(lang, "Жазылым тоқтатылды, нөміріңіз өшірілді.", "Подписка отменена, ваш номер удалён."));
  }
  const startArg = lower.startsWith("start") ? text.slice(5).trim() : null;
  const picked = startArg !== null ? findVillage(startArg) : !sub?.village_id ? findVillage(text) : undefined;
  if (picked) {
    await saveSub(wa, { village_id: picked.id, lang });
    return waButtons(
      wa,
      `${L(lang, "Жазылдыңыз:", "Вы подписаны на село:")} ${lang === "kk" ? picked.nameKk : picked.nameRu} ✅\n\n${await statusText(picked.id, lang)}\n\n${L(
        lang,
        "Штаб ескерту жіберсе — осында келеді. Кез келген сұрақ жазыңыз. Шығу: «стоп».",
        "Оповещения штаба придут сюда. Можно задать любой вопрос. Отписаться: «стоп».",
      )}`,
      waReplyButtons(lang),
    );
  }

  await saveSub(wa, sub ? {} : { lang });
  const villageId = sub?.village_id;
  if (!villageId) return askVillage(wa, lang);
  const v = villages.find((x) => x.id === villageId)!;

  if (btn === "sos") {
    if (limitedKey(`wa-sos|${wa}`, 3, 10 * 60_000)) return waText(wa, L(lang, "Сигналыңыз штабта бар. Қауіп төнсе — 112.", "Ваш сигнал уже в штабе. Если угроза жизни — 112."));
    const ok = await addIncident({ source: "sos", severity: "danger", villageId, title: `${v.nameRu}: нужна помощь (WhatsApp)`, detail: "Житель ответил «Нужна помощь» на оповещение в WhatsApp" });
    return waText(
      wa,
      ok
        ? L(lang, `🆘 Сигнал ТЖ штабына жіберілді (${v.nameKk}). Қауіпсіз жерге шығыңыз, телефонды өшірмеңіз. Өмірге қауіп төнсе — 112.`, `🆘 Сигнал отправлен в штаб ДЧС (${v.nameRu}). Выйдите в безопасное место, не выключайте телефон. Если угроза жизни — 112.`)
        : L(lang, "Штабқа жіберу сәтсіз болды. Бірден 112-ге қоңырау шалыңыз.", "Не удалось отправить в штаб. Сразу звоните 112."),
    );
  }
  if (btn === "safe") {
    if (!limitedKey(`wa-safe|${wa}`, 2, 10 * 60_000)) {
      await addIncident({ source: "safe", severity: "info", villageId, title: `${v.nameRu}: житель в безопасности (WhatsApp)`, detail: "Житель ответил «Я в безопасности» на оповещение в WhatsApp" });
    }
    return waText(wa, L(lang, "✅ Рақмет! Штаб сіздің қауіпсіз екеніңізді біледі.", "✅ Спасибо! Штаб знает, что вы в безопасности."));
  }
  if (btn === "status" || !text) return waButtons(wa, await statusText(villageId, lang), waReplyButtons(lang));

  // Свободный вопрос — помощник Покойо (ИИ) по фактам села.
  const { scenario } = await getState();
  const { text: answer } = await askTyrna([{ role: "user", content: text.slice(0, 1000) }], villageRisk(villageId, scenario), "\nПиши простым текстом, без Markdown.");
  return answer.length > 1000 ? waText(wa, answer) : waButtons(wa, answer, waReplyButtons(lang));
}

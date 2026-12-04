import { villages } from "@/data/syr";
import { rateLimited, tooMany } from "@/lib/ratelimit";
import { getServerSupabase, type IncidentRow } from "@/lib/supabase";

// Общая лента сигналов в штаб: SOS и фото с телефона жителя видны на экране штаба.
// Пишем только отсюда, после проверки; браузер может лишь читать (RLS).

const SOURCES = ["satellite", "sos", "safe", "photo"] as const;
const SEVERITIES = ["info", "warn", "danger"] as const;
/** Показываем сигналы за последние 6 часов — старые прогоны демо не засоряют штаб. */
const WINDOW_MS = 6 * 60 * 60 * 1000;

export async function GET() {
  const db = getServerSupabase();
  if (!db) return Response.json({ enabled: false, incidents: [] });
  const { data, error } = await db
    .from("incidents")
    .select("id, created_at, source, village_id, severity, title, detail")
    .gte("created_at", new Date(Date.now() - WINDOW_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) {
    console.error("incidents GET", error.message);
    return Response.json({ enabled: true, incidents: [], error: "База недоступна." }, { status: 502 });
  }
  return Response.json({ enabled: true, incidents: data as IncidentRow[] });
}

export async function POST(request: Request) {
  if (rateLimited(request, "incidents", 20)) return tooMany();
  const db = getServerSupabase();
  if (!db) return Response.json({ enabled: false });

  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return Response.json({ error: "Неверный запрос." }, { status: 400 });
  }
  const id = String(b.id ?? "");
  const source = SOURCES.find((s) => s === b.source);
  const severity = SEVERITIES.find((s) => s === b.severity);
  const village = villages.find((v) => v.id === b.villageId);
  const title = String(b.title ?? "").trim().slice(0, 200);
  const detail = String(b.detail ?? "").trim().slice(0, 600);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !source || !severity || !title) {
    return Response.json({ error: "Неверные данные сигнала." }, { status: 400 });
  }

  const { error } = await db.from("incidents").insert({
    id,
    source,
    severity,
    village_id: village?.id ?? null,
    title,
    detail,
    // Координаты села (демо). Реальная геопозиция телефона — следующий шаг, с согласия жителя.
    lat: village?.lat ?? null,
    lon: village?.lon ?? null,
  });
  // 23505 — такой id уже есть (повторная отправка), это не ошибка.
  if (error && error.code !== "23505") {
    console.error("incidents POST", error.message);
    return Response.json({ error: "Не удалось сохранить сигнал." }, { status: 502 });
  }
  return Response.json({ ok: true });
}

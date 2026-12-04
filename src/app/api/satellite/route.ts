import { Type } from "@google/genai";
import { rateLimited, tooMany } from "@/lib/ratelimit";
import { satCache } from "@/data/sat-cache";
import { satSites, snapshotUrl } from "@/data/satellite";
import { geminiErrorMessage, getAi, withFallback } from "@/lib/gemini";

// ИИ-детектор: Gemini Vision смотрит на реальный снимок Sentinel-2/Landsat участка Сырдарьи
// и ищет признаки ледового затора и выхода воды из русла. Если признаки есть — клиент
// автоматически поднимает сигнал в штаб ДЧС. Решение остаётся за человеком.

export type SatAnalysis = {
  usable: boolean;
  iceCoverPct: number;
  jamSigns: boolean;
  floodSigns: boolean;
  confidence: number;
  findingsRu: string;
  findingsKk: string;
  /** Сколько из независимых прогонов ИИ согласны с итогом, например «3/3». */
  votes?: string;
  /** saved — заранее проверенный прогон ИИ; live — анализ прямо сейчас; fallback — Gemini недоступен, показан сохранённый. */
  mode?: "saved" | "live" | "fallback";
  cached?: boolean;
  error?: string;
};

const schema = {
  type: Type.OBJECT,
  properties: {
    usable: { type: Type.BOOLEAN, description: "Река видна, снимок пригоден (не сплошные облака/снег)" },
    iceCoverPct: { type: Type.INTEGER, description: "Доля русла, покрытая льдом, 0–100" },
    jamSigns: { type: Type.BOOLEAN, description: "Есть признаки ледового затора: скопление/торошение льда, резкая граница лёд/вода, расширение русла выше" },
    floodSigns: { type: Type.BOOLEAN, description: "Вода вышла из русла: разливы на пойму, затопленные поля/старицы" },
    confidence: { type: Type.NUMBER, description: "Уверенность 0–1" },
    findingsRu: { type: Type.STRING, description: "Что видно, 2–3 предложения для дежурного ДЧС" },
    findingsKk: { type: Type.STRING, description: "То же кратко на казахском" },
  },
  required: ["usable", "iceCoverPct", "jamSigns", "floodSigns", "confidence", "findingsRu", "findingsKk"],
};

export async function POST(request: Request) {
  let siteId = "";
  let date = "";
  let layer: "S30" | "L30" = "S30";
  let live = false;
  try {
    const b = await request.json();
    siteId = String(b.siteId);
    date = String(b.date);
    layer = b.layer === "L30" ? "L30" : "S30";
    live = b.live === true;
  } catch {}
  const site = satSites.find((s) => s.id === siteId);
  if (!site || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return Response.json({ error: "Неверный участок или дата." }, { status: 400 });

  const cached = satCache[`${site.id}|${date}`];
  // По умолчанию — заранее проверенный прогон (мгновенно, не тратит квоту, на защите без сюрпризов).
  // Живой анализ — по кнопке «Перепроверить вживую».
  if (cached && !live) return Response.json({ ...cached, mode: "saved" } satisfies SatAnalysis);
  if (rateLimited(request, "satellite", 6)) return cached ? Response.json({ ...cached, cached: true, mode: "fallback" } satisfies SatAnalysis) : tooMany();
  const fallback = () => Response.json({ ...cached, cached: true, mode: "fallback" } satisfies SatAnalysis);
  const ai = getAi();
  if (!ai) return cached ? fallback() : Response.json({ error: "Нет ключа API." }, { status: 500 });

  const load = async (d: string, l: "S30" | "L30") => {
    const img = await fetch(snapshotUrl(site, d, l), { signal: AbortSignal.timeout(25_000) });
    if (!img.ok) throw new Error(String(img.status));
    return Buffer.from(await img.arrayBuffer()).toString("base64");
  };
  let image: string;
  let baseline: string;
  try {
    [baseline, image] = await Promise.all([load(site.baseline.date, site.baseline.layer), load(date, layer)]);
  } catch {
    if (cached) return fallback();
    return Response.json({ error: "Снимок NASA сейчас недоступен. Попробуйте ещё раз." }, { status: 502 });
  }

  try {
    const ask = () => withFallback((model) =>
      ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              { text: `СНИМОК 1 — эталон: тот же участок летом в межень (${site.baseline.date}), река в своём обычном русле.` },
              { inlineData: { mimeType: "image/jpeg", data: baseline } },
              { text: `СНИМОК 2 — анализируемая дата ${date}.` },
              { inlineData: { mimeType: "image/jpeg", data: image } },
              {
                text: `Оба снимка: Sentinel-2/Landsat HLS, натуральные цвета, ~30 м/пиксель, кадр ~20 км, участок Сырдарьи «${site.nameKk}», Кызылординская область.
Ты — аналитик ДЧС. Сравни СНИМОК 2 с эталоном. Главное: занимает ли вода или лёд на снимке 2 заметно БОЛЬШУЮ площадь, чем русло на эталоне
(широкое белое/серое ледяное поле или тёмная вода там, где летом сухая пойма, поля или берег) — это выход воды/льда из русла (floodSigns) и признак затора выше по течению (jamSigns).
Тонкий снег ровным слоем на полях и степи — не лёд в русле, его не считай. Если река на снимке 2 не видна (облака, дымка) — usable=false.
Оцени долю русла подо льдом. В findingsRu опиши, ГДЕ на кадре (север/юг/восток/запад) и насколько вода/лёд вышли за летнее русло. Не выдумывай.`,
              },
            ],
          },
        ],
        config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
      }),
    );
    // Три независимых прогона параллельно, итог — большинством голосов:
    // один ответ модели может «моргнуть», голосование делает детектор устойчивым.
    const runs = (await Promise.allSettled([ask(), ask(), ask()]))
      .filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof ask>>> => r.status === "fulfilled")
      .map((r) => JSON.parse(r.value.text ?? "{}") as SatAnalysis)
      .filter((a) => typeof a.usable === "boolean");
    if (runs.length === 0) throw new Error("no successful runs");
    const alarm = (a: SatAnalysis) => a.usable && (a.jamSigns || a.floodSigns);
    const yes = runs.filter(alarm);
    const majorityAlarm = yes.length * 2 > runs.length;
    const agree = majorityAlarm ? yes : runs.filter((a) => !alarm(a));
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const pick = agree[0];
    return Response.json({
      ...pick,
      jamSigns: majorityAlarm && agree.filter((a) => a.jamSigns).length * 2 >= agree.length,
      floodSigns: majorityAlarm && agree.filter((a) => a.floodSigns).length * 2 >= agree.length,
      // Процент льда — из того же прогона, чей текст показываем, чтобы цифра и текст совпадали.
      confidence: median(agree.map((a) => a.confidence)),
      votes: `${agree.length}/${runs.length}`,
      mode: "live",
    } satisfies SatAnalysis);
  } catch (err) {
    console.error(err);
    // Gemini недоступен — отдаём сохранённый анализ этого же кадра (помечен cached).
    if (cached) return fallback();
    return Response.json({ error: geminiErrorMessage(err) }, { status: 502 });
  }
}

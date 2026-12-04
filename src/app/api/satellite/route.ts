import { Type } from "@google/genai";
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
  try {
    const b = await request.json();
    siteId = String(b.siteId);
    date = String(b.date);
    layer = b.layer === "L30" ? "L30" : "S30";
  } catch {}
  const site = satSites.find((s) => s.id === siteId);
  if (!site || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return Response.json({ error: "Неверный участок или дата." }, { status: 400 });

  const ai = getAi();
  if (!ai) return Response.json({ error: "Нет ключа API." }, { status: 500 });

  let image: string;
  try {
    const img = await fetch(snapshotUrl(site, date, layer), { signal: AbortSignal.timeout(25_000) });
    if (!img.ok) throw new Error(String(img.status));
    image = Buffer.from(await img.arrayBuffer()).toString("base64");
  } catch {
    return Response.json({ error: "Снимок NASA сейчас недоступен. Попробуйте ещё раз." }, { status: 502 });
  }

  try {
    const res = await withFallback((model) =>
      ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType: "image/jpeg", data: image } },
              {
                text: `Спутниковый снимок (Sentinel-2/Landsat HLS, натуральные цвета, ~30 м/пиксель, ширина кадра ~20 км) участка реки Сырдарья «${site.nameKk}», Кызылординская область, дата ${date}.
Ты — аналитик ДЧС. Оцени ледовую обстановку: долю русла подо льдом (лёд — белый/светло-серый, открытая вода — тёмная/зеленовато-серая), признаки ледового затора и выхода воды из русла.
Учитывай: зимой снег на берегах тоже белый — не путай его со льдом в русле. Если река не видна (облака, сплошной снег) — usable=false.
Будь осторожен: если признаки неочевидны, jamSigns=false и низкая уверенность. Не выдумывай.`,
              },
            ],
          },
        ],
        config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
      }),
    );
    return Response.json(JSON.parse(res.text ?? "{}") as SatAnalysis);
  } catch (err) {
    console.error(err);
    return Response.json({ error: geminiErrorMessage(err) }, { status: 502 });
  }
}

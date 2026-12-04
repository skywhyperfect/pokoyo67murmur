import { Type } from "@google/genai";
import { AIR_TEMP, DISCHARGE, KOKSARAI, SHYMKENT_TEMP, TEMP_DROP, jamSites } from "@/data/syr";
import { parseWhatIf } from "@/lib/fallback";
import { geminiErrorMessage, getAi, withFallback } from "@/lib/gemini";
import { sanitizeScenario, type Scenario } from "@/lib/risk";

// Агент «Что будет, если…»: вводная словами (рус/каз) → ИИ переводит её в параметры сценария.
// Дальше риск пересчитывают те же правила — ИИ не рисует зону затопления сам.

export type WhatIfResponse = { scenario?: Scenario; changesRu?: string[]; changesKk?: string[]; cached?: boolean; error?: string };

const schema = {
  type: Type.OBJECT,
  properties: {
    dischargeM3s: { type: Type.INTEGER, description: `Итоговый сброс Шардары, м³/с (${DISCHARGE.min}–${DISCHARGE.max})` },
    koksaraiPct: { type: Type.INTEGER, description: `Заполнение Коксарая, % (${KOKSARAI.min}–${KOKSARAI.max})` },
    airTempC: { type: Type.INTEGER, description: `Температура воздуха в Кызылординской обл., °C (${AIR_TEMP.min}–${AIR_TEMP.max})` },
    tempDropC: { type: Type.INTEGER, description: `Похолодание за 3 суток, °C (${TEMP_DROP.min}–${TEMP_DROP.max})` },
    shymkentTempC: { type: Type.INTEGER, description: `Температура в Шымкенте/Туркестанской обл., °C (${SHYMKENT_TEMP.min}–${SHYMKENT_TEMP.max})` },
    jamSite: { type: Type.STRING, enum: jamSites.map((j) => j.id) },
    climate: { type: Type.STRING, enum: ["norm", "anomaly"] },
    soilSaturated: { type: Type.BOOLEAN },
    changesRu: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Что изменено, кратко, по пунктам, на русском" },
    changesKk: { type: Type.ARRAY, items: { type: Type.STRING }, description: "То же на казахском" },
  },
  required: ["dischargeM3s", "koksaraiPct", "airTempC", "tempDropC", "shymkentTempC", "jamSite", "climate", "soilSaturated", "changesRu", "changesKk"],
};

export async function POST(request: Request) {
  let text = "";
  let current: Scenario;
  try {
    const b = await request.json();
    text = String(b.text ?? "").slice(0, 600);
    current = sanitizeScenario(b.scenario);
  } catch {
    return Response.json({ error: "Неверный запрос." }, { status: 400 });
  }
  if (!text.trim()) return Response.json({ error: "Напишите вводную." }, { status: 400 });

  const ai = getAi();
  if (!ai) return Response.json({ ...parseWhatIf(text, current), cached: true } satisfies WhatIfResponse);

  const { photoVillages, ...params } = current;
  const prompt = `Текущие параметры модели паводка на Сырдарье: ${JSON.stringify(params)}
Места заторов (jamSite): ${jamSites.map((j) => `${j.id} = ${j.labelRu}`).join("; ")}.
Вводная от дежурного (может быть на русском или казахском): «${text}»

Верни ИТОГОВЫЕ значения всех параметров после вводной. Что не упомянуто — оставь как было.
«Увеличила на 400» — прибавь к текущему значению. «Затор у Тасбогета» — jamSite=tasboget. «Затор убрали» — none.
«Аномальный год», «быстрое таяние ледников», «ливни в горах» — climate=anomaly. «Почва перенасыщена» — soilSaturated=true.
«Резко похолодало до −15 после оттепели» — airTempC=-15 и tempDropC = разница. Если место затора не из списка — выбери ближайшее по течению и скажи об этом в changesRu.`;

  try {
    const res = await withFallback((model) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0 },
      }),
    );
    const out = JSON.parse(res.text ?? "{}");
    return Response.json({
      scenario: sanitizeScenario(out, { ...current, photoVillages }),
      changesRu: Array.isArray(out.changesRu) ? out.changesRu.map(String).slice(0, 8) : [],
      changesKk: Array.isArray(out.changesKk) ? out.changesKk.map(String).slice(0, 8) : [],
    } satisfies WhatIfResponse);
  } catch (err) {
    // ИИ недоступен — разбираем вводную простыми правилами (числа и ключевые слова).
    console.warn("whatif fallback:", geminiErrorMessage(err));
    return Response.json({ ...parseWhatIf(text, current), cached: true } satisfies WhatIfResponse);
  }
}

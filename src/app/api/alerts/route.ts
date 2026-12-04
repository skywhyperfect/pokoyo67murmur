import { Type } from "@google/genai";
import { AIR_TEMP, DISCHARGE, KOKSARAI, jamSites } from "@/data/syr";
import { geminiErrorMessage, getAi, withFallback } from "@/lib/gemini";
import { computeRisk, levelLabel, zoneOf, type Scenario } from "@/lib/risk";

// ИИ НЕ решает, где опасно: риск пересчитывается здесь же правилами (клиенту не доверяем).
// ИИ пишет сводку для штаба и личные оповещения жителям на казахском и русском.

export type Alert = { villageId: string; kk: string; ru: string };
export type AlertsResponse = { summary: string[]; alerts: Alert[]; cached?: boolean; error?: string };

const schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.ARRAY,
      description: "3 коротких пункта для штаба ДЧС на русском: где действовать первым и почему",
      items: { type: Type.STRING },
    },
    alerts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          villageId: { type: Type.STRING },
          kk: { type: Type.STRING, description: "Оповещение жителям на казахском, до 320 символов" },
          ru: { type: Type.STRING, description: "То же на русском, до 320 символов" },
        },
        required: ["villageId", "kk", "ru"],
      },
    },
  },
  required: ["summary", "alerts"],
};

const SYSTEM = `Ты — модуль оповещения системы «Сыр Сақшысы» для ДЧС Кызылординской области.
Уровни риска уже посчитаны правилами по данным гидропостов — НЕ меняй их и не выдумывай новых фактов. История дамб (прорывы в прошлом) — это фактор уязвимости, а не текущее событие: не пиши, что дамба прорвана сейчас.
Для каждого села из списка напиши SMS-оповещение жителям (казахский — главный, плюс русский), до 320 символов каждое:
что происходит (простыми словами), когда ожидается пик, куда идти (эвакопункт из данных: в казахском тексте — эвакопункт_kk, в русском — эвакопункт_ru), что взять (документы, лекарства, вода, телефон), что сделать со скотом (место из данных), какую дорогу не использовать (размываемая_дорога_обойти). Начни с зоны (Қызыл/Сары аймақ).
Тон спокойный и чёткий, без паники. Казахский — естественный, как говорят в ауле, без канцелярита. В конце: «Төтенше жағдайда: 112».
Сводка для штаба: 3 пункта на русском, по приоритету, со ссылкой на сёла и причины; упомяни критические объекты (больницы, ЛЭП, скотомогильники — риск заражения воды сибирской язвой) и число домов с пожилыми/инвалидами для бригад.`;

function parseScenario(body: unknown): Scenario | null {
  const b = (body as { scenario?: Partial<Scenario> })?.scenario ?? {};
  const q = Number(b.dischargeM3s);
  const jam = String(b.jamSite ?? "none");
  const kok = Number(b.koksaraiPct ?? KOKSARAI.normal);
  const t = Number(b.airTempC ?? AIR_TEMP.normal);
  if (!Number.isFinite(q) || q < DISCHARGE.min || q > DISCHARGE.max) return null;
  if (!jamSites.some((j) => j.id === jam)) return null;
  if (!Number.isFinite(kok) || kok < KOKSARAI.min || kok > KOKSARAI.max) return null;
  if (!Number.isFinite(t) || t < AIR_TEMP.min || t > AIR_TEMP.max) return null;
  return { dischargeM3s: q, jamSite: jam, koksaraiPct: kok, airTempC: t };
}

export async function POST(request: Request) {
  let scenario: Scenario | null = null;
  try {
    scenario = parseScenario(await request.json());
  } catch {}
  if (!scenario) return Response.json({ error: "Неверный сценарий." }, { status: 400 });

  const risk = computeRisk(scenario);
  const targets = risk.villages
    .filter((v) => v.level !== "low")
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  if (targets.length === 0) {
    return Response.json({ summary: ["Угрозы нет: все сёла в зелёной зоне. Продолжать мониторинг."], alerts: [] } satisfies AlertsResponse);
  }

  const facts = targets.map((t) => ({
    villageId: t.village.id,
    село: `${t.village.nameKk} (${t.village.district})`,
    уровень: `${levelLabel[t.level].kk} / ${levelLabel[t.level].ru}`,
    пик_через_часов: t.hoursToPeak,
    причины: t.reasons,
    эвакопункт_kk: t.village.evacKk,
    эвакопункт_ru: t.village.evacRu,
    скот: t.village.livestockKk,
    население: t.village.population,
    зона: zoneOf(t.level).ru,
    размываемая_дорога_обойти: t.village.roadRiskRu,
    объекты_под_угрозой: t.village.objects.map((o) => o.nameRu),
    домов_с_пожилыми_и_инвалидами: t.village.vulnerableHomes,
  }));
  const posts = risk.posts.map((p) => `${p.name}: ${p.levelCm}/${p.dangerCm} см${p.overDanger ? " (ВЫШЕ ОПАСНОГО)" : ""}`);
  const prompt = `Сценарий: сброс Шардары ${scenario.dischargeM3s} м³/с (с учётом Коксарая ${scenario.koksaraiPct}% — ${risk.effectiveQ} м³/с); температура воздуха ${scenario.airTempC} °C; затор: ${jamSites.find((j) => j.id === scenario.jamSite)?.label}.
Гидропосты: ${posts.join("; ")}.
Сёла под угрозой (данные правил): ${JSON.stringify(facts)}`;

  const ai = getAi();
  if (!ai) return Response.json({ summary: [], alerts: [], error: "Нет ключа API." } satisfies AlertsResponse, { status: 500 });

  try {
    const res = await withFallback((model) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: { systemInstruction: SYSTEM, responseMimeType: "application/json", responseSchema: schema, temperature: 0.4 },
      }),
    );
    const data = JSON.parse(res.text ?? "{}") as AlertsResponse;
    const allowed = new Set(targets.map((t) => t.village.id));
    const alerts = (data.alerts ?? []).filter((a) => allowed.has(a.villageId)).slice(0, 6);
    return Response.json({ summary: (data.summary ?? []).slice(0, 3), alerts } satisfies AlertsResponse);
  } catch (err) {
    console.error(err);
    return Response.json({ summary: [], alerts: [], error: geminiErrorMessage(err) } satisfies AlertsResponse, { status: 502 });
  }
}

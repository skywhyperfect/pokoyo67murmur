import { rateLimited, tooMany } from "@/lib/ratelimit";
import { Type } from "@google/genai";
import { jamSites, objectLabelKk } from "@/data/syr";
import { geminiErrorMessage, getAi, withFallback } from "@/lib/gemini";
import { templateAlerts } from "@/lib/fallback";
import { signAlert } from "@/lib/alertsig";
import { computeRisk, levelLabel, sanitizeScenario, zoneOf, type Scenario } from "@/lib/risk";

// ИИ НЕ решает, где опасно: риск пересчитывается здесь же правилами (клиенту не доверяем).
// ИИ пишет сводку для штаба и личные оповещения жителям на казахском и русском.

/** sig — подпись сервера: в Telegram рассылаются только тексты, написанные здесь. */
export type Alert = { villageId: string; kk: string; ru: string; sig?: string };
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
что происходит (простыми словами), когда ожидается пик, куда идти (эвакопункт из данных: в казахском тексте — эвакопункт_kk, в русском — эвакопункт_ru), что взять (документы, лекарства, вода, телефон), что сделать со скотом (место из скот_kk), какую дорогу не использовать (дорога_обойти_kk в казахском, дорога_обойти_ru в русском). Начни с зоны (Қызыл/Сары аймақ; если зона «Ложное затишье» — начни с «Жалған тыныштық»: вода упала из-за затора выше, к реке не возвращаться, волна при прорыве).
Люди не уходят не потому, что не верят, а потому, что жалко скот и дом. Поэтому сразу после зоны и пика ответь на главный барьер: куда перегнать скот (скот_kk) и где обогреться (эвакопункт). Уход должен звучать как понятный план, а не как потеря.
Русский текст пиши ТОЛЬКО по-русски («Экстренно: 112», не «Төтенше жағдайда»); названия мест можно оставить как в данных. Казахский текст пиши ТОЛЬКО казахскими словами, без русских вставок: «мал» (не «скот»), «жол», «көшесі». Соблюдай падежи: «№1 мектепке барыңыз», «малды Қаратөбе жайылымына айдаңыз». Метку «(шартты)» из данных можно опустить.
Тон спокойный и чёткий, без паники. Казахский — естественный, как говорят в ауле, без канцелярита. В конце: «Төтенше жағдайда: 112».
Сводка для штаба: 3 пункта на русском, по приоритету, со ссылкой на сёла и причины; упомяни критические объекты (больницы, ЛЭП, скотомогильники — риск заражения воды сибирской язвой) и число домов с пожилыми/инвалидами для бригад.`;

const signed = (r: AlertsResponse): AlertsResponse => ({ ...r, alerts: r.alerts.map((a) => ({ ...a, sig: signAlert(a) })) });

export async function POST(request: Request) {
  if (rateLimited(request, "alerts", 15)) return tooMany();
  let scenario: Scenario | null = null;
  try {
    scenario = sanitizeScenario((await request.json())?.scenario);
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
    скот_kk: t.village.livestockKk,
    население: t.village.population,
    зона: zoneOf(t.level, t.hoursToPeak, t.falseCalm).ru,
    дорога_обойти_kk: t.village.roadRiskKk,
    дорога_обойти_ru: t.village.roadRiskRu,
    объекты_под_угрозой_ru: t.village.objects.map((o) => o.nameRu),
    объекты_под_угрозой_kk: t.village.objects.map((o) => objectLabelKk[o.type]),
    домов_с_пожилыми_и_инвалидами: t.village.vulnerableHomes,
  }));
  const posts = risk.posts.map((p) => `${p.name}: ${p.levelCm}/${p.dangerCm} см${p.overDanger ? " (ВЫШЕ ОПАСНОГО)" : ""}`);
  const f = risk.inflow;
  const prompt = `Сценарий: расход у сёл ${f.total} м³/с = сброс Шардары ${f.shardara} + излишек Коксарая ${f.koksarai} (заполнен на ${scenario.koksaraiPct}%) + приток Арыса ${f.arys} (Шымкент ${scenario.shymkentTempC} °C) + климатическая добавка ${f.climate} (${scenario.climate === "anomaly" ? "аномальный год" : "норма"}); почва поймы ${scenario.soilSaturated ? "насыщена" : "в норме"}; воздух ${scenario.airTempC} °C, похолодание за 3 суток ${scenario.tempDropC} °C; ледовый индекс ${risk.ice.value}/100 (${risk.ice.textRu}); затор: ${jamSites.find((j) => j.id === scenario.jamSite)?.labelRu}.
Гидропосты: ${posts.join("; ")}.
Детектор аномалий постов: ${risk.anomalies.map((a) => a.textRu).join(" ") || "аномалий нет"}.
Сёла под угрозой (данные правил): ${JSON.stringify(facts)}`;

  const ai = getAi();
  if (!ai) return Response.json(signed({ ...templateAlerts(targets), cached: true }));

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
    const alerts = (data.alerts ?? [])
      .filter((a) => allowed.has(a.villageId))
      .slice(0, 6)
      .map((a) => ({ villageId: a.villageId, kk: String(a.kk), ru: String(a.ru) }));
    return Response.json(signed({ summary: (data.summary ?? []).slice(0, 3), alerts }));
  } catch (err) {
    console.error(err);
    // ИИ недоступен — шаблонные оповещения из тех же фактов, чтобы рассылка не встала.
    console.warn("alerts fallback:", geminiErrorMessage(err));
    return Response.json(signed({ ...templateAlerts(targets), cached: true }));
  }
}

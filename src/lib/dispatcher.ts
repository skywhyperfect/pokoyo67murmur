// ИИ-диспетчер штаба ДЧС: агент Gemini с вызовом функций.
// Цифры (риск, время до пика, люди, автобусы, лодки) считают наши функции по правилам —
// модель только решает, какие данные запросить, и собирает из них план действий.
import { ThinkingLevel, type Content, type FunctionDeclaration } from "@google/genai";
import { jamSites, villages } from "@/data/syr";
import { getAi, withFallback } from "@/lib/gemini";
import { computeRisk, hoursToDanger, levelLabel, sanitizeScenario, zoneOf, type RiskLevel, type Scenario } from "@/lib/risk";
import { fmtMin, planRoutes } from "@/lib/routing";
import { getServerSupabase } from "@/lib/supabase";

export type TraceStep = { tool: string; args: Record<string, unknown>; note: string };
export type DispatchResponse = { answer: string; trace: TraceStep[]; ai: boolean; error?: string };

// --- Расчёт ресурсов (правила, условные нормативы — для демо) -------------------------

/** Доля жителей в пойме, которых нужно вывезти, по уровню риска (условно). */
const EVAC_SHARE: Record<RiskLevel, number> = { critical: 0.35, high: 0.2, medium: 0.05, low: 0 };
const NORMS = {
  noCarShare: 0.6, // доля эвакуируемых без своего транспорта
  busSeats: 45,
  homesPerBrigade: 30, // домов с пожилыми/инвалидами на одну бригаду за смену
  homesPerBoat: 15, // при заторе/слабой дамбе — лодки к уязвимым домам
};

function resourcesFor(villageIds: string[], scenario: Scenario) {
  const risk = computeRisk(scenario);
  const rows = villageIds
    .map((id) => risk.villages.find((r) => r.village.id === id))
    .filter((r) => r !== undefined)
    .map((r) => {
      const v = r.village;
      const people = Math.round(v.population * EVAC_SHARE[r.level]);
      const needBoats = r.level === "critical" || ((r.level === "high") && (v.damWeak || r.parts.jam > 0));
      return {
        villageId: v.id,
        village: v.nameRu,
        level: levelLabel[r.level].ru,
        hoursToPeak: r.hoursToPeak,
        evacuate_people: people,
        buses: Math.ceil((people * NORMS.noCarShare) / NORMS.busSeats),
        brigades_for_vulnerable: r.level === "low" ? 0 : Math.ceil(v.vulnerableHomes / NORMS.homesPerBrigade),
        boats: needBoats ? Math.ceil(v.vulnerableHomes / NORMS.homesPerBoat) : 0,
        shelter: v.evacRu,
        shelter_places_needed: people,
        finish_evacuation_within_hours: r.hoursToPeak === null ? null : Math.max(1, r.hoursToPeak - 2),
        critical_objects: v.objects.map((o) => o.nameRu),
      };
    });
  const sum = (k: "evacuate_people" | "buses" | "brigades_for_vulnerable" | "boats") => rows.reduce((s, r) => s + r[k], 0);
  return {
    villages: rows,
    totals: { evacuate_people: sum("evacuate_people"), buses: sum("buses"), brigades: sum("brigades_for_vulnerable"), boats: sum("boats") },
    norms_note: "Нормативы условные (демо): доля эвакуируемых по уровню риска, 60% без своего транспорта, автобус 45 мест, бригада на 30 домов с уязвимыми жителями, лодка на 15 домов при заторе или слабой дамбе.",
  };
}

// --- Инструменты агента ------------------------------------------------------

const levelOrder: Record<RiskLevel, number> = { critical: 0, high: 1, medium: 2, low: 3 };

const tools: FunctionDeclaration[] = [
  {
    name: "get_situation",
    description: "Общая гидрологическая обстановка: расход у сёл и его составляющие, ледовый индекс, место затора, гидропосты (уровень/опасная отметка, через сколько часов превысит опасную), аномалии по соседним постам.",
    parametersJsonSchema: { type: "object", properties: {} },
  },
  {
    name: "get_village_risks",
    description: "Сёла под угрозой, отсортированы по опасности: уровень риска, через сколько часов пик, причины, население, дома с пожилыми/инвалидами, критические объекты, эвакопункт, слабая ли дамба.",
    parametersJsonSchema: {
      type: "object",
      properties: { include_low: { type: "boolean", description: "Включить сёла с низким риском (по умолчанию нет)" } },
    },
  },
  {
    name: "get_incidents",
    description: "Сигналы жителей за последние 6 часов из общей ленты штаба: SOS, «я в безопасности», фото с оценкой ИИ, спутник. Сгруппированы по сёлам.",
    parametersJsonSchema: { type: "object", properties: {} },
  },
  {
    name: "estimate_resources",
    description: "Расчёт по нормативам для указанных сёл: сколько людей вывезти, автобусов, бригад к уязвимым домам, лодок, мест в пунктах размещения, за сколько часов закончить эвакуацию.",
    parametersJsonSchema: {
      type: "object",
      properties: { village_ids: { type: "array", items: { type: "string", enum: villages.map((v) => v.id) } } },
      required: ["village_ids"],
    },
  },
  {
    name: "plan_evacuation_routes",
    description: "Анти-заторный план выезда для одного села: делит село на кварталы и выдаёт каждому свой маршрут и окно выезда (минуты от команды), чтобы дороги не встали в пробку. Сравнивает время эвакуации с балансировкой и без неё (все сразу по одной дороге).",
    parametersJsonSchema: {
      type: "object",
      properties: { village_id: { type: "string", enum: villages.map((v) => v.id) } },
      required: ["village_id"],
    },
  },
  {
    name: "simulate_scenario",
    description: "Что будет, если обстановка изменится: пересчитать риск сёл с новыми параметрами и показать, какие сёла сменят уровень.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        dischargeM3s: { type: "integer", description: "Сброс Шардары, м³/с (800–2600)" },
        airTempC: { type: "integer", description: "Температура воздуха в Кызылорде, °C" },
        tempDropC: { type: "integer", description: "Похолодание за 3 суток, °C" },
        shymkentTempC: { type: "integer", description: "Температура в Шымкенте, °C" },
        koksaraiPct: { type: "integer", description: "Заполнение Коксарая, %" },
        jamSite: { type: "string", enum: jamSites.map((j) => j.id) },
      },
    },
  },
];

async function runTool(name: string, args: Record<string, unknown>, scenario: Scenario): Promise<{ result: unknown; note: string }> {
  const risk = computeRisk(scenario);
  switch (name) {
    case "get_situation": {
      const f = risk.inflow;
      const posts = risk.posts.map((p) => ({
        post: p.name,
        level_cm: p.levelCm,
        danger_cm: p.dangerCm,
        over_danger_now: p.overDanger,
        hours_to_danger: hoursToDanger(p, 21 * 24),
      }));
      return {
        result: {
          flow_at_villages_m3s: f.total,
          flow_parts: { shardara: f.shardara, koksarai_excess: f.koksarai, arys: f.arys, climate: f.climate },
          ice_index: risk.ice.value,
          ice: risk.ice.textRu,
          jam: jamSites.find((j) => j.id === scenario.jamSite)?.labelRu,
          air_temp_c: scenario.airTempC,
          posts,
          anomalies: risk.anomalies.map((a) => a.textRu),
        },
        note: `расход ${f.total} м³/с, ${risk.posts.filter((p) => p.overDanger).length} постов выше опасной`,
      };
    }
    case "get_village_risks": {
      const list = risk.villages
        .filter((r) => args.include_low === true || r.level !== "low")
        .sort((a, b) => levelOrder[a.level] - levelOrder[b.level] || b.score - a.score)
        .map((r) => ({
          id: r.village.id,
          village: r.village.nameRu,
          district: r.village.district,
          level: levelLabel[r.level].ru,
          zone: zoneOf(r.level, r.hoursToPeak, r.falseCalm).ru,
          hours_to_peak: r.hoursToPeak,
          reasons: r.reasons,
          population: r.village.population,
          vulnerable_homes: r.village.vulnerableHomes,
          dam_weak: r.village.damWeak,
          critical_objects: r.village.objects.map((o) => o.nameRu),
          shelter: r.village.evacRu,
          road_to_avoid: r.village.roadRiskRu,
        }));
      return { result: { villages: list }, note: `${list.length} сёл под угрозой` };
    }
    case "get_incidents": {
      const db = getServerSupabase();
      if (!db) return { result: { incidents: [], note: "лента недоступна" }, note: "лента недоступна" };
      const { data } = await db
        .from("incidents")
        .select("created_at, source, village_id, severity, title, detail")
        .gte("created_at", new Date(Date.now() - 6 * 3600_000).toISOString())
        .order("created_at", { ascending: false })
        .limit(40);
      const by: Record<string, { sos: number; safe: number; photo: number; satellite: number; latest: string[] }> = {};
      for (const i of data ?? []) {
        const k = villages.find((v) => v.id === i.village_id)?.nameRu ?? "без села";
        by[k] ??= { sos: 0, safe: 0, photo: 0, satellite: 0, latest: [] };
        by[k][i.source as "sos" | "safe" | "photo" | "satellite"]++;
        if (by[k].latest.length < 3) by[k].latest.push(`${i.title}${i.detail ? ` — ${i.detail}` : ""}`.slice(0, 200));
      }
      const sos = (data ?? []).filter((i) => i.source === "sos").length;
      return { result: { by_village: by, total: data?.length ?? 0 }, note: `${data?.length ?? 0} сигналов, SOS: ${sos}` };
    }
    case "estimate_resources": {
      const ids = Array.isArray(args.village_ids) ? args.village_ids.map(String) : [];
      const r = resourcesFor(ids, scenario);
      return { result: r, note: `${r.totals.evacuate_people} чел., автобусов ${r.totals.buses}, лодок ${r.totals.boats}` };
    }
    case "plan_evacuation_routes": {
      const r = risk.villages.find((x) => x.village.id === String(args.village_id));
      if (!r) return { result: { error: "нет такого села" }, note: "нет такого села" };
      const people = Math.round(r.village.population * EVAC_SHARE[r.level]);
      if (people === 0) return { result: { village: r.village.nameRu, note: "риск низкий — эвакуация не нужна" }, note: `${r.village.nameRu}: эвакуация не нужна` };
      const plan = planRoutes(r.village, people, r.hoursToPeak);
      const result = { ...plan, waves: plan.waves.map((w) => ({ ...w, window: `${fmtMin(w.startMin)}–${fmtMin(w.endMin)} от команды` })) };
      return { result, note: `${plan.village}: ${plan.waves.length} кварталов на ${plan.routes.filter((x) => x.zones > 0).length} дороги, ${fmtMin(plan.clearance_balanced_min)} вместо ${fmtMin(plan.clearance_naive_min)} без балансировки` };
    }
    case "simulate_scenario": {
      const next = sanitizeScenario({ ...scenario, ...args }, scenario);
      const after = computeRisk(next);
      const changed = after.villages
        .map((r) => ({ r, before: risk.villages.find((x) => x.village.id === r.village.id)! }))
        .filter(({ r, before }) => r.level !== before.level)
        .map(({ r, before }) => ({ village: r.village.nameRu, from: levelLabel[before.level].ru, to: levelLabel[r.level].ru, hours_to_peak: r.hoursToPeak }));
      const atRisk = after.villages.filter((r) => r.level !== "low").length;
      return { result: { villages_at_risk_after: atRisk, changed }, note: `после изменения под угрозой ${atRisk} сёл, сменили уровень ${changed.length}` };
    }
    default:
      return { result: { error: "unknown tool" }, note: "неизвестная функция" };
  }
}

// --- Агент -------------------------------------------------------------------

const SYSTEM = `Ты — ИИ-диспетчер штаба ДЧС Кызылординской области в системе «Сыр Сақшысы» (паводки на Сырдарье).
Отвечаешь дежурному штаба. Все цифры бери ТОЛЬКО из результатов функций — не выдумывай людей, автобусы, часы, сёла.
Сначала запроси нужные данные (обычно get_village_risks, затем estimate_resources для сёл под угрозой; get_incidents — если важны сигналы жителей; get_situation — если нужна гидрология; simulate_scenario — если спрашивают «что если»; plan_evacuation_routes — если спрашивают про маршруты, выезд, пробки или очерёдность кварталов: тогда перечисли кварталы с маршрутом и окном выезда и сравни время с балансировкой и без).
Этапы: эвакуировать СЕЙЧАС — сёла, где пик через 48 ч и меньше (ресурсы считай для них); где пик позже — «готовность»: оповестить, подготовить транспорт и бригады, перегнать скот.
Итог — короткий план действий:
1) очерёдность сёл (кого первым и почему: часы до пика, затор, слабая дамба, SOS, больницы, скотомогильники);
2) ресурсы по каждому селу и итого (люди, автобусы, бригады, лодки, куда везти);
3) 1–2 предупреждения (дороги, которые обходить; объекты).
Пиши простым текстом без Markdown-таблиц и без **, нумерованными пунктами, до 170 слов. Не добавляй дисклеймер в конце — его добавит система.`;

const MAX_STEPS = 6;

export async function dispatch(question: string, rawScenario: unknown): Promise<DispatchResponse> {
  const scenario = sanitizeScenario(rawScenario);
  const kk = /[әіңғүұқөһ]/i.test(question);
  const trace: TraceStep[] = [];
  const ai = getAi();
  if (!ai) return fallbackPlan(scenario, trace);

  const contents: Content[] = [{ role: "user", parts: [{ text: question }] }];
  const deadline = Date.now() + 40_000;
  try {
    for (let step = 0; step < MAX_STEPS && Date.now() < deadline; step++) {
      const res = await withFallback((model) =>
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: `${SYSTEM}\nОтвечай на ${kk ? "казахском" : "русском"} языке.`,
            tools: [{ functionDeclarations: tools }],
            temperature: 0.2,
            // Быстрые ходы агента: без долгих размышлений.
            ...(model.includes("3.5") ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } } : {}),
          },
        }),
      );
      const calls = res.functionCalls ?? [];
      const modelContent = res.candidates?.[0]?.content;
      if (calls.length === 0) {
        const answer = res.text?.trim();
        if (!answer) break;
        const tail = kk ? "Нормативтер шартты; шешімді ТЖ штабы қабылдайды." : "Нормативы условные; решение принимает штаб ДЧС.";
        const clean = answer.replace(/\n*(Нормативы условные|Нормативтер шартты)[^\n]*$/i, "").trim();
        return { answer: `${clean}\n\n${tail}`, trace, ai: true };
      }
      // Возвращаем ход модели как есть (с подписями мыслей), затем результаты функций.
      if (modelContent) contents.push(modelContent);
      const parts = [];
      for (const c of calls) {
        const args = (c.args ?? {}) as Record<string, unknown>;
        const { result, note } = await runTool(c.name ?? "", args, scenario);
        trace.push({ tool: c.name ?? "?", args, note });
        parts.push({ functionResponse: { id: c.id, name: c.name, response: { output: result } } });
      }
      contents.push({ role: "user", parts });
    }
  } catch (err) {
    console.error("dispatcher:", err instanceof Error ? err.message : err);
  }
  return fallbackPlan(scenario, trace);
}

/** Без ИИ: тот же расчёт, план собран по правилам. */
function fallbackPlan(scenario: Scenario, trace: TraceStep[]): DispatchResponse {
  const risk = computeRisk(scenario);
  const top = risk.villages
    .filter((r) => r.level !== "low")
    .sort((a, b) => levelOrder[a.level] - levelOrder[b.level] || (a.hoursToPeak ?? 1e9) - (b.hoursToPeak ?? 1e9))
    .slice(0, 5);
  if (top.length === 0) return { answer: "Угрозы нет: все сёла в зелёной зоне. Продолжать мониторинг постов.", trace, ai: false };
  const now = top.filter((t) => t.hoursToPeak !== null && t.hoursToPeak <= 48);
  const r = resourcesFor((now.length ? now : top).map((t) => t.village.id), scenario);
  const lines = r.villages.map(
    (v, i) =>
      `${i + 1}) ${v.village} — ${v.level.toLowerCase()} риск${v.hoursToPeak !== null ? `, пик через ~${v.hoursToPeak} ч` : ""}: вывезти ~${v.evacuate_people} чел., автобусов ${v.buses}, бригад ${v.brigades_for_vulnerable}${v.boats ? `, лодок ${v.boats}` : ""} → ${v.shelter}.`,
  );
  return {
    answer: `${lines.join("\n")}\nИтого: ${r.totals.evacuate_people} чел., автобусов ${r.totals.buses}, бригад ${r.totals.brigades}, лодок ${r.totals.boats}.\n\n(ИИ недоступен — план собран по правилам.) Нормативы условные; решение принимает штаб ДЧС.`,
    trace,
    ai: false,
  };
}

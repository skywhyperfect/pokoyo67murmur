// «Буфер рисовых чеков»: временно завести часть пикового расхода в свободные чеки выше опасного участка.
// Подбор массивов и эффект «до/после» считают правила (computeRisk с отводами).
// ИИ (Gemini): 1) переводит ограничение дежурного словами в исключения («массив №2 не трогать»);
// 2) пишет обоснование для штаба и чек-лист. Решение об открытии шлюзов — за эксплуатантами и ДЧС.
import { Type } from "@google/genai";
import { DAMAGE_PER_HA, paddies, paddyStatusLabel, type Paddy } from "@/data/paddies";
import { getAi, hedged } from "@/lib/gemini";
import { computeRisk, hoursToDanger, levelLabel, sanitizeScenario, type RiskLevel, type Scenario } from "@/lib/risk";

/** Расчётная длительность пика волны, ч — за это время чек должен принять воду (условно). */
const PEAK_HOURS = 36;
const levelOrder: Record<RiskLevel, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export type BufferPick = { id: string; no: number; nameRu: string; nameKk: string; status: string; volumeK: number; cutM3s: number; costMln: number };
export type BufferResponse = {
  target: { id: string; nameRu: string; nameKk: string; riverKm: number } | null;
  selected: BufferPick[];
  skipped: { no: number; nameRu: string; reason: string }[];
  totalCut: number;
  volumeK: number;
  costMln: number;
  before: { level: string; levelId: RiskLevel; flow: number; excess: number; postName?: string; postCm?: number; postDangerCm?: number; postHoursToDanger?: number | null };
  after: { level: string; levelId: RiskLevel; flow: number; excess: number; postCm?: number; postHoursToDanger?: number | null };
  changed: { nameRu: string; nameKk: string; from: string; to: string }[];
  constraint: { excludedNos: number[]; noteRu: string } | null;
  rationale: string;
  checklist: string[];
  risks: string[];
  ai: boolean;
  message?: string;
};

/** Сколько м³/с массив реально снимает с пика: не больше шлюза и не больше, чем объём примет за пик. */
const volumeK = (p: Paddy) => Math.round((p.areaHa * 10_000 * p.depthM) / 1000);
const cutOf = (p: Paddy) => Math.round(Math.min(p.inletM3s, (volumeK(p) * 1000) / (PEAK_HOURS * 3600)));
const costOf = (p: Paddy) => Math.round((p.areaHa * DAMAGE_PER_HA[p.status]) / 100) / 10; // млн ₸

// --- ИИ: ограничение словами → исключения ------------------------------------------------

type Constraint = { excludedNos: number[]; allowWinterCrop: boolean; noteRu: string };

function parseConstraintSimple(text: string): Constraint {
  const t = text.toLowerCase();
  const nos = [...t.matchAll(/№\s*(\d)|массив\w*\s*(\d)|(\d)\s*-?\s*(?:массив|ші|шы)/g)].map((m) => Number(m[1] ?? m[2] ?? m[3])).filter((n) => n >= 1 && n <= paddies.length);
  for (const p of paddies) if (t.includes(p.nameRu.split(" ")[0].toLowerCase().slice(0, 6))) nos.push(p.no);
  const allowWinterCrop = !/озим|күздік|только свобод|тек бос/.test(t);
  return { excludedNos: [...new Set(nos)], allowWinterCrop, noteRu: nos.length ? `Исключены массивы: ${[...new Set(nos)].map((n) => `№${n}`).join(", ")}` : "" };
}

async function parseConstraint(text: string): Promise<Constraint> {
  const ai = getAi();
  if (!ai) return parseConstraintSimple(text);
  try {
    const res = await hedged((model, signal) =>
      ai.models.generateContent({
        model,
        contents: `Массивы рисовых чеков: ${paddies.map((p) => `№${p.no} ${p.nameRu} (${p.nameKk}), статус: ${paddyStatusLabel[p.status].ru}`).join("; ")}.
Ограничение дежурного штаба: «${text}».
Определи, какие массивы НЕЛЬЗЯ использовать по этому ограничению, и можно ли затапливать озимые.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              excludedNos: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: "Номера массивов, которые нельзя использовать" },
              allowWinterCrop: { type: Type.BOOLEAN, description: "Можно ли затапливать массивы с озимыми (по умолчанию да)" },
              noteRu: { type: Type.STRING, description: "Как понято ограничение, одно короткое предложение" },
            },
            required: ["excludedNos", "allowWinterCrop", "noteRu"],
          },
          temperature: 0,
          abortSignal: signal,
        },
      }),
      { timeoutMs: 8000 },
    );
    const out = JSON.parse(res.text ?? "{}") as Constraint;
    return {
      excludedNos: (out.excludedNos ?? []).map(Number).filter((n) => paddies.some((p) => p.no === n)),
      allowWinterCrop: out.allowWinterCrop !== false,
      noteRu: String(out.noteRu ?? "").slice(0, 200),
    };
  } catch (err) {
    console.warn("buffer constraint fallback:", err instanceof Error ? err.message : err);
    return parseConstraintSimple(text);
  }
}

// --- Оптимизация (правила) ---------------------------------------------------------------

export async function planBuffer(rawScenario: unknown, targetId: unknown, constraintText: string): Promise<BufferResponse> {
  const scenario: Scenario = sanitizeScenario(rawScenario);
  const before = computeRisk(scenario);
  const constraint = constraintText.trim() ? await parseConstraint(constraintText) : null;

  const atRisk = before.villages.filter((r) => r.level !== "low");
  const empty = (message: string): BufferResponse => ({
    target: null, selected: [], skipped: [], totalCut: 0, volumeK: 0, costMln: 0,
    before: { level: "—", levelId: "low", flow: before.effectiveQ, excess: 0 }, after: { level: "—", levelId: "low", flow: before.effectiveQ, excess: 0 },
    changed: [], constraint: constraint ? { excludedNos: constraint.excludedNos, noteRu: constraint.noteRu } : null, rationale: message, checklist: [], risks: [], ai: false, message,
  });
  if (atRisk.length === 0) return empty("Угрозы нет: буфер чеков не нужен.");

  /** Польза набора чеков: сколько сёл/людей снизили уровень риска (считают правила). */
  const benefit = (picks: Paddy[]) => {
    const after = computeRisk(scenario, picks.map((p) => ({ km: p.riverKm, m3s: cutOf(p) })));
    let people = 0;
    let steps = 0;
    for (const r of after.villages) {
      const d = levelOrder[r.level] - levelOrder[before.villages.find((x) => x.village.id === r.village.id)!.level];
      if (d > 0) {
        steps += d;
        people += r.village.population;
      }
    }
    return { after, people, steps };
  };
  const capacityOf = (r: (typeof atRisk)[number]) => Number(r.reasons.find((x) => x.startsWith("расход"))?.match(/~(\d+)/)?.[1] ?? r.village.capacityM3s);

  const planFor = (target: (typeof atRisk)[number]) => {
    const v = target.village;
    const need = Math.max(0, before.effectiveQ - capacityOf(target));
    const skipped: BufferResponse["skipped"] = [];
    const eligible: Paddy[] = [];
    for (const p of paddies) {
      const why =
        p.riverKm >= v.riverKm ? "ниже по течению — не защищает село" :
        constraint?.excludedNos.includes(p.no) ? "исключён ограничением штаба" :
        p.status === "sown" ? "засеян — ущерб слишком велик" :
        p.status === "dam_damaged" ? "повреждён вал — риск прорыва" :
        p.status === "winter_crop" && constraint && !constraint.allowWinterCrop ? "озимые — по ограничению штаба" : null;
      if (why) skipped.push({ no: p.no, nameRu: p.nameRu, reason: why });
      else eligible.push(p);
    }
    // Дешевле на 1 м³/с среза — раньше; набираем, пока не снимем превышение у села (или массивы кончатся).
    eligible.sort((a, b) => costOf(a) / Math.max(1, cutOf(a)) - costOf(b) / Math.max(1, cutOf(b)));
    let picks: Paddy[] = [];
    let cut = 0;
    for (const p of eligible) {
      if (cut >= need) break;
      picks.push(p);
      cut += cutOf(p);
    }
    // Обрезка: массив остаётся, только если без него сёлам хуже (от самого дорогого).
    let best = benefit(picks);
    for (const p of [...picks].sort((a, b) => costOf(b) - costOf(a))) {
      const without = picks.filter((x) => x !== p);
      const b = benefit(without);
      if (b.steps >= best.steps && b.people >= best.people) {
        picks = without;
        best = b;
      }
    }
    for (const p of eligible) if (!picks.includes(p)) skipped.push({ no: p.no, nameRu: p.nameRu, reason: "не меняет уровень риска сёл — не нужен" });
    return { target, need, picks, skipped, best };
  };

  // Критическая точка: выбранное в штабе село (если там превышен расход), иначе та, где буфер защищает больше всего людей.
  const flowVillages = atRisk.filter((r) => r.parts.q > 0);
  if (flowVillages.length === 0) return empty("Угроза от затора и льда, а не от расхода: буфер чеков её не снимет. Нужны ледорезные работы и контроль затора.");
  const chosen = flowVillages.find((r) => r.village.id === targetId);
  const plans = (chosen ? [chosen] : flowVillages).map(planFor);
  const plan = plans.sort((a, b) => b.best.people - a.best.people || a.picks.reduce((s, p) => s + costOf(p), 0) - b.picks.reduce((s, p) => s + costOf(p), 0))[0];
  const { target, need, picks, skipped, best } = plan;
  const v = target.village;
  const qBefore = before.effectiveQ;
  const cut = picks.reduce((s, p) => s + cutOf(p), 0);
  const after = best.after;
  const tAfter = after.villages.find((r) => r.village.id === v.id)!;
  // Ближайший пост ниже точки отвода и не дальше села — показать уровень до/после.
  const postB = before.posts.filter((p) => p.riverKm <= v.riverKm + 30).sort((a, b) => b.riverKm - a.riverKm)[0];
  const postA = postB ? after.posts.find((p) => p.id === postB.id) : undefined;
  const changed = after.villages
    .map((r) => ({ r, b: before.villages.find((x) => x.village.id === r.village.id)! }))
    .filter(({ r, b }) => r.level !== b.level)
    .map(({ r, b }) => ({ nameRu: r.village.nameRu, nameKk: r.village.nameKk, from: levelLabel[b.level].ru, to: levelLabel[r.level].ru }));

  const selected: BufferPick[] = picks.map((p) => ({
    id: p.id, no: p.no, nameRu: p.nameRu, nameKk: p.nameKk, status: paddyStatusLabel[p.status].ru, volumeK: volumeK(p), cutM3s: cutOf(p), costMln: costOf(p),
  }));
  const res: BufferResponse = {
    target: { id: v.id, nameRu: v.nameRu, nameKk: v.nameKk, riverKm: v.riverKm },
    selected,
    skipped,
    totalCut: cut,
    volumeK: selected.reduce((s, p) => s + p.volumeK, 0),
    costMln: Math.round(selected.reduce((s, p) => s + p.costMln, 0) * 10) / 10,
    before: {
      level: levelLabel[target.level].ru, levelId: target.level, flow: qBefore, excess: need,
      postName: postB?.name, postCm: postB?.levelCm, postDangerCm: postB?.dangerCm, postHoursToDanger: postB ? hoursToDanger(postB, 21 * 24) : undefined,
    },
    after: {
      level: levelLabel[tAfter.level].ru, levelId: tAfter.level, flow: qBefore - cut, excess: Math.max(0, need - cut),
      postCm: postA?.levelCm, postHoursToDanger: postA ? hoursToDanger(postA, 21 * 24) : undefined,
    },
    changed,
    constraint: constraint ? { excludedNos: constraint.excludedNos, noteRu: constraint.noteRu } : null,
    rationale: "",
    checklist: [],
    risks: [],
    ai: false,
  };
  if (picks.length === 0) {
    res.rationale = `Свободные массивы выше ${v.nameRu} не снижают уровень риска ни одного села — буфер чеков здесь не поможет. Основной фактор — затор/лёд: нужны ледорезные работы.`;
    return res;
  }
  return explain(res, scenario);
}

// --- ИИ: обоснование для штаба -----------------------------------------------------------

const FALLBACK_CHECKLIST = [
  "До открытия шлюза: осмотр гребня валов выбранных чеков, предупредить хозяйства и акимат.",
  "Наполнение — плавно, контроль уровня в чеке и гребня вала каждые 2 часа.",
  "После спада волны — постепенный спуск воды обратно в русло, без размыва.",
  "Зафиксировать объёмы и состояние чеков (фото, акт) для компенсации хозяйствам.",
];

async function explain(res: BufferResponse, scenario: Scenario): Promise<BufferResponse> {
  const fallback = () => ({
    ...res,
    rationale: `Для села ${res.target!.nameRu} выбраны ${res.selected.map((p) => `№${p.no}`).join(", ") || "—"}: самый дешёвый срез пика среди свободных массивов выше по течению. Отвод ~${res.totalCut} м³/с, ${res.volumeK.toLocaleString("ru-RU")} тыс. м³; уровень риска: ${res.before.level.toLowerCase()} → ${res.after.level.toLowerCase()}.`,
    checklist: FALLBACK_CHECKLIST,
    risks: ["Фильтрация и вынос солей из чеков — контроль качества воды при спуске.", "Затор и шуга буфером не снимаются — нужен отдельный контроль затора."],
  });
  const ai = getAi();
  if (!ai) return fallback();
  try {
    const out = await hedged((model, signal) =>
      ai.models.generateContent({
        model,
        contents: `Ты — модуль поддержки решений штаба ДЧС Кызылординской области («Сыр Сақшысы»). Режим «Буфер рисовых чеков»: часть пикового расхода временно заводится в свободные зимой рисовые чеки выше опасного участка.
Расчёт выполнен правилами — НЕ меняй цифры и не выдумывай новых:
${JSON.stringify({ target: res.target, selected: res.selected, skipped: res.skipped, totalCut_m3s: res.totalCut, volume_thousand_m3: res.volumeK, cost_mln_tenge: res.costMln, before: res.before, after: res.after, villages_changed_level: res.changed, constraint: res.constraint, jam: scenario.jamSite, air_temp: scenario.airTempC })}
Напиши для дежурного: обоснование (почему эти массивы, сколько воды примут, что изменится у села и на посту, почему другие не взяты), чек-лист действий (3–5 пунктов: валы, шлюзы, контроль каждые 2 ч, спуск воды, фиксация для компенсации) и оставшиеся риски (1–3: засоление/фильтрация, затор буфером не снимается и т.п.). Коротко, по-русски, без Markdown.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              rationale: { type: Type.STRING, description: "3–4 предложения" },
              checklist: { type: Type.ARRAY, items: { type: Type.STRING } },
              risks: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ["rationale", "checklist", "risks"],
          },
          temperature: 0.3,
          abortSignal: signal,
        },
      }),
      { timeoutMs: 12000 },
    );
    const j = JSON.parse(out.text ?? "{}") as { rationale?: string; checklist?: string[]; risks?: string[] };
    if (!j.rationale) return fallback();
    return { ...res, rationale: j.rationale, checklist: (j.checklist ?? []).slice(0, 5).map(String), risks: (j.risks ?? []).slice(0, 3).map(String), ai: true };
  } catch (err) {
    console.warn("buffer explain fallback:", err instanceof Error ? err.message : err);
    return fallback();
  }
}

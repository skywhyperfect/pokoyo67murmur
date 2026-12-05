// Детерминированные правила риска. ИИ здесь НЕ участвует:
// риск считают прозрачные правила, ИИ только объясняет, находит признаки на снимках и доставляет.
//
// Интегральный индекс для села:
//   R = Q(расход у села − пропускная способность русла)
//     + Ж(затор ниже по течению: 3 у села / 2 до 20 км / 1 до 50 км)
//     + Л(ледовый индекс ≥ 60 — ледоход или шуга — в нижнем течении: +1)
//     + Д(уязвимая дамба: +1, если вода уже поднимается; ещё +1 в оттепель — верх оттаял и размок, низ мёрзлый)
//     + З(ложное затишье: +2 ниже ледового затора — уровень упал, но при прорыве придёт волна)
//     + Ф(фото жителя, ИИ подтвердил опасность ≥ 4/5: +1)
//   Расход у сёл = сброс Шардары + излишек Коксарая + приток Арыса + климатическая добавка.
//   0–1 низкий · 2 средний · 3 высокий · ≥4 критический
import { AIR_TEMP, DISCHARGE, KOKSARAI, SHYMKENT_TEMP, TEMP_DROP, jamSites, posts, villages, type Village } from "@/data/syr";

export type Scenario = {
  dischargeM3s: number;
  jamSite: string;
  koksaraiPct: number;
  airTempC: number;
  /** Похолодание за 3 суток, °C. */
  tempDropC: number;
  shymkentTempC: number;
  climate: "norm" | "anomaly";
  soilSaturated: boolean;
  /** Сёла, где ИИ подтвердил опасность по фото жителей. */
  photoVillages: string[];
};

export const defaultScenario: Scenario = {
  dischargeM3s: DISCHARGE.normal,
  jamSite: "none",
  koksaraiPct: KOKSARAI.normal,
  airTempC: AIR_TEMP.normal,
  tempDropC: TEMP_DROP.normal,
  shymkentTempC: SHYMKENT_TEMP.normal,
  climate: "norm",
  soilSaturated: false,
  photoVillages: [],
};

export const scenarioKey = (s: Scenario) =>
  [s.dischargeM3s, s.jamSite, s.koksaraiPct, s.airTempC, s.tempDropC, s.shymkentTempC, s.climate, s.soilSaturated, s.photoVillages.join(",")].join("|");

/** Приводит любой ввод (из браузера или от ИИ) к допустимому сценарию. */
export function sanitizeScenario(raw: unknown, base: Scenario = defaultScenario): Scenario {
  const b = (raw ?? {}) as Partial<Record<keyof Scenario, unknown>>;
  const num = (v: unknown, r: { min: number; max: number }, d: number) => {
    const n = Number(v);
    return v === undefined || v === null || !Number.isFinite(n) ? d : Math.min(r.max, Math.max(r.min, Math.round(n)));
  };
  return {
    dischargeM3s: Math.round(num(b.dischargeM3s, DISCHARGE, base.dischargeM3s) / DISCHARGE.step) * DISCHARGE.step,
    jamSite: jamSites.some((j) => j.id === b.jamSite) ? String(b.jamSite) : base.jamSite,
    koksaraiPct: num(b.koksaraiPct, KOKSARAI, base.koksaraiPct),
    airTempC: num(b.airTempC, AIR_TEMP, base.airTempC),
    tempDropC: num(b.tempDropC, TEMP_DROP, base.tempDropC),
    shymkentTempC: num(b.shymkentTempC, SHYMKENT_TEMP, base.shymkentTempC),
    climate: b.climate === "anomaly" || b.climate === "norm" ? b.climate : base.climate,
    soilSaturated: typeof b.soilSaturated === "boolean" ? b.soilSaturated : base.soilSaturated,
    photoVillages: Array.isArray(b.photoVillages)
      ? b.photoVillages.filter((id): id is string => villages.some((v) => v.id === id))
      : base.photoVillages,
  };
}

export type RiskLevel = "low" | "medium" | "high" | "critical";

export type VillageRisk = {
  village: Village;
  level: RiskLevel;
  score: number;
  hoursToPeak: number | null;
  /** Время добегания волны от Шардары, ч. */
  waveHours: number;
  reasons: string[];
  reasonsKk: string[];
  parts: { q: number; jam: number; ice: number; dam: number; photo: number; calm: number };
  /** Ниже затора уровень упал: «вода ушла» — обман, при прорыве затора придёт волна. */
  falseCalm: boolean;
};

export type PostReading = {
  id: string;
  name: string;
  riverKm: number;
  levelCm: number;
  expectedCm: number;
  dangerCm: number;
  dangerReal: boolean;
  virtual: boolean;
  overDanger: boolean;
  velocityMs: number;
  waterTempC: number;
  /** Уровень при обычном сбросе 1000 м³/с — «сейчас», до прихода волны. */
  baseCm: number;
  /** Вклад затора (подпор выше, провал ниже) — действует сразу. */
  jamCm: number;
  /** Через сколько часов к посту дойдёт волна от Шардары. */
  waveHours: number;
};

/** Прогноз уровня на посту по часам: затор действует за ~12 ч, волна сброса приходит к waveHours. Демо-модель. */
export function levelAt(p: PostReading, h: number) {
  const jamPart = p.jamCm * Math.min(1, h / 12);
  const width = 6 + p.waveHours * 0.08;
  const wavePart = (p.expectedCm - p.baseCm) / (1 + Math.exp(-(h - p.waveHours) / width));
  return p.baseCm + jamPart + wavePart;
}

/** Через сколько часов уровень впервые достигнет опасного (null — не достигнет за горизонт). */
export function hoursToDanger(p: PostReading, horizonH: number) {
  for (let h = 0; h <= horizonH; h += 2) if (levelAt(p, h) >= p.dangerCm) return h;
  return null;
}

export type Anomaly = { fromPost: string | null; toPost: string | null; textRu: string; textKk: string };

export type Inflow = { shardara: number; koksarai: number; arys: number; climate: number; total: number };

export type IceIndex = { value: number; kind: "none" | "thaw" | "shuga"; textRu: string; textKk: string };

export const levelLabel: Record<RiskLevel, { kk: string; ru: string }> = {
  low: { kk: "Төмен", ru: "Низкий" },
  medium: { kk: "Орташа", ru: "Средний" },
  high: { kk: "Жоғары", ru: "Высокий" },
  critical: { kk: "Өте жоғары", ru: "Критический" },
};

/** Зоны для жителей: красная — эвакуация, жёлтая — готовиться, зелёная — безопасно. */
/** Зона и что делать. Красная зона: если пик близко (≤ 48 ч) — эвакуация сейчас, если далеко — готовиться заранее. */
export const zoneOf = (level: RiskLevel, hoursToPeak: number | null = null, falseCalm = false) =>
  falseCalm && (level === "low" || level === "medium")
    ? { id: "calm", kk: "Жалған тыныштық: су азайды, бірақ жоғарыда кептеліс. Өзенге қайтпаңыз", ru: "Ложное затишье: вода упала, но выше затор. Не возвращайтесь к реке" }
    : level === "critical" || level === "high"
    ? hoursToPeak !== null && hoursToPeak > 48
      ? { id: "red", kk: "Қызыл аймақ: эвакуацияға алдын ала дайындалыңыз", ru: "Красная зона: заранее готовьтесь к эвакуации" }
      : { id: "red", kk: "Қызыл аймақ: 2 сағат ішінде эвакуация", ru: "Красная зона: эвакуация в течение 2 часов" }
    : level === "medium"
      ? { id: "yellow", kk: "Сары аймақ: құжаттарды жинаңыз, заттарды жоғары көтеріңіз", ru: "Жёлтая зона: соберите документы, поднимите вещи повыше" }
      : { id: "green", kk: "Жасыл аймақ: қауіп жоқ", ru: "Зелёная зона: безопасно" };

const toLevel = (score: number): RiskLevel => (score >= 4 ? "critical" : score >= 3 ? "high" : score === 2 ? "medium" : "low");

/** Ниже этого км по реке зимой стоит лёд (ледостав в нижнем течении). */
export const ICE_FROM_KM = 650;
export const isThaw = (t: number) => t >= -2 && t <= 6;
/** Ледостав в нижнем течении, пока воздух не теплее +2 °C. */
const iceOn = (t: number) => t <= 2;
/** Излишек, который Коксарай уже не может забрать, м³/с. */
export const koksaraiExcess = (pct: number) => Math.max(0, Math.round((pct - 85) * 20));
/** Приток Арыса ниже Шардары: тепло в Шымкенте → таяние снега в бассейне. */
export const arysInflow = (t: number) => Math.max(0, Math.round((t - 5) * 30));

export function inflowOf(s: Scenario): Inflow {
  const koksarai = koksaraiExcess(s.koksaraiPct);
  const arys = arysInflow(s.shymkentTempC);
  const climate = s.climate === "anomaly" ? 300 : 0;
  return { shardara: s.dischargeM3s, koksarai, arys, climate, total: s.dischargeM3s + koksarai + arys + climate };
}

/**
 * Риск ледового зажора, 0–100.
 * Оттепель (−2…+6 °C) — лёд вскрывается, ледоход. Резкое похолодание после тепла
 * (перепад ≥ 8 °C до морозов) — переохлаждённая вода даёт шугу, она забивает русло на излучинах.
 */
export function iceIndexOf(s: Scenario): IceIndex {
  if (s.airTempC <= -5 && s.tempDropC >= 6) {
    const value = Math.min(100, Math.round(s.tempDropC * 5 + -s.airTempC * 1.5));
    return { value, kind: "shuga", textRu: `похолодание на ${s.tempDropC} °C до ${s.airTempC} °C: шуга, зажоры на излучинах`, textKk: `${s.tempDropC} °C-қа күрт суыту (${s.airTempC} °C): шуга (ұсақ мұз), иірімдерде кептеліс` };
  }
  if (isThaw(s.airTempC)) return { value: 65, kind: "thaw", textRu: `оттепель ${s.airTempC > 0 ? "+" : ""}${s.airTempC} °C: вскрытие льда, ледоход`, textKk: `жылымық ${s.airTempC > 0 ? "+" : ""}${s.airTempC} °C: мұз жүріп жатыр` };
  return { value: Math.min(40, Math.round(s.tempDropC * 3)), kind: "none", textRu: "ледовая обстановка спокойная", textKk: "мұз жағдайы тыныш" };
}

/**
 * Время добегания волны от Шардары до км реки, ч.
 * Открытое русло ~3 км/ч; под ледоставом сопротивление выше — ~2 км/ч.
 */
export function waveHoursTo(km: number, s: Scenario) {
  const open = Math.min(km, ICE_FROM_KM) / 3;
  const iced = Math.max(0, km - ICE_FROM_KM) / (iceOn(s.airTempC) ? 2 : 3);
  return Math.round(open + iced);
}

/** Отвод части расхода в рисовые чеки: снимает m3s со всех сёл и постов ниже точки km. */
export type Diversion = { km: number; m3s: number };

export function computeRisk(s: Scenario, diversions: Diversion[] = []) {
  const jam = jamSites.find((j) => j.id === s.jamSite && j.riverKm >= 0);
  const inflow = inflowOf(s);
  const effectiveQ = inflow.total;
  /** Расход у точки реки с учётом отводов выше по течению. */
  const qAt = (km: number) => effectiveQ - diversions.reduce((sum, d) => sum + (d.km < km ? d.m3s : 0), 0);
  const ice = iceIndexOf(s);

  const vr = villages.map((v): VillageRisk => {
    const reasons: string[] = [];
    const reasonsKk: string[] = [];
    const add = (ru: string, kk: string) => {
      reasons.push(ru);
      reasonsKk.push(kk);
    };
    const parts = { q: 0, jam: 0, ice: 0, dam: 0, photo: 0, calm: 0 };

    // 1. Превышение пропускной способности русла у села. Насыщенная почва поймы
    //    не впитывает воду — эффективная пропускная способность ниже на 10%.
    //    Шуга забивает русло в нижнем течении — ещё −15%.
    const shugaClog = ice.kind === "shuga" && ice.value >= 60 && v.riverKm >= ICE_FROM_KM;
    const capacity = Math.round(v.capacityM3s * (s.soilSaturated ? 0.9 : 1) * (shugaClog ? 0.85 : 1));
    const qHere = qAt(v.riverKm);
    const excess = qHere - capacity;
    parts.q = excess <= 0 ? 0 : excess <= 300 ? 1 : excess <= 700 ? 2 : 3;
    if (parts.q > 0)
      add(
        `расход ${qHere} м³/с выше пропускной способности русла у села (~${capacity}${shugaClog ? ", русло забито шугой" : ""}) на ${excess}`,
        `су шығыны ${qHere} м³/с арнаның өткізу қабілетінен (~${capacity}${shugaClog ? ", арна шугамен бітелген" : ""}) ${excess}-ке артық`,
      );

    // 2. Ледовый затор ниже по течению создаёт подпор: вода поднимается выше затора.
    let jamDist: number | null = null;
    if (jam) {
      const d = jam.riverKm - v.riverKm; // > 0 — затор ниже села по течению
      if (d >= 0 && d <= 2) jamDist = 0;
      else if (d > 0 && d <= 50) jamDist = d;
      if (jamDist !== null) {
        parts.jam = jamDist === 0 ? 3 : jamDist <= 20 ? 2 : 1;
        if (jamDist === 0) add("ледовый затор у самого села", "мұз кептелісі ауылдың дәл қасында");
        else add(`ледовый затор в ${Math.round(jamDist)} км ниже по течению (подпор воды)`, `${Math.round(jamDist)} км төменде мұз кептелісі (су тіреледі)`);
      }
    }

    // 2б. Ложное затишье: село ниже затора (до 120 км) при ледоставе. Вода задержана выше —
    //     уровень у села падает, люди решают «всё прошло» и возвращаются к реке. При прорыве
    //     затора накопленная вода уходит волной вниз.
    let breakHours: number | null = null;
    if (jam && iceOn(s.airTempC)) {
      const below = v.riverKm - jam.riverKm;
      if (below > 2 && below <= 120) {
        parts.calm = parts.q > 0 ? 1 : 2; // если вода и так выше русла, прорыв добавляет меньше
        breakHours = Math.max(2, Math.round(below / 4)); // волна прорыва ~4 км/ч
        add(
          `ложное затишье: ниже затора уровень упал, вода копится выше; при прорыве затора волна дойдёт за ~${breakHours} ч — не возвращаться к реке`,
          `жалған тыныштық: кептелістен төмен су азайды, бірақ жоғарыда жиналып жатыр; кептеліс бұзылса, толқын ~${breakHours} сағатта жетеді — өзенге қайтпаңыз`,
        );
      }
    }

    // 3. Ледовый индекс: ледоход или шуга в нижнем течении — риск новых заторов.
    if (ice.value >= 60 && v.riverKm >= ICE_FROM_KM && (parts.q > 0 || parts.jam > 0)) {
      parts.ice = 1;
      add(ice.textRu, ice.textKk);
    }

    // 4. Фото жителей, где ИИ подтвердил опасность.
    if (s.photoVillages.includes(v.id)) {
      parts.photo = 1;
      add("фото жителя: ИИ подтвердил опасность", "тұрғын суреті: ЖИ қауіпті растады");
    }

    // 5. Уязвимость: дамбу уже прорывало — учитываем, если вода и так поднимается.
    const rising = parts.q + parts.jam + parts.ice + parts.photo + parts.calm > 0;
    if (v.damWeak && rising) {
      parts.dam = 1;
      add(`уязвимая дамба — история: ${v.note}`, "бөгет әлсіз: бұрын бұзылған");
      // Оттепель после мороза: верхний слой дамбы оттаял и размок, ниже мёрзлый грунт
      // не пускает воду вглубь — она стоит в теле дамбы, откос может сползти.
      if (isThaw(s.airTempC) && s.airTempC > 0) {
        parts.dam = 2;
        add(
          "оттепель: верх дамбы оттаял и размок, ниже мёрзлый грунт не пропускает воду — откос может сползти",
          "жылымық: бөгеттің үсті еріп жібіді, асты әлі тоңған — су сіңбейді, беткей сырғуы мүмкін",
        );
      }
    }

    const score = parts.q + parts.jam + parts.ice + parts.dam + parts.photo + parts.calm;
    const waveHours = waveHoursTo(v.riverKm, s);
    // Пик: при заторе рядом — часы (подпор растёт на месте), иначе — время добегания волны.
    const hoursToPeak = score === 0 ? null : jamDist !== null ? Math.round(6 + jamDist / 5) : breakHours !== null ? Math.min(breakHours, waveHours) : waveHours;

    return { village: v, level: toLevel(score), score, hoursToPeak, waveHours, reasons, reasonsKk, parts, falseCalm: parts.calm > 0 };
  });

  // Гидропосты: уровень, скорость, температура воды.
  // Ниже затора вода задержана — падение видит ближайший пост ниже по течению.
  const firstBelowJam = jam ? posts.find((p) => p.riverKm > jam.riverKm) : undefined;
  const pr = posts.map((p): PostReading => {
    const qPost = qAt(p.riverKm);
    const expectedCm = Math.round(p.baseCm + (p.kCmPer100 * (qPost - 1000)) / 100);
    let jamCm = 0;
    let slow = 1;
    if (jam) {
      const d = jam.riverKm - p.riverKm;
      if (d >= 0 && d <= 100) {
        jamCm = Math.round(30 + 80 * (1 - d / 100)); // выше затора — подпор
        slow = 0.4;
      } else if (p.id === firstBelowJam?.id && d >= -100) {
        jamCm = -45; // ниже затора вода задержана — уровень падает
      }
    }
    const levelCm = expectedCm + jamCm;
    const iced = p.riverKm >= ICE_FROM_KM && iceOn(s.airTempC);
    const velocityMs = Math.round((0.8 + 0.0004 * (qPost - 1000)) * slow * (iced ? 0.8 : 1) * 100) / 100;
    const waterTempC = s.airTempC <= 0 ? (ice.kind === "shuga" ? -0.1 : 0.2) : Math.round(Math.min(14, s.airTempC * 0.6) * 10) / 10;
    return {
      id: p.id,
      name: p.name,
      riverKm: p.riverKm,
      levelCm,
      expectedCm,
      dangerCm: p.dangerCm,
      dangerReal: p.dangerReal,
      virtual: !!p.virtual,
      overDanger: levelCm >= p.dangerCm,
      velocityMs,
      waterTempC,
      baseCm: p.baseCm,
      jamCm,
      waveHours: waveHoursTo(p.riverKm, s),
    };
  });

  return { villages: vr, posts: pr, effectiveQ, inflow, ice, anomalies: detectAnomalies(pr) };
}

/**
 * Детектор аномалий по соседним постам (не просто порог!):
 * выше по течению уровень растёт сильнее, чем объясняет расход, а ниже — падает,
 * значит между постами вода задержана — вероятен ледовый затор.
 */
export function detectAnomalies(pr: PostReading[]): Anomaly[] {
  const out: Anomaly[] = [];
  const dev = (p: PostReading) => p.levelCm - p.expectedCm;
  for (let i = 0; i < pr.length; i++) {
    const up = pr[i];
    const down = pr[i + 1];
    if (dev(up) >= 30 && down && dev(down) <= -25) {
      out.push({
        fromPost: up.id,
        toPost: down.id,
        textRu: `Между постами ${up.name} и ${down.name} вероятен ледовый затор: выше +${dev(up)} см и скорость упала до ${up.velocityMs} м/с, ниже ${dev(down)} см при том же сбросе.`,
        textKk: `${up.name} мен ${down.name} бекеттері арасында мұз кептелісі болуы мүмкін.`,
      });
    } else if (dev(up) >= 30 && !down) {
      out.push({
        fromPost: up.id,
        toPost: null,
        textRu: `На посту ${up.name} аномальный подъём +${dev(up)} см сверх расчёта по сбросу — вероятен затор ниже поста.`,
        textKk: `${up.name} бекетінде деңгей күрт көтерілді — төменде кептеліс болуы мүмкін.`,
      });
    } else if (dev(up) <= -25 && (i === 0 || dev(pr[i - 1]) < 30)) {
      out.push({
        fromPost: i > 0 ? pr[i - 1].id : null,
        toPost: up.id,
        textRu: `На посту ${up.name} уровень упал на ${-dev(up)} см при стабильном сбросе — вода задержана выше по течению (вероятен затор между постами).`,
        textKk: `${up.name} бекетінде деңгей төмендеді — жоғарыда су ұсталып тұр.`,
      });
    }
  }
  return out;
}

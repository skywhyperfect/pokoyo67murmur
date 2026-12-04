// Детерминированные правила риска. ИИ здесь НЕ участвует:
// риск считают прозрачные правила, ИИ только объясняет, находит признаки на снимках и доставляет.
//
// Интегральный индекс для села:
//   R = Q(сброс + излишек Коксарая − пропускная способность русла)
//     + Ж(затор ниже по течению: 3 у села / 2 до 20 км / 1 до 50 км)
//     + О(оттепель −2…+6 °C в нижнем течении, где стоит лёд: +1)
//     + Д(уязвимая дамба: +1, если вода уже поднимается)
//   0–1 низкий · 2 средний · 3 высокий · ≥4 критический
import { AIR_TEMP, KOKSARAI, jamSites, posts, villages, type Village } from "@/data/syr";

export type Scenario = {
  dischargeM3s: number;
  jamSite: string;
  koksaraiPct: number;
  airTempC: number;
};

export const scenarioKey = (s: Scenario) => `${s.dischargeM3s}|${s.jamSite}|${s.koksaraiPct}|${s.airTempC}`;

export const defaultScenario: Scenario = { dischargeM3s: 1000, jamSite: "none", koksaraiPct: KOKSARAI.normal, airTempC: AIR_TEMP.normal };

export type RiskLevel = "low" | "medium" | "high" | "critical";

export type VillageRisk = {
  village: Village;
  level: RiskLevel;
  score: number;
  hoursToPeak: number | null;
  reasons: string[];
  parts: { q: number; jam: number; thaw: number; dam: number };
};

export type PostReading = { id: string; name: string; levelCm: number; dangerCm: number; dangerReal: boolean; overDanger: boolean };

export const levelLabel: Record<RiskLevel, { kk: string; ru: string }> = {
  low: { kk: "Төмен", ru: "Низкий" },
  medium: { kk: "Орташа", ru: "Средний" },
  high: { kk: "Жоғары", ru: "Высокий" },
  critical: { kk: "Өте жоғары", ru: "Критический" },
};

/** Зоны для жителей: красная — эвакуация, жёлтая — готовиться, зелёная — безопасно. */
export const zoneOf = (level: RiskLevel) =>
  level === "critical" || level === "high"
    ? { id: "red", kk: "Қызыл аймақ: 2 сағат ішінде эвакуация", ru: "Красная зона: эвакуация в течение 2 часов" }
    : level === "medium"
      ? { id: "yellow", kk: "Сары аймақ: құжаттарды жинаңыз, заттарды жоғары көтеріңіз", ru: "Жёлтая зона: соберите документы, поднимите вещи повыше" }
      : { id: "green", kk: "Жасыл аймақ: қауіп жоқ", ru: "Зелёная зона: безопасно" };

const toLevel = (score: number): RiskLevel => (score >= 4 ? "critical" : score >= 3 ? "high" : score === 2 ? "medium" : "low");

/** Ниже этого км по реке зимой стоит лёд (ледостав в нижнем течении). */
const ICE_FROM_KM = 650;
export const isThaw = (t: number) => t >= -2 && t <= 6;
/** Излишек, который Коксарай уже не может забрать, м³/с. */
export const koksaraiExcess = (pct: number) => Math.max(0, Math.round((pct - 85) * 20));

export function computeRisk(s: Scenario): { villages: VillageRisk[]; posts: PostReading[]; effectiveQ: number } {
  const jam = jamSites.find((j) => j.id === s.jamSite && j.riverKm >= 0);
  const extra = koksaraiExcess(s.koksaraiPct);
  const effectiveQ = s.dischargeM3s + extra;
  const thaw = isThaw(s.airTempC);

  const vr = villages.map((v): VillageRisk => {
    const reasons: string[] = [];
    const parts = { q: 0, jam: 0, thaw: 0, dam: 0 };

    // 1. Превышение пропускной способности русла у села (с учётом переполненного Коксарая).
    const excess = effectiveQ - v.capacityM3s;
    parts.q = excess <= 0 ? 0 : excess <= 300 ? 1 : excess <= 700 ? 2 : 3;
    if (parts.q > 0) {
      reasons.push(
        `расход ${effectiveQ} м³/с${extra ? ` (Коксарай заполнен на ${s.koksaraiPct}%, +${extra})` : ""} выше пропускной способности русла у села (~${v.capacityM3s}) на ${excess}`,
      );
    }

    // 2. Ледовый затор ниже по течению создаёт подпор: вода поднимается выше затора.
    let jamDist: number | null = null;
    if (jam) {
      const d = jam.riverKm - v.riverKm; // > 0 — затор ниже села по течению
      if (d >= 0 && d <= 2) jamDist = 0;
      else if (d > 0 && d <= 50) jamDist = d;
      if (jamDist !== null) {
        parts.jam = jamDist === 0 ? 3 : jamDist <= 20 ? 2 : 1;
        reasons.push(jamDist === 0 ? "ледовый затор у самого села" : `ледовый затор в ${Math.round(jamDist)} км ниже по течению (подпор воды)`);
      }
    }

    // 3. Оттепель в нижнем течении: лёд вскрывается, идёт ледоход — риск новых заторов.
    if (thaw && v.riverKm >= ICE_FROM_KM && (parts.q > 0 || parts.jam > 0)) {
      parts.thaw = 1;
      reasons.push(`оттепель ${s.airTempC > 0 ? "+" : ""}${s.airTempC} °C: ледоход, риск новых заторов`);
    }

    // 4. Уязвимость: дамбу уже прорывало — учитываем, если вода и так поднимается.
    const rising = parts.q + parts.jam + parts.thaw > 0;
    if (v.damWeak && rising) {
      parts.dam = 1;
      reasons.push(`уязвимая дамба — история: ${v.note}`);
    }

    const score = parts.q + parts.jam + parts.thaw + parts.dam;
    // Время до пика: при заторе рядом — часы, иначе — время добегания волны от Шардары (~3 км/ч).
    const hoursToPeak = score === 0 ? null : jamDist !== null ? Math.round(6 + jamDist / 5) : Math.round(v.riverKm / 3);

    return { village: v, level: toLevel(score), score, hoursToPeak, reasons, parts };
  });

  const pr = posts.map((p): PostReading => {
    const nearJam = jam && Math.abs(jam.riverKm - p.riverKm) <= 30 ? 60 : 0;
    const levelCm = Math.round(p.baseCm + (p.kCmPer100 * (effectiveQ - 1000)) / 100 + nearJam);
    return { id: p.id, name: p.name, levelCm, dangerCm: p.dangerCm, dangerReal: p.dangerReal, overDanger: levelCm >= p.dangerCm };
  });

  return { villages: vr, posts: pr, effectiveQ };
}

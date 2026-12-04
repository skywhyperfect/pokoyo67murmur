// Детерминированные правила риска. ИИ здесь НЕ участвует:
// риск считают прозрачные правила, ИИ только объясняет и доставляет.
import { jamSites, posts, villages, type Village } from "@/data/syr";

export type Scenario = { dischargeM3s: number; jamSite: string };
export type RiskLevel = "low" | "medium" | "high" | "critical";

export type VillageRisk = {
  village: Village;
  level: RiskLevel;
  score: number;
  hoursToPeak: number | null;
  reasons: string[];
};

export type PostReading = { id: string; name: string; levelCm: number; dangerCm: number; dangerReal: boolean; overDanger: boolean };

export const levelLabel: Record<RiskLevel, { kk: string; ru: string }> = {
  low: { kk: "Төмен", ru: "Низкий" },
  medium: { kk: "Орташа", ru: "Средний" },
  high: { kk: "Жоғары", ru: "Высокий" },
  critical: { kk: "Өте жоғары", ru: "Критический" },
};

const toLevel = (score: number): RiskLevel => (score >= 4 ? "critical" : score >= 3 ? "high" : score === 2 ? "medium" : "low");

export function computeRisk(s: Scenario): { villages: VillageRisk[]; posts: PostReading[] } {
  const jam = jamSites.find((j) => j.id === s.jamSite && j.riverKm >= 0);

  const vr = villages.map((v): VillageRisk => {
    const reasons: string[] = [];
    let score = 0;

    // 1. Превышение пропускной способности русла у села.
    const excess = s.dischargeM3s - v.capacityM3s;
    const q = excess <= 0 ? 0 : excess <= 300 ? 1 : excess <= 700 ? 2 : 3;
    if (q > 0) {
      score += q;
      reasons.push(`сброс ${s.dischargeM3s} м³/с выше пропускной способности русла у села (~${v.capacityM3s}) на ${excess}`);
    }

    // 2. Ледовый затор ниже по течению создаёт подпор: вода поднимается выше затора.
    let jamDist: number | null = null;
    if (jam) {
      const d = jam.riverKm - v.riverKm; // > 0 — затор ниже села по течению
      if (d >= 0 && d <= 2) jamDist = 0;
      else if (d > 0 && d <= 50) jamDist = d;
      if (jamDist !== null) {
        const add = jamDist === 0 ? 3 : jamDist <= 20 ? 2 : 1;
        score += add;
        reasons.push(jamDist === 0 ? "ледовый затор у самого села" : `ледовый затор в ${Math.round(jamDist)} км ниже по течению (подпор воды)`);
      }
    }

    // 3. Уязвимость: дамбу уже прорывало — учитываем только если вода и так поднимается.
    if (v.damWeak && score > 0) {
      score += 1;
      reasons.push(`уязвимая дамба (${v.note})`);
    }

    // Время до пика: при заторе рядом — часы, иначе — время добегания волны от Шардары (~3 км/ч).
    const hoursToPeak = score === 0 ? null : jamDist !== null ? Math.round(6 + jamDist / 5) : Math.round(v.riverKm / 3);

    return { village: v, level: toLevel(score), score, hoursToPeak, reasons };
  });

  const pr = posts.map((p): PostReading => {
    const nearJam = jam && Math.abs(jam.riverKm - p.riverKm) <= 30 ? 60 : 0;
    const levelCm = Math.round(p.baseCm + (p.kCmPer100 * (s.dischargeM3s - 1000)) / 100 + nearJam);
    return { id: p.id, name: p.name, levelCm, dangerCm: p.dangerCm, dangerReal: p.dangerReal, overDanger: levelCm >= p.dangerCm };
  });

  return { villages: vr, posts: pr };
}

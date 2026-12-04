// Входящие сигналы в штаб ДЧС: от спутникового ИИ-детектора и от жителей (SOS, фото).
export type Incident = {
  id: string;
  at: number;
  source: "satellite" | "sos" | "safe" | "photo";
  villageId: string | null;
  title: string;
  detail: string;
  severity: "info" | "warn" | "danger";
};

export const sourceLabel: Record<Incident["source"], { kk: string; ru: string }> = {
  satellite: { kk: "Спутник, ЖИ", ru: "Спутник, ИИ" },
  sos: { kk: "Тұрғыннан SOS", ru: "SOS от жителя" },
  safe: { kk: "Тұрғын аман", ru: "Житель в безопасности" },
  photo: { kk: "Тұрғын суреті, ЖИ", ru: "Фото жителя, ИИ" },
};

export const newIncident = (i: Omit<Incident, "id" | "at">): Incident => ({ ...i, id: crypto.randomUUID(), at: Date.now() });

/** Карточка ленты штаба: одинаковые сигналы из одного села склеены. */
export type IncidentGroup = Incident & { count: number; firstAt: number };

const GROUP_WINDOW_MS = 30 * 60_000;

/**
 * Склейка дублей: сигналы одного типа из одного села, пришедшие в пределах 30 минут
 * друг от друга, — одна карточка «×N, несколько подтверждений». Правило, без ИИ.
 * Порядок ленты сохраняется (по самому свежему сигналу группы).
 */
export function groupIncidents(list: Incident[]): IncidentGroup[] {
  const sorted = [...list].sort((a, b) => b.at - a.at);
  const out: IncidentGroup[] = [];
  const open = new Map<string, IncidentGroup>();
  for (const i of sorted) {
    const key = `${i.source}|${i.villageId ?? i.title}`;
    const g = open.get(key);
    if (g && g.firstAt - i.at <= GROUP_WINDOW_MS) {
      g.count++;
      g.firstAt = i.at;
      continue;
    }
    const ng: IncidentGroup = { ...i, count: 1, firstAt: i.at };
    open.set(key, ng);
    out.push(ng);
  }
  return out;
}

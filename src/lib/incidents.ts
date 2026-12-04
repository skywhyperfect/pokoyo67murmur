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

export const newIncident = (i: Omit<Incident, "id" | "at">): Incident => ({ ...i, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now() });

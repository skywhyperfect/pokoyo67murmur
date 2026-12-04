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

export const sourceLabel: Record<Incident["source"], string> = {
  satellite: "Спутник · ИИ",
  sos: "SOS от жителя",
  safe: "Житель в безопасности",
  photo: "Фото от жителя · ИИ",
};

export const newIncident = (i: Omit<Incident, "id" | "at">): Incident => ({ ...i, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now() });

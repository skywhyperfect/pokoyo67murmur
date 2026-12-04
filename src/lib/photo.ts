// Житель фотографирует воду у дома, трещину в дамбе, лёд — ИИ (Gemini Vision) оценивает
// и передаёт сигнал в штаб. Это второе мнение для ДЧС, а не автоматическое решение.
// Общая логика для сайта (/api/photo) и Telegram-бота.
import { Type } from "@google/genai";
import { villages } from "@/data/syr";
import { getAi, withFallback } from "@/lib/gemini";

export type PhotoAssessment = {
  relevant: boolean;
  kind: "water_rising" | "dam_damage" | "ice_jam" | "flooded_road" | "other";
  severity: number;
  summaryRu: string;
  adviceKk: string;
  adviceRu: string;
  error?: string;
};

const schema = {
  type: Type.OBJECT,
  properties: {
    relevant: { type: Type.BOOLEAN, description: "Есть ли на фото вода/лёд/дамба/подтопление, относящиеся к паводку" },
    kind: { type: Type.STRING, enum: ["water_rising", "dam_damage", "ice_jam", "flooded_road", "other"] },
    severity: { type: Type.INTEGER, description: "Опасность 1–5" },
    summaryRu: { type: Type.STRING, description: "Что видно на фото, 1–2 предложения для штаба ДЧС" },
    adviceKk: { type: Type.STRING, description: "Совет жителю на казахском, 1–2 предложения" },
    adviceRu: { type: Type.STRING, description: "Совет жителю на русском, 1–2 предложения" },
  },
  required: ["relevant", "kind", "severity", "summaryRu", "adviceKk", "adviceRu"],
};

/** Бросает исключение, если ключа нет или Gemini недоступен. image — base64. */
export async function assessPhoto(image: string, mimeType: string, villageId: unknown): Promise<PhotoAssessment> {
  const ai = getAi();
  if (!ai) throw new Error("no GEMINI_API_KEY");
  const villageName = villages.find((v) => v.id === villageId)?.nameKk ?? "";
  const res = await withFallback((model) =>
    ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType, data: image } },
            {
              text: `Фото прислал житель села ${villageName || "у Сырдарьи"} во время паводкового сезона.
Оцени, есть ли признаки опасности: подъём воды к домам, повреждение/фильтрация дамбы, ледовый затор, затопленная дорога.
Если на фото нет ничего, связанного с паводком, — relevant=false, severity=1. Не выдумывай того, чего не видно.`,
            },
          ],
        },
      ],
      config: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
    }),
  );
  const out = JSON.parse(res.text ?? "{}") as PhotoAssessment;
  out.severity = Math.min(5, Math.max(1, Math.round(Number(out.severity) || 1)));
  return out;
}

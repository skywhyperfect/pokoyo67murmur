import { rateLimited, tooMany } from "@/lib/ratelimit";
import { Type } from "@google/genai";
import { villages } from "@/data/syr";
import { geminiErrorMessage, getAi, withFallback } from "@/lib/gemini";

// Житель фотографирует воду у дома, трещину в дамбе, лёд — ИИ (Gemini Vision) оценивает
// и передаёт сигнал в штаб. Это второе мнение для ДЧС, а не автоматическое решение.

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

const MAX_BYTES = 3_500_000; // лимит тела запроса Vercel ~4.5 МБ; клиент сжимает фото

export async function POST(request: Request) {
  if (rateLimited(request, "photo", 10)) return tooMany();
  let image = "";
  let mimeType = "image/jpeg";
  let villageName = "";
  try {
    const body = await request.json();
    image = String(body.image ?? "");
    mimeType = /^image\/(jpeg|png|webp)$/.test(body.mimeType) ? body.mimeType : "image/jpeg";
    villageName = villages.find((v) => v.id === body.villageId)?.nameKk ?? "";
  } catch {}
  if (!image || image.length > MAX_BYTES) return Response.json({ error: "Нужно фото до ~2.5 МБ." }, { status: 400 });

  const ai = getAi();
  if (!ai) return Response.json({ error: "Нет ключа API." }, { status: 500 });

  try {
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
    return Response.json(JSON.parse(res.text ?? "{}") as PhotoAssessment);
  } catch (err) {
    console.error(err);
    return Response.json({ error: geminiErrorMessage(err) }, { status: 502 });
  }
}

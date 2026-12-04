import { ApiError, GoogleGenAI } from "@google/genai";
import { site } from "@/config/site";

// Бесплатный тариф Gemini API. Модель можно сменить через GEMINI_MODEL в .env.local.
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
// Если основная модель перегружена (503) или упёрлась в лимит (429) — пробуем запасные.
const FALLBACK_MODELS = ["gemini-3.1-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"];
const RETRYABLE = new Set([429, 500, 503]);

type ChatMessage = { role: "user" | "assistant"; content: string };

const textResponse = (body: BodyInit) =>
  new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  let messages: ChatMessage[];
  try {
    ({ messages } = await request.json());
    if (!Array.isArray(messages) || messages.length === 0) throw new Error();
  } catch {
    return Response.json({ error: "Нужен список сообщений в поле messages." }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return textResponse("\u0000Нет ключа API. Добавь GEMINI_API_KEY в .env.local и перезапусти сервер.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const contents = messages.slice(-20).map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
      const models = [MODEL, ...FALLBACK_MODELS.filter((m) => m !== MODEL)];

      try {
        for (let i = 0; ; i++) {
          let sent = false;
          try {
            const response = await ai.models.generateContentStream({
              model: models[i],
              contents,
              config: { systemInstruction: site.systemPrompt },
            });
            for await (const chunk of response) {
              if (chunk.text) {
                controller.enqueue(encoder.encode(chunk.text));
                sent = true;
              }
            }
            break;
          } catch (err) {
            // Повторяем на другой модели, только если пользователь ещё ничего не увидел.
            const status = err instanceof ApiError ? err.status : 0;
            if (sent || !RETRYABLE.has(status) || i === models.length - 1) throw err;
            console.warn(`Gemini ${models[i]} → ${status}, пробую ${models[i + 1]}`);
          }
        }
      } catch (err) {
        console.error(err);
        const status = err instanceof ApiError ? err.status : 0;
        const message =
          status === 400 || status === 401 || status === 403
            ? "Ключ API не подходит. Проверь GEMINI_API_KEY в .env.local."
            : status === 429
              ? "Лимит бесплатного тарифа на минуту исчерпан. Подожди немного и отправь снова."
              : "ИИ сейчас недоступен. Проверь интернет и отправь снова.";
        controller.enqueue(encoder.encode(`\u0000${message}`));
      } finally {
        controller.close();
      }
    },
  });

  return textResponse(stream);
}

import { ApiError, GoogleGenAI } from "@google/genai";

// Бесплатный тариф Gemini API. Модель можно сменить через GEMINI_MODEL в .env.local.
export const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
// Если основная модель перегружена (503) или упёрлась в лимит (429) — пробуем запасные.
const FALLBACK_MODELS = ["gemini-3.1-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"];
const RETRYABLE = new Set([429, 500, 503]);

export const modelChain = () => [MODEL, ...FALLBACK_MODELS.filter((m) => m !== MODEL)];

export function getAi() {
  const apiKey = process.env.GEMINI_API_KEY;
  return apiKey ? new GoogleGenAI({ apiKey }) : null;
}

export const errorStatus = (err: unknown) => (err instanceof ApiError ? err.status : 0);
export const isRetryable = (err: unknown) => RETRYABLE.has(errorStatus(err));

/** Сообщение об ошибке Gemini для пользователя, по-русски. */
export function geminiErrorMessage(err: unknown) {
  const status = errorStatus(err);
  return status === 400 || status === 401 || status === 403
    ? "Ключ API не подходит. Проверь GEMINI_API_KEY."
    : status === 429
      ? "Лимит бесплатного тарифа на минуту исчерпан. Подожди немного и отправь снова."
      : "ИИ сейчас недоступен. Проверь интернет и отправь снова.";
}

/** Вызывает fn с каждой моделью цепочки, пока не получится (повтор только на 429/500/503). */
export async function withFallback<T>(fn: (model: string) => Promise<T>): Promise<T> {
  const models = modelChain();
  for (let i = 0; ; i++) {
    try {
      return await fn(models[i]);
    } catch (err) {
      if (!isRetryable(err) || i === models.length - 1) throw err;
      console.warn(`Gemini ${models[i]} → ${errorStatus(err)}, пробую ${models[i + 1]}`);
    }
  }
}

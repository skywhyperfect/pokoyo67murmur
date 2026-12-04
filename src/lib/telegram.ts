// Тонкий клиент Telegram Bot API (без библиотек). Токен только на сервере.
import { createHash } from "node:crypto";

export const BOT_USERNAME = "SyrSaqshysyBot";
export const botLink = (villageId?: string) => `https://t.me/${BOT_USERNAME}${villageId ? `?start=${villageId}` : ""}`;

const token = () => process.env.TELEGRAM_BOT_TOKEN ?? "";
export const telegramEnabled = () => token() !== "";

/** Секрет webhook: Telegram присылает его в заголовке X-Telegram-Bot-Api-Secret-Token. Выводим из токена. */
export const webhookSecret = () => createHash("sha256").update(`webhook:${token()}`).digest("hex").slice(0, 48);

export async function tg<T = unknown>(method: string, body: Record<string, unknown>): Promise<T | null> {
  if (!token()) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
    if (!data.ok) {
      console.warn(`telegram ${method}:`, data.description);
      return null;
    }
    return data.result ?? null;
  } catch (err) {
    console.warn(`telegram ${method}:`, err instanceof Error ? err.message : err);
    return null;
  }
}

export const sendMessage = (chatId: number, text: string, extra: Record<string, unknown> = {}) =>
  tg("sendMessage", { chat_id: chatId, text, link_preview_options: { is_disabled: true }, ...extra });

/** Скачивает файл из Telegram (фото жителя) в base64. */
export async function downloadFile(fileId: string): Promise<string | null> {
  const file = await tg<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
  if (!file?.file_path || (file.file_size ?? 0) > 5_000_000) return null;
  try {
    const res = await fetch(`https://api.telegram.org/file/bot${token()}/${file.file_path}`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer()).toString("base64");
  } catch {
    return null;
  }
}

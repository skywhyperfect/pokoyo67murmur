import { handleUpdate, type TgUpdate } from "@/lib/bot";
import { telegramEnabled, webhookSecret } from "@/lib/telegram";

// Webhook Telegram-бота @SyrSaqshysyBot. Telegram подписывает запрос секретом (задаётся в setWebhook).
export const maxDuration = 30;

export async function POST(request: Request) {
  if (!telegramEnabled() || request.headers.get("x-telegram-bot-api-secret-token") !== webhookSecret()) {
    return new Response("forbidden", { status: 403 });
  }
  try {
    await handleUpdate((await request.json()) as TgUpdate);
  } catch (err) {
    // Всегда 200: иначе Telegram будет бесконечно повторять то же сообщение.
    console.error("telegram webhook:", err instanceof Error ? err.message : err);
  }
  return Response.json({ ok: true });
}

import { handleWaMessage, type WaMessage } from "@/lib/wabot";
import { waSignatureOk, waVerifyToken } from "@/lib/whatsapp";

// Webhook WhatsApp Cloud API. GET — проверка Meta при подключении, POST — входящие сообщения и нажатия кнопок.
export const maxDuration = 30;

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const want = waVerifyToken();
  if (q.get("hub.mode") === "subscribe" && want && q.get("hub.verify_token") === want) {
    return new Response(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
  }
  return new Response("forbidden", { status: 403 });
}

type WaWebhook = { entry?: { changes?: { value?: { messages?: WaMessage[] } }[] }[] };

export async function POST(request: Request) {
  const raw = await request.text();
  if (!waSignatureOk(raw, request.headers.get("x-hub-signature-256"))) return new Response("forbidden", { status: 403 });
  let body: WaWebhook;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("ok");
  }
  const messages = (body.entry ?? []).flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.messages ?? []);
  // Статусы доставки (value.statuses) игнорируем. Ошибки не отдаём Meta, иначе она будет повторять запрос.
  for (const m of messages.slice(0, 5)) {
    try {
      await handleWaMessage(m);
    } catch (err) {
      console.error("whatsapp webhook:", err instanceof Error ? err.message : err);
    }
  }
  return new Response("ok");
}

// Тонкий клиент WhatsApp Cloud API (Meta, официальный). Токен только на сервере.
import { createHmac, timingSafeEqual } from "node:crypto";

const GRAPH = "https://graph.facebook.com/v23.0";
const token = () => process.env.WHATSAPP_TOKEN ?? "";
const phoneId = () => process.env.WHATSAPP_PHONE_ID ?? "";
export const waEnabled = () => token() !== "" && phoneId() !== "";
export const waVerifyToken = () => process.env.WHATSAPP_VERIFY_TOKEN ?? "";

/** Подпись запроса от Meta (X-Hub-Signature-256). Без секрета приложения webhook закрыт: иначе SOS можно подделать. */
export function waSignatureOk(raw: string, header: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET ?? "";
  if (!secret) return false;
  if (!header?.startsWith("sha256=")) return false;
  const want = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(header.slice(7));
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Результат отправки: ok или код ошибки Meta (131047 — прошло больше 24 ч с последнего сообщения жителя). */
export async function waSend(to: string, payload: Record<string, unknown>): Promise<{ ok: boolean; code?: number }> {
  if (!waEnabled()) return { ok: false };
  try {
    const res = await fetch(`${GRAPH}/${phoneId()}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...payload }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { ok: true };
    const err = ((await res.json().catch(() => ({}))) as { error?: { code?: number; message?: string } }).error;
    console.warn("whatsapp send:", err?.code, err?.message);
    return { ok: false, code: err?.code };
  } catch (err) {
    console.warn("whatsapp send:", err instanceof Error ? err.message : err);
    return { ok: false };
  }
}

export const waText = (to: string, body: string) => waSend(to, { type: "text", text: { body: body.slice(0, 4000), preview_url: false } });

/** Сообщение с кнопками ответа (до 3, подпись ≤ 20 символов, текст ≤ 1024). */
export const waButtons = (to: string, body: string, buttons: { id: string; title: string }[]) =>
  waSend(to, {
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: body.slice(0, 1024) },
      action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) },
    },
  });

// Подпись оповещений: /api/alerts подписывает тексты, которые сгенерировал сервер,
// /api/telegram/notify рассылает жителям только подписанные. Так через рассылку нельзя
// отправить подписчикам произвольный текст — только то, что написал наш сервер.
import { createHmac, timingSafeEqual } from "node:crypto";

type Signable = { villageId: string; kk: string; ru: string };

const key = () => process.env.SUPABASE_SECRET_KEY || process.env.TELEGRAM_BOT_TOKEN || "";

export function signAlert(a: Signable) {
  const k = key();
  return k ? createHmac("sha256", k).update(`${a.villageId}\n${a.kk}\n${a.ru}`).digest("hex") : "";
}

export function verifyAlert(a: Signable & { sig?: unknown }) {
  const expected = signAlert(a);
  if (!expected || typeof a.sig !== "string" || a.sig.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(a.sig), Buffer.from(expected));
}

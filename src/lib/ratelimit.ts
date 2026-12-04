// Простой лимит запросов по IP (в памяти инстанса): защищает бесплатную квоту Gemini и ленту SOS от спама.
// Лимиты щедрые — жюри в одном зале может выходить в интернет с одного IP.

const hits = new Map<string, number[]>();

export function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
}

/** true — лимит превышен. max запросов за windowMs на пару (IP, bucket). */
export function rateLimited(request: Request, bucket: string, max: number, windowMs = 60_000) {
  return limitedKey(`${bucket}|${clientIp(request)}`, max, windowMs);
}

/** То же по произвольному ключу (например, chat_id в Telegram). */
export function limitedKey(key: string, max: number, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear(); // не растём бесконечно
  return false;
}

export const tooMany = () =>
  Response.json({ error: "Слишком много запросов. Подождите минуту и попробуйте снова." }, { status: 429 });

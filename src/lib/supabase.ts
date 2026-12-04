import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Incident } from "@/lib/incidents";

// Supabase (бесплатный тариф): общая лента сигналов для всех устройств.
// Если переменные не заданы, приложение работает как раньше — сигналы живут только в этой вкладке.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

let browserClient: SupabaseClient | null = null;

/** Клиент для браузера: только чтение и Realtime (публичный ключ, RLS разрешает только select). */
export function getBrowserSupabase() {
  if (!url || !publishableKey) return null;
  browserClient ??= createClient(url, publishableKey, { auth: { persistSession: false } });
  return browserClient;
}

/** Клиент для сервера: запись (секретный ключ, никогда не попадает в браузер). */
export function getServerSupabase() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return null;
  return createClient(url, secret, { auth: { persistSession: false } });
}

export type IncidentRow = {
  id: string;
  created_at: string;
  source: Incident["source"];
  village_id: string | null;
  severity: Incident["severity"];
  title: string;
  detail: string;
};

export const fromRow = (r: IncidentRow): Incident => ({
  id: r.id,
  at: new Date(r.created_at).getTime(),
  source: r.source,
  villageId: r.village_id,
  severity: r.severity,
  title: r.title,
  detail: r.detail,
});

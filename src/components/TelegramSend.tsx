"use client";

import { useEffect, useState } from "react";
import type { NotifyResponse } from "@/app/api/telegram/notify/route";
import type { Alert } from "@/app/api/alerts/route";
import { useLang } from "@/lib/i18n";
import type { Scenario } from "@/lib/risk";

const BOT = "@SyrSaqshysyBot";

/** Штаб: разослать оповещения подписчикам Telegram-бота по их сёлам. */
export function TelegramSend({ scenario, alerts, disabled }: { scenario: Scenario; alerts: Alert[]; disabled?: boolean }) {
  const { t } = useLang();
  const [info, setInfo] = useState<NotifyResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/telegram/notify")
      .then((r) => r.json())
      .then((d: NotifyResponse) => alive && setInfo(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (info && !info.enabled) return null;

  async function send() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/telegram/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario, alerts }),
      });
      const d = (await res.json()) as NotifyResponse;
      if (d.subscribers !== undefined) setInfo(d);
      const wa = d.wa?.enabled ? ` · WhatsApp: ${d.wa.notified ?? 0}${d.wa.expired ? t(` (${d.wa.expired} — 24 сағ өтті)`, ` (${d.wa.expired} — прошло 24 ч)`) : ""}` : "";
      setResult(
        d.error
          ? d.error
          : t(`Telegram: ${d.notified ?? 0} тұрғын${wa} (${d.villages ?? 0} ауыл).`, `Telegram: ${d.notified ?? 0} жителей${wa} (${d.villages ?? 0} сёл).`),
      );
    } catch {
      setResult(t("Сервермен байланыс жоқ.", "Нет связи с сервером."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tg-send">
      <button type="button" className="cta" onClick={send} disabled={busy || disabled}>
        {busy ? t("Жіберілуде…", "Отправка…") : info?.wa?.enabled ? t("Telegram мен WhatsApp-қа жіберу", "Разослать в Telegram и WhatsApp") : t("Telegram арқылы жіберу", "Разослать в Telegram")}
      </button>
      <p className="ai-note" role="status">
        {result ??
          (info
            ? t(
                `${BOT}: ${info.subscribers} жазылушы${info.wa?.enabled ? ` · WhatsApp: ${info.wa.subscribers}` : ""}. Әркім өз ауылының ескертуін алады.`,
                `${BOT}: подписчиков ${info.subscribers}${info.wa?.enabled ? ` · WhatsApp: ${info.wa.subscribers}` : ""}. Каждый получит оповещение своего села.`,
              )
            : BOT)}
      </p>
    </div>
  );
}

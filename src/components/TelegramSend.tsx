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
      setResult(
        d.error
          ? d.error
          : t(`Жіберілді: ${d.notified ?? 0} тұрғынға (${d.villages ?? 0} ауыл).`, `Отправлено: ${d.notified ?? 0} жителям (${d.villages ?? 0} сёл).`),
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
        {busy ? t("Жіберілуде…", "Отправка…") : t("Telegram арқылы жіберу", "Разослать в Telegram")}
      </button>
      <p className="ai-note" role="status">
        {result ??
          (info
            ? t(`${BOT}: ${info.subscribers} жазылушы. Әркім өз ауылының ескертуін алады.`, `${BOT}: подписчиков ${info.subscribers}. Каждый получит оповещение своего села.`)
            : BOT)}
      </p>
    </div>
  );
}

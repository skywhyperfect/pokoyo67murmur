"use client";

import { useState } from "react";
import type { Alert } from "@/app/api/alerts/route";
import { villages } from "@/data/syr";
import { Tyrna } from "./Tyrna";

// Макет телефона жителя: так оповещение выглядит в WhatsApp.
// Реальная массовая рассылка — следующий шаг (WhatsApp Business API через ДЧС);
// кнопка «Отправить в WhatsApp» открывает настоящий WhatsApp с готовым текстом.
export function PhoneAlert({ alerts, villageId, onVillage }: { alerts: Alert[]; villageId: string | null; onVillage: (id: string) => void }) {
  const [lang, setLang] = useState<"kk" | "ru">("kk");
  const alert = alerts.find((a) => a.villageId === villageId) ?? alerts[0];
  if (!alert) return null;
  const v = villages.find((x) => x.id === alert.villageId);
  const text = `Сыр Сақшысы — ${v?.nameKk}\n\n${alert[lang]}`;

  return (
    <div className="phone-wrap">
      <div className="phone" aria-label="Телефон жителя">
        <div className="phone-bar">
          <Tyrna size={28} />
          <div>
            <strong>Сыр Сақшысы</strong>
            <small>ТЖ ресми ескертуі / официальное оповещение</small>
          </div>
        </div>
        <div className="phone-chat">
          <div className="wa-bubble">
            <span className="wa-village">{v?.nameKk}</span>
            {alert[lang]}
            <span className="wa-time">қазір / сейчас</span>
          </div>
        </div>
      </div>

      <div className="phone-actions">
        <div className="seg" role="group" aria-label="Тіл / язык">
          <button type="button" aria-pressed={lang === "kk"} onClick={() => setLang("kk")}>
            Қазақша
          </button>
          <button type="button" aria-pressed={lang === "ru"} onClick={() => setLang("ru")}>
            Русский
          </button>
        </div>
        <select value={alert.villageId} onChange={(e) => onVillage(e.target.value)} aria-label="Ауыл / село">
          {alerts.map((a) => (
            <option key={a.villageId} value={a.villageId}>
              {villages.find((x) => x.id === a.villageId)?.nameKk}
            </option>
          ))}
        </select>
        <a className="wa-send" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          WhatsApp-қа жіберу / Отправить в WhatsApp
        </a>
      </div>
    </div>
  );
}

"use client";

import type { Alert } from "@/app/api/alerts/route";
import { villages } from "@/data/syr";
import { useLang } from "@/lib/i18n";
import { waShareLink } from "@/lib/share";
import { Mascot } from "./Mascot";

// Макет телефона жителя: так оповещение выглядит в WhatsApp.
// Реальная массовая рассылка — следующий шаг (WhatsApp Business API через ДЧС);
// кнопка «Отправить в WhatsApp» открывает настоящий WhatsApp с готовым текстом.
export function PhoneAlert({ alerts, villageId, onVillage }: { alerts: Alert[]; villageId: string | null; onVillage: (id: string) => void }) {
  const { lang, t } = useLang();
  const alert = alerts.find((a) => a.villageId === villageId) ?? alerts[0];
  if (!alert) return null;
  const v = villages.find((x) => x.id === alert.villageId);

  return (
    <div className="phone-wrap">
      <div className="phone" aria-label={t("Тұрғын телефоны", "Телефон жителя")}>
        <div className="phone-bar">
          <Mascot size={28} />
          <div>
            <strong>Сыр Сақшысы</strong>
            <small>{t("ТЖД ресми ескертуі", "официальное оповещение ДЧС")}</small>
          </div>
        </div>
        <div className="phone-chat">
          <div className="wa-bubble">
            <span className="wa-village">{lang === "kk" ? v?.nameKk : v?.nameRu}</span>
            {alert[lang]}
            <span className="wa-time">{t("қазір", "сейчас")}</span>
          </div>
        </div>
      </div>

      <div className="phone-actions">
        <select value={alert.villageId} onChange={(e) => onVillage(e.target.value)} aria-label={t("Ауыл", "Село")}>
          {alerts.map((a) => (
            <option key={a.villageId} value={a.villageId}>
              {lang === "kk" ? villages.find((x) => x.id === a.villageId)?.nameKk : villages.find((x) => x.id === a.villageId)?.nameRu}
            </option>
          ))}
        </select>
        <a className="wa-send" href={waShareLink((lang === "kk" ? v?.nameKk : v?.nameRu) ?? "", alert.villageId, alert[lang], lang)} target="_blank" rel="noreferrer">
          {t("WhatsApp арқылы жіберу", "Отправить в WhatsApp")}
        </a>
      </div>
    </div>
  );
}

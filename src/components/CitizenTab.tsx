"use client";

import { useState } from "react";
import type { PhotoAssessment } from "@/app/api/photo/route";
import { villages } from "@/data/syr";
import { useLang } from "@/lib/i18n";
import { newIncident, type Incident } from "@/lib/incidents";
import { computeRisk, levelLabel, zoneOf, type Scenario } from "@/lib/risk";
import type { AlertsState } from "./App";
import { Chat } from "./Chat";
import { formatPeak } from "./HqTab";
import { templateAlerts } from "@/lib/fallback";
import { waShareLink, waSubscribeLink } from "@/lib/share";
import { QrJoin } from "./QrJoin";
import { Mascot } from "./Mascot";

/** Сжимаем фото в браузере до ~1280px JPEG, чтобы уложиться в лимит запроса. */
async function compress(file: File): Promise<{ data: string; preview: string }> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);
  const preview = canvas.toDataURL("image/jpeg", 0.82);
  return { data: preview.split(",")[1], preview };
}

export function CitizenTab({
  scenario,
  setScenario,
  risk,
  selected,
  setSelected,
  alerts,
  addIncident,
}: {
  scenario: Scenario;
  setScenario: (s: Scenario) => void;
  risk: ReturnType<typeof computeRisk>;
  selected: string | null;
  setSelected: (id: string | null) => void;
  alerts: AlertsState;
  addIncident: (i: Incident) => void;
}) {
  const { lang, t } = useLang();
  const villageId = selected ?? "zhosaly";
  const r = risk.villages.find((v) => v.village.id === villageId)!;
  const v = r.village;
  const zone = zoneOf(r.level, r.hoursToPeak);
  // Оповещение от штаба: текст ИИ, если штаб его сформировал для этого села; иначе — по шаблону из тех же фактов
  // (ИИ пишет тексты для 6 самых опасных сёл, остальным уходит шаблонное).
  const aiAlert = alerts?.alerts.find((a) => a.villageId === villageId);
  const alert = aiAlert ?? (alerts && !alerts.error && r.level !== "low" ? templateAlerts([r]).alerts[0] : undefined);
  const [sent, setSent] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ preview: string; result?: PhotoAssessment; busy: boolean } | null>(null);
  const vName = lang === "kk" ? v.nameKk : v.nameRu;
  // В WhatsApp: оповещение штаба, если есть; иначе — текущая обстановка села из тех же фактов.
  const shareText =
    alert?.[lang] ??
    [
      zone[lang] + ".",
      r.hoursToPeak !== null ? t(`Су шыңы ${formatPeak(r.hoursToPeak, t)}.`, `Пик воды ${formatPeak(r.hoursToPeak, t)}.`) : "",
      t(`Эвакопункт: ${v.evacKk}.`, `Эвакопункт: ${v.evacRu}.`),
      t(`Малды: ${v.livestockKk}.`, `Скот: ${v.livestockKk}.`),
      t(`${v.roadRiskKk} арқылы жүрмеңіз.`, `Не ехать через: ${v.roadRiskRu}.`),
      t("Төтенше жағдайда: 112", "Экстренно: 112"),
    ]
      .filter(Boolean)
      .join(" ");

  function signal(kind: "safe" | "sos") {
    addIncident(
      newIncident(
        kind === "sos"
          ? {
              source: "sos",
              villageId,
              severity: "danger",
              title: t(`${v.nameKk}: қайық не эвакуация керек`, `${v.nameRu}: нужна лодка или эвакуация`),
              detail: t("Тұрғын геолокациясымен SOS жіберді (демо)", "Житель отправил SOS с геопозицией (демо)"),
            }
          : {
              source: "safe",
              villageId,
              severity: "info",
              title: t(`${v.nameKk}: тұрғын аман`, `${v.nameRu}: житель в безопасности`),
              detail: t("«Мен аманмын» белгісі", "Отметка «Я в безопасности»"),
            },
      ),
    );
    setSent(
      kind === "sos"
        ? t("SOS штабқа жіберілді. Құтқарушылар хабардар.", "SOS отправлен в штаб. Спасатели получили сигнал.")
        : t("Белгі штабқа жіберілді.", "Отметка отправлена в штаб."),
    );
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    const { data, preview } = await compress(file);
    setPhoto({ preview, busy: true });
    try {
      const res = await fetch("/api/photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: data, mimeType: "image/jpeg", villageId }),
      });
      const result = (await res.json()) as PhotoAssessment;
      setPhoto({ preview, result, busy: false });
      // ИИ подтвердил серьёзную угрозу — это повышает риск села в формуле (+1).
      if (!result.error && result.relevant && result.severity >= 4 && !scenario.photoVillages.includes(villageId)) {
        setScenario({ ...scenario, photoVillages: [...scenario.photoVillages, villageId] });
      }
      if (!result.error && result.relevant) {
        addIncident(
          newIncident({
            source: "photo",
            villageId,
            severity: result.severity >= 4 ? "danger" : result.severity >= 3 ? "warn" : "info",
            title: t(`${v.nameKk}: тұрғын суреті, қауіп ${result.severity}/5`, `${v.nameRu}: фото жителя, опасность ${result.severity}/5`),
            detail: result.summaryRu,
          }),
        );
      }
    } catch {
      setPhoto({ preview, busy: false, result: { error: t("Сервермен байланыс жоқ.", "Нет связи с сервером.") } as PhotoAssessment });
    }
  }

  return (
    <section className="citizen" aria-labelledby="cit-title">
      <div className="citizen-intro">
        <h2 id="cit-title">{t("Тұрғын өз телефонында не көреді", "Что житель видит на своём телефоне")}</h2>
        <p className="muted">
          {t(
            "Өз ауылының аймағы, су шыңы, эвакопункт, малды қайда айдау және қай жолмен жүрмеу. SOS бір басумен штабқа жетеді, Покойо қазақша және орысша жауап береді.",
            "Зона своего села, когда пик воды, куда эвакопункт, куда гнать скот и какой дорогой не ехать. SOS одним нажатием уходит в штаб, Покойо отвечает на казахском и русском.",
          )}
        </p>
        <label className="village-pick">
          <span>{t("Ауыл", "Село")}</span>
          <select value={villageId} onChange={(e) => setSelected(e.target.value)}>
            {villages.map((x) => (
              <option key={x.id} value={x.id}>
                {lang === "kk" ? x.nameKk : x.nameRu}
              </option>
            ))}
          </select>
        </label>
        <QrJoin villageId={villageId} />
        <a className="tg-link" href={`https://t.me/SyrSaqshysyBot?start=${villageId}`} target="_blank" rel="noreferrer">
          {t(`Telegram-ботқа жазылу: ${vName}`, `Подписаться в Telegram: ${vName}`)}
        </a>
        {waSubscribeLink(villageId) && (
          <a className="tg-link wa-link" href={waSubscribeLink(villageId)} target="_blank" rel="noreferrer">
            {t(`WhatsApp-қа жазылу: ${vName}`, `Подписаться в WhatsApp: ${vName}`)}
          </a>
        )}
      </div>

      <div className="phone-frame">
        <div className="phone-screen">
        <div className={`app-zone zone-${zone.id}`}>
          <Mascot size={48} />
          <div>
            <p className="zone-village">{vName}</p>
            <p className="zone-title">{zone[lang]}</p>
          </div>
        </div>
        <div className="phone-body">
          <dl className="facts">
            <dt>{t("Қауіп деңгейі", "Уровень риска")}</dt>
            <dd>{levelLabel[r.level][lang]}</dd>
            <dt>{t("Су шыңы", "Пик воды")}</dt>
            <dd>{r.hoursToPeak === null ? t("күтілмейді", "не ожидается") : formatPeak(r.hoursToPeak, t)}</dd>
            <dt>{t("Эвакопункт", "Эвакопункт")}</dt>
            <dd>{t(v.evacKk, v.evacRu)}</dd>
            <dt>{t("Малды апару", "Куда перегнать скот")}</dt>
            <dd>{v.livestockKk}</dd>
            <dt>{t("Бұл жолмен жүрмеңіз", "Не ехать через")}</dt>
            <dd>{t(v.roadRiskKk, v.roadRiskRu)}</dd>
          </dl>
          {alert && <p className="wa-bubble wa-inline">{alert[lang]}</p>}
          <a className="wa-send wa-share" href={waShareLink(vName, villageId, shareText, lang, !!alert)} target="_blank" rel="noreferrer">
            {alert ? t("Ескертуді көршілерге WhatsApp арқылы жіберу", "Переслать оповещение соседям в WhatsApp") : t("Жағдайды көршілерге WhatsApp арқылы жіберу", "Переслать обстановку соседям в WhatsApp")}
          </a>

          <div className="sos">
            <button type="button" className="sos-safe" onClick={() => signal("safe")}>
              {t("Мен аманмын", "Я в безопасности")}
            </button>
            <button type="button" className="sos-help" onClick={() => signal("sos")}>
              {t("Көмек керек: қайық, эвакуация", "Нужна помощь: лодка, эвакуация")}
            </button>
          </div>
          {sent && (
            <p className="sent" role="status">
              {sent}
            </p>
          )}

          <label className="photo-btn">
            {t("Су не бөгетті суретке түсіріп жіберу", "Сфотографировать воду или дамбу")}
            <input type="file" accept="image/*" capture="environment" onChange={(e) => onPhoto(e.target.files?.[0])} hidden />
          </label>
          {photo && (
            <div className="photo-result">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.preview} alt={t("Тұрғын суреті", "Фото жителя")} />
              <div>
                {photo.busy ? (
                  <p>{t("ЖИ суретті талдап жатыр…", "ИИ анализирует фото…")}</p>
                ) : photo.result?.error ? (
                  <p className="bubble bubble-error">{photo.result.error}</p>
                ) : photo.result && !photo.result.relevant ? (
                  <p>{t("Суретте тасқын белгілері көрінбейді. Штабқа жіберілмеді.", "На фото нет признаков паводка. В штаб не отправлено.")}</p>
                ) : (
                  photo.result && (
                    <>
                      <p>
                        <strong>
                          {t("Қауіп", "Опасность")} {photo.result.severity}/5.
                        </strong>{" "}
                        {t(photo.result.adviceKk, photo.result.adviceRu)}
                      </p>
                      <p className="muted">
                        {t("Сигнал ТЖ штабына жіберілді.", "Сигнал отправлен в штаб ДЧС.")}
                        {photo.result.severity >= 4 ? t(" Ауылдың қаупі көтерілді (+1).", " Риск села повышен (+1).") : ""}
                      </p>
                    </>
                  )
                )}
              </div>
            </div>
          )}

        <Chat key={villageId} villageId={villageId} scenario={scenario} />
        </div>
        </div>
      </div>
    </section>
  );
}

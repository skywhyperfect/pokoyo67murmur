"use client";

import { useState } from "react";
import type { PhotoAssessment } from "@/app/api/photo/route";
import { villages } from "@/data/syr";
import { newIncident, type Incident } from "@/lib/incidents";
import { computeRisk, levelLabel, zoneOf, type Scenario } from "@/lib/risk";
import type { AlertsState } from "./App";
import { Chat } from "./Chat";
import { formatPeak } from "./HqTab";
import { Tyrna } from "./Tyrna";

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
  const villageId = selected ?? "zhosaly";
  const r = risk.villages.find((v) => v.village.id === villageId)!;
  const zone = zoneOf(r.level);
  const alert = alerts?.alerts.find((a) => a.villageId === villageId);
  const [sent, setSent] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ preview: string; result?: PhotoAssessment; busy: boolean } | null>(null);

  function signal(kind: "safe" | "sos") {
    addIncident(
      newIncident(
        kind === "sos"
          ? { source: "sos", villageId, severity: "danger", title: `${r.village.nameKk}: нужна эвакуация / лодка`, detail: "Житель отправил SOS с геопозицией (демо)" }
          : { source: "safe", villageId, severity: "info", title: `${r.village.nameKk}: житель в безопасности`, detail: "Отметка «Мен аманмын»" },
      ),
    );
    setSent(kind === "sos" ? "SOS штабқа жіберілді / SOS отправлен в штаб" : "Белгі жіберілді / Отметка отправлена");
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
            title: `${r.village.nameKk}: фото жителя, опасность ${result.severity}/5`,
            detail: result.summaryRu,
          }),
        );
      }
    } catch {
      setPhoto({ preview, busy: false, result: { error: "Нет связи с сервером." } as PhotoAssessment });
    }
  }

  return (
    <section className="panel" aria-labelledby="cit-title">
      <div className="panel-head">
        <h2 id="cit-title">Тұрғынға / Жителю</h2>
        <label className="control control-inline">
          <span>Менің ауылым / моё село</span>
          <select value={villageId} onChange={(e) => setSelected(e.target.value)}>
            {villages.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nameKk}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="citizen">
        <div className={`card zone-card zone-${zone.id}`}>
          <div className="zone-top">
            <Tyrna size={56} />
            <div>
              <p className="zone-title">{zone.kk}</p>
              <p className="muted">{zone.ru}</p>
            </div>
          </div>
          <dl className="facts">
            <dt>Қауіп / риск</dt>
            <dd>
              {levelLabel[r.level].kk} / {levelLabel[r.level].ru}
            </dd>
            <dt>Су шыңы / пик воды</dt>
            <dd>{formatPeak(r.hoursToPeak)}</dd>
            <dt>Эвакопункт</dt>
            <dd>{r.village.evacKk}</dd>
            <dt>Мал / скот</dt>
            <dd>{r.village.livestockKk}</dd>
            <dt>Бұл жолмен жүрмеңіз / не ехать</dt>
            <dd>{r.village.roadRiskKk}</dd>
          </dl>
          {alert && <p className="wa-bubble wa-inline">{alert.kk}</p>}

          <div className="sos">
            <button type="button" className="sos-safe" onClick={() => signal("safe")}>
              Мен аманмын / Я в безопасности
            </button>
            <button type="button" className="sos-help" onClick={() => signal("sos")}>
              Көмек керек: қайық / эвакуация
            </button>
          </div>
          {sent && <p className="muted" role="status">{sent}</p>}

          <label className="photo-btn">
            Суретке түсіріп жіберу / Сфотографировать воду или дамбу
            <input type="file" accept="image/*" capture="environment" onChange={(e) => onPhoto(e.target.files?.[0])} hidden />
          </label>
          {photo && (
            <div className="photo-result">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.preview} alt="Фото жителя" />
              <div>
                {photo.busy ? (
                  <p>ИИ суретті талдап жатыр… / ИИ анализирует фото…</p>
                ) : photo.result?.error ? (
                  <p className="bubble bubble-error">{photo.result.error}</p>
                ) : photo.result && !photo.result.relevant ? (
                  <p>На фото не видно признаков паводка. Сигнал в штаб не отправлен.</p>
                ) : (
                  photo.result && (
                    <>
                      <p>
                        <strong>Опасность {photo.result.severity}/5.</strong> {photo.result.summaryRu}
                      </p>
                      <p>{photo.result.adviceKk}</p>
                      <p className="muted">
                        Сигнал отправлен в штаб ДЧС.{photo.result.severity >= 4 ? " Риск села повышен (+1 в формуле)." : ""}
                      </p>
                    </>
                  )
                )}
              </div>
            </div>
          )}
        </div>

        <Chat villageId={villageId} scenario={scenario} />
      </div>
    </section>
  );
}

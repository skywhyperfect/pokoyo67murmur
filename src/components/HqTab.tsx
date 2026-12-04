"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { AlertsResponse } from "@/app/api/alerts/route";
import { objectLabel } from "@/data/syr";
import { sourceLabel, type Incident } from "@/lib/incidents";
import { computeRisk, levelLabel, scenarioKey, zoneOf, type Scenario } from "@/lib/risk";
import type { AlertsState } from "./App";
import { ScenarioControls, WhatIf } from "./Controls";
import { PhoneAlert } from "./PhoneAlert";

const FloodMap = dynamic(() => import("./FloodMap"), {
  ssr: false,
  loading: () => <div className="flood-map flood-map-loading">Карта жүктелуде…</div>,
});

const order = { critical: 0, high: 1, medium: 2, low: 3 } as const;

export function formatPeak(h: number | null) {
  if (h === null) return "—";
  if (h < 48) return `~${h} сағ / ч`;
  return `~${Math.round(h / 24)} күн / дн.`;
}

export function HqTab({
  scenario,
  setScenario,
  risk,
  selected,
  setSelected,
  alerts,
  setAlerts,
  incidents,
}: {
  scenario: Scenario;
  setScenario: (s: Scenario) => void;
  risk: ReturnType<typeof computeRisk>;
  selected: string | null;
  setSelected: (id: string | null) => void;
  alerts: AlertsState;
  setAlerts: (a: AlertsState) => void;
  incidents: Incident[];
}) {
  const [busy, setBusy] = useState(false);
  const key = scenarioKey(scenario);
  const stale = alerts !== null && alerts.forKey !== key;

  async function generate() {
    setBusy(true);
    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario }),
      });
      const data = (await res.json()) as AlertsResponse;
      setAlerts({ ...data, forKey: key });
      if (data.alerts?.length) setSelected(data.alerts[0].villageId);
    } catch {
      setAlerts({ summary: [], alerts: [], error: "Нет связи с сервером. Попробуй снова.", forKey: key });
    } finally {
      setBusy(false);
    }
  }

  const sorted = useMemo(
    () => [...risk.villages].sort((a, b) => order[a.level] - order[b.level] || b.score - a.score || a.village.riverKm - b.village.riverKm),
    [risk],
  );
  const atRisk = risk.villages.filter((v) => v.level !== "low");
  const people = atRisk.reduce((s, v) => s + v.village.population, 0);
  const vulnerable = atRisk.reduce((s, v) => s + v.village.vulnerableHomes, 0);
  const objects = atRisk.flatMap((v) => v.village.objects.map((o) => ({ ...o, village: v.village.nameKk, level: v.level })));
  const sel = risk.villages.find((v) => v.village.id === selected);

  return (
    <section className="panel" aria-labelledby="hq-title">
      <div className="panel-head">
        <h2 id="hq-title">ТЖ штабы / Штаб ДЧС</h2>
        <span className="demo-badge">демо-деректер / демо-данные</span>
      </div>

      <WhatIf scenario={scenario} setScenario={setScenario} />

      <div className="card">
        <ScenarioControls scenario={scenario} setScenario={setScenario} />
        <div className="posts-wrap">
          <table className="posts-table">
            <caption>Гидропосты сверху вниз по течению</caption>
            <thead>
              <tr>
                <th scope="col">Пост</th>
                <th scope="col">Уровень / опасный, см</th>
                <th scope="col">Скорость, м/с</th>
                <th scope="col">Вода, °C</th>
              </tr>
            </thead>
            <tbody>
              {risk.posts.map((p) => (
                <tr key={p.id} className={p.overDanger ? "post-danger" : undefined}>
                  <th scope="row">
                    {p.name} <small>км {p.riverKm}</small>
                  </th>
                  <td>
                    {p.levelCm} / {p.dangerCm}
                    {p.dangerReal ? "" : "*"}
                    {p.levelCm - p.expectedCm !== 0 && (
                      <small className={p.levelCm > p.expectedCm ? "dev-up" : "dev-down"}>
                        {" "}
                        {p.levelCm > p.expectedCm ? "▲" : "▼"} {Math.abs(p.levelCm - p.expectedCm)}
                      </small>
                    )}
                  </td>
                  <td>{p.velocityMs}</td>
                  <td>{p.waterTempC}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <small className="muted">
            * условный порог; Казалинск 743 см — реальный опасный уровень. (IoT) — виртуальные датчики, которые предлагаем установить. ▲▼ — отклонение от
            расчёта по сбросу.
          </small>
        </div>
      </div>

      <div className={`card anomalies${risk.anomalies.length ? " anomalies-on" : ""}`} aria-live="polite">
        <h3>Детектор аномалий постов</h3>
        {risk.anomalies.length === 0 ? (
          <p className="muted">Аномалий нет: уровни на всех постах соответствуют сбросу.</p>
        ) : (
          <ul>
            {risk.anomalies.map((a) => (
              <li key={a.textRu}>{a.textRu}</li>
            ))}
          </ul>
        )}
        <p className="muted">Не просто порог: сравниваем соседние посты. Выше по течению вода растёт, ниже падает — значит, между постами затор.</p>
      </div>

      <div className="kpis">
        <div className="kpi">
          <strong>{atRisk.length}</strong>
          <span>елді мекен қауіпте / сёл под угрозой</span>
        </div>
        <div className="kpi">
          <strong>≈{people.toLocaleString("ru-RU")}</strong>
          <span>адам / жителей</span>
        </div>
        <div className="kpi">
          <strong>{vulnerable}</strong>
          <span>үй: қарттар, мүгедектер / домов с уязвимыми — приоритет бригад</span>
        </div>
        <div className="kpi">
          <strong>{objects.length}</strong>
          <span>маңызды нысан / критических объектов</span>
        </div>
        <button type="button" className="cta" onClick={generate} disabled={busy || atRisk.length === 0}>
          {busy ? "ИИ ескерту жазып жатыр…" : "Ескерту жасау / Сформировать оповещения"}
        </button>
      </div>

      {incidents.length > 0 && (
        <div className="card incidents" aria-live="polite">
          <h3>Кіріс сигналдар / Входящие сигналы</h3>
          <ul>
            {incidents.map((i) => (
              <li key={i.id} className={`incident incident-${i.severity}`}>
                <span className="incident-src">{sourceLabel[i.source]}</span>
                <strong>{i.title}</strong>
                <span>{i.detail}</span>
                <time>{new Date(i.at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</time>
              </li>
            ))}
          </ul>
        </div>
      )}

      {alerts && (
        <div className={`alerts${stale ? " alerts-stale" : ""}`} aria-live="polite">
          {stale && <p className="alerts-note">Сценарий өзгерді — қайта жасаңыз / Сценарий изменился — сформируйте заново</p>}
          {alerts.error ? (
            <p className="bubble bubble-error">{alerts.error}</p>
          ) : (
            <>
              <div className="card ai-summary">
                <h3>ИИ сводка для штаба</h3>
                <ol>
                  {alerts.summary.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
                {alerts.cached && <p className="ai-note">Gemini недоступен — тексты собраны по шаблону из тех же фактов. Рассылка не встаёт.</p>}
                <p className="ai-note">Риск посчитали правила по данным гидропостов. ИИ объясняет и пишет тексты — решение за ДЧС.</p>
              </div>
              {alerts.alerts.length > 0 && <PhoneAlert alerts={alerts.alerts} villageId={selected} onVillage={setSelected} />}
            </>
          )}
        </div>
      )}

      <div className="hq-body">
        <FloodMap villages={risk.villages} readings={risk.posts} selected={selected} onSelect={setSelected} incidents={incidents} />

        <div className="side">
          {sel && (
            <div className={`card village-card zone-${zoneOf(sel.level).id}`}>
              <h3>
                {sel.village.nameKk} <small>{sel.village.district}</small>
              </h3>
              <p className="zone">{zoneOf(sel.level).ru}</p>
              <p>
                Эвакопункт: {sel.village.evacRu}. Обход: не ехать через «{sel.village.roadRiskRu}».
              </p>
              <p>Уязвимые дома: {sel.village.vulnerableHomes}</p>
              {sel.village.damWeak && sel.level !== "low" && (
                <p className="dam-hold">
                  Дамба: при стоянии воды у гребня дольше ~48 ч тело дамбы размокает. Пик через {formatPeak(sel.hoursToPeak)} — укрепить до пика и
                  дежурить ~48 ч после него.
                </p>
              )}
              <ul className="objects">
                {sel.village.objects.map((o) => (
                  <li key={o.nameRu} className={`obj obj-${o.type}`}>
                    {objectLabel[o.type]}: {o.nameRu}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <ol className="village-list">
            {sorted.map((v) => (
              <li key={v.village.id}>
                <button
                  type="button"
                  className={`village village-${v.level}${v.village.id === selected ? " village-selected" : ""}`}
                  onClick={() => setSelected(v.village.id)}
                >
                  <span className="village-name">
                    {v.village.nameKk} <small>{v.village.district}</small>
                  </span>
                  <span className="village-level">{levelLabel[v.level].kk}</span>
                  <span className="village-peak">пик: {formatPeak(v.hoursToPeak)}</span>
                  {v.reasons.length > 0 && <span className="village-reasons">{v.reasons.join("; ")}</span>}
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

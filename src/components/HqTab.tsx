"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { AlertsResponse } from "@/app/api/alerts/route";
import { AIR_TEMP, DISCHARGE, KOKSARAI, jamSites, objectLabel } from "@/data/syr";
import { sourceLabel, type Incident } from "@/lib/incidents";
import { computeRisk, levelLabel, scenarioKey, zoneOf, type Scenario } from "@/lib/risk";
import type { AlertsState } from "./App";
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

export function ScenarioControls({ scenario, setScenario }: { scenario: Scenario; setScenario: (s: Scenario) => void }) {
  return (
    <div className="controls-grid">
      <label className="control">
        <span>
          Шардара сбросы / сброс Шардары: <strong>{scenario.dischargeM3s} м³/с</strong>
        </span>
        <input
          type="range"
          min={DISCHARGE.min}
          max={DISCHARGE.max}
          step={DISCHARGE.step}
          value={scenario.dischargeM3s}
          onChange={(e) => setScenario({ ...scenario, dischargeM3s: Number(e.target.value) })}
        />
        <small>обычно 800–1250, технический максимум {DISCHARGE.realMax} м³/с</small>
      </label>
      <label className="control">
        <span>
          Көксарай толуы / заполнение Коксарая: <strong>{scenario.koksaraiPct}%</strong>
        </span>
        <input
          type="range"
          min={KOKSARAI.min}
          max={KOKSARAI.max}
          step={1}
          value={scenario.koksaraiPct}
          onChange={(e) => setScenario({ ...scenario, koksaraiPct: Number(e.target.value) })}
        />
        <small>выше 85% контррегулятор не забирает излишек</small>
      </label>
      <label className="control">
        <span>
          Ауа температурасы / воздух: <strong>{scenario.airTempC > 0 ? "+" : ""}{scenario.airTempC} °C</strong>
        </span>
        <input
          type="range"
          min={AIR_TEMP.min}
          max={AIR_TEMP.max}
          step={1}
          value={scenario.airTempC}
          onChange={(e) => setScenario({ ...scenario, airTempC: Number(e.target.value) })}
        />
        <small>оттепель −2…+6 °C — вскрытие льда, ледоход</small>
      </label>
      <label className="control">
        <span>Мұз кептелісі / ледовый затор</span>
        <select value={scenario.jamSite} onChange={(e) => setScenario({ ...scenario, jamSite: e.target.value })}>
          {jamSites.map((j) => (
            <option key={j.id} value={j.id}>
              {j.label}
            </option>
          ))}
        </select>
        <small>задаёт оператор или ИИ-детектор по спутнику</small>
      </label>
    </div>
  );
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

      <div className="card">
        <ScenarioControls scenario={scenario} setScenario={setScenario} />
        <div className="posts">
          {risk.posts.map((p) => (
            <div key={p.id} className={`post${p.overDanger ? " post-danger" : ""}`}>
              <span>Гидропост {p.name}</span>
              <strong>
                {p.levelCm} / {p.dangerCm} см{p.dangerReal ? "" : "*"}
              </strong>
            </div>
          ))}
          <small className="muted">* условный порог; Казалинск 743 см — реальный опасный уровень</small>
        </div>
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

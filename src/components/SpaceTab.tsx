"use client";

import { useState } from "react";
import type { SatAnalysis } from "@/app/api/satellite/route";
import { satSites as allSites, snapshotUrl } from "@/data/satellite";
import { jamSites } from "@/data/syr";
import { newIncident, type Incident } from "@/lib/incidents";
import { ICE_FROM_KM, computeRisk, levelLabel, waveHoursTo, type Scenario } from "@/lib/risk";
import { ScenarioControls } from "./Controls";

// Показываем только участки, для которых уже подобраны чистые снимки.
const satSites = allSites.filter((s) => s.frames.length > 0);

export function SpaceTab({
  scenario,
  setScenario,
  risk,
  addIncident,
  goHq,
}: {
  scenario: Scenario;
  setScenario: (s: Scenario) => void;
  risk: ReturnType<typeof computeRisk>;
  addIncident: (i: Incident) => void;
  goHq: () => void;
}) {
  const [siteId, setSiteId] = useState(satSites[0].id);
  const site = satSites.find((s) => s.id === siteId)!;
  const [frameIdx, setFrameIdx] = useState(Math.max(0, site.frames.length - 1));
  const frame = site.frames[Math.min(frameIdx, site.frames.length - 1)];
  const [analysis, setAnalysis] = useState<{ key: string; busy: boolean; result?: SatAnalysis; raised?: boolean } | null>(null);
  const frameKey = frame ? `${site.id}|${frame.date}` : "";
  const current = analysis?.key === frameKey ? analysis : null;

  async function analyze() {
    if (!frame) return;
    setAnalysis({ key: frameKey, busy: true });
    try {
      const res = await fetch("/api/satellite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId: site.id, date: frame.date, layer: frame.layer }),
      });
      const result = (await res.json()) as SatAnalysis;
      // ИИ сам поднимает тревогу: признаки затора/разлива → затор в сценарий + сигнал в штаб.
      const danger = !result.error && result.usable && (result.jamSigns || result.floodSigns) && result.confidence >= 0.5;
      if (danger) {
        setScenario({ ...scenario, jamSite: site.jamSiteId });
        addIncident(
          newIncident({
            source: "satellite",
            villageId: site.jamSiteId,
            severity: "danger",
            title: `${site.nameKk}: ИИ обнаружил ${result.jamSigns ? "признаки ледового затора" : "выход воды из русла"} (${frame.date})`,
            detail: `${result.findingsRu} Уверенность ${Math.round(result.confidence * 100)}%. Затор автоматически добавлен в сценарий штаба.`,
          }),
        );
      }
      setAnalysis({ key: frameKey, busy: false, result, raised: danger });
    } catch {
      setAnalysis({ key: frameKey, busy: false, result: { error: "Нет связи с сервером." } as SatAnalysis });
    }
  }

  // Формула для самого опасного села — каждое слагаемое видно и меняется ползунками.
  const top = [...risk.villages].sort((a, b) => b.score - a.score)[0];
  const cascade = [
    { name: "Шардара (сброс)", km: 0 },
    { name: "Көксарай", km: 150 },
    { name: "Жаңақорған", km: 330 },
    { name: "Шиелі", km: 430 },
    { name: "Қызылорда", km: 570 },
    { name: "Жосалы", km: 835 },
    { name: "Қазалы", km: 1010 },
  ].map((c) => ({
    ...c,
    hours: waveHoursTo(c.km, scenario),
    ice: c.km >= ICE_FROM_KM && scenario.airTempC <= 2,
    q: c.km === 0 ? scenario.dischargeM3s : risk.inflow.total,
  }));

  return (
    <section className="panel" aria-labelledby="space-title">
      <div className="panel-head">
        <h2 id="space-title">Болжам: жоғарғы ағыс, климат, ғарыш / Прогноз за 3–14 дней</h2>
        <span className="demo-badge">спутник — реальные снимки NASA/ESA</span>
      </div>

      <div className="space">
        <div className="card sat">
          <div className="sat-head">
            <h3>Спутниковый ИИ-детектор: сравнение с летним руслом</h3>
            <select
              value={siteId}
              onChange={(e) => {
                setSiteId(e.target.value);
                setFrameIdx(Math.max(0, (satSites.find((s) => s.id === e.target.value)?.frames.length ?? 1) - 1));
              }}
              aria-label="Участок реки"
            >
              {satSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nameKk}
                </option>
              ))}
            </select>
          </div>

          {frame ? (
            <>
              <div className="sat-pair">
                <figure className="sat-frame sat-baseline">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={snapshotUrl(site, site.baseline.date, site.baseline.layer, 480, 300)} alt={`Эталон: ${site.nameKk} летом ${site.baseline.date}`} />
                  <figcaption>Эталон: лето {site.baseline.date}, обычное русло</figcaption>
                </figure>
                <figure className="sat-frame">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={snapshotUrl(site, frame.date, frame.layer)} alt={`Снимок Сырдарьи, ${site.nameKk}, ${frame.date}`} />
                  <figcaption>
                    {frame.date} · {frame.layer === "S30" ? "Sentinel-2" : "Landsat"} (HLS, 30 м) · NASA Worldview
                    {frame.note ? ` · ${frame.note}` : ""}
                  </figcaption>
                </figure>
              </div>
              <div className="sat-strip" role="group" aria-label="Даты снимков">
                {site.frames.map((f, i) => (
                  <button key={f.date} type="button" aria-pressed={i === frameIdx} onClick={() => setFrameIdx(i)}>
                    {f.date}
                  </button>
                ))}
              </div>
              <button type="button" className="cta" onClick={analyze} disabled={current?.busy}>
                {current?.busy ? "ИИ снимокты талдап жатыр…" : "ИИ талдау / Проанализировать снимок"}
              </button>
              {current?.result && (
                <div className={`sat-result${current.raised ? " sat-danger" : ""}`} aria-live="polite">
                  {current.result.error ? (
                    <p className="bubble bubble-error">{current.result.error}</p>
                  ) : !current.result.usable ? (
                    <p>Снимок непригоден (облака или снег). {current.result.findingsRu}</p>
                  ) : (
                    <>
                      <p>
                        Лёд в русле: <strong>{current.result.iceCoverPct}%</strong> · затор:{" "}
                        <strong>{current.result.jamSigns ? "есть признаки" : "нет"}</strong> · разлив:{" "}
                        <strong>{current.result.floodSigns ? "есть" : "нет"}</strong> · уверенность{" "}
                        {Math.round(current.result.confidence * 100)}%
                      </p>
                      <p>{current.result.findingsRu}</p>
                      <p className="muted">{current.result.findingsKk}</p>
                      {current.result.cached && <p className="muted">Gemini сейчас недоступен — показан сохранённый анализ этого кадра.</p>}
                      {current.raised && (
                        <p className="raised">
                          ИИ автоматически поднял тревогу: затор «{jamSites.find((j) => j.id === site.jamSiteId)?.label}» добавлен в сценарий,
                          штаб ДЧС уведомлён.{" "}
                          <button type="button" className="linklike" onClick={goHq}>
                            Открыть штаб →
                          </button>
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="muted">Снимки для участка подгружаются…</p>
          )}
        </div>

        <div className="forecast">
          <div className="card cascade">
            <h3>Каскад Шардара → Көксарай → низовья</h3>
            <p className="muted">
              Время добегания волны: открытое русло ~3 км/ч, под ледоставом (ниже км {ICE_FROM_KM}) ~2 км/ч. Подвиньте сброс — таймеры пересчитаются.
            </p>
            <ol className="cascade-list">
              {cascade.map((c) => (
                <li key={c.name} className={c.ice ? "cascade-ice" : undefined}>
                  <span className="cascade-name">
                    {c.name} <small>км {c.km}</small>
                  </span>
                  <span className="cascade-q">{c.q} м³/с</span>
                  <strong className="cascade-eta">{c.km === 0 ? "сейчас" : `через ${c.hours} ч (~${(c.hours / 24).toFixed(1)} сут)`}</strong>
                </li>
              ))}
            </ol>
          </div>

          <div className="card formula">
            <h3>Интегральный индекс риска R</h3>
            <ScenarioControls scenario={scenario} setScenario={setScenario} />
            <div className="inflow">
              <span>Шардара {risk.inflow.shardara}</span>
              <span>+ Көксарай {risk.inflow.koksarai}</span>
              <span>+ Арыс {risk.inflow.arys}</span>
              <span>+ климат {risk.inflow.climate}</span>
              <strong>= {risk.inflow.total} м³/с у сёл</strong>
            </div>
            <div className={`ice-index ice-${risk.ice.kind}`}>
              <div className="ice-bar" style={{ width: `${risk.ice.value}%` }} />
              <span>
                Риск ледового зажора: <strong>{risk.ice.value}/100</strong> — {risk.ice.textRu}
              </span>
            </div>
            <p className="formula-line">R = Q(расход − русло) + Ж(затор) + Л(лёд) + Д(дамба) + Ф(фото жителей)</p>
            {top && top.score > 0 ? (
              <p className="formula-top">
                Самое опасное село — <strong>{top.village.nameKk}</strong>: R = {top.parts.q} + {top.parts.jam} + {top.parts.ice} + {top.parts.dam} +{" "}
                {top.parts.photo} = <strong>{top.score}</strong> → {levelLabel[top.level].ru}
              </p>
            ) : (
              <p className="formula-top">Все сёла: R ≤ 1 — угрозы нет.</p>
            )}
            <p className="muted">
              Пороги: 0–1 низкий · 2 средний · 3 высокий · ≥4 критический. Правила прозрачны и проверяемы — ИИ не меняет уровень риска.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

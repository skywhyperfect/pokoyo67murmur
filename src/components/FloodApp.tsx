"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { DISCHARGE, jamSites } from "@/data/syr";
import { computeRisk, levelLabel, type Scenario } from "@/lib/risk";

const FloodMap = dynamic(() => import("./FloodMap"), {
  ssr: false,
  loading: () => <div className="flood-map flood-map-loading">Карта жүктелуде…</div>,
});

const order = { critical: 0, high: 1, medium: 2, low: 3 } as const;

function formatPeak(h: number | null) {
  if (h === null) return "—";
  if (h < 48) return `~${h} сағ / ч`;
  return `~${Math.round(h / 24)} күн / дн.`;
}

export function FloodApp() {
  const [scenario, setScenario] = useState<Scenario>({ dischargeM3s: DISCHARGE.normal, jamSite: "none" });
  const [selected, setSelected] = useState<string | null>(null);

  const risk = useMemo(() => computeRisk(scenario), [scenario]);
  const sorted = useMemo(
    () => [...risk.villages].sort((a, b) => order[a.level] - order[b.level] || b.score - a.score || a.village.riverKm - b.village.riverKm),
    [risk],
  );
  const atRisk = risk.villages.filter((v) => v.level !== "low");
  const people = atRisk.reduce((s, v) => s + v.village.population, 0);

  return (
    <section className="hq" aria-labelledby="hq-title">
      <div className="hq-head">
        <h2 id="hq-title">ТЖ штабы / Штаб ДЧС</h2>
        <span className="demo-badge">демо-деректер / демо-данные</span>
      </div>

      <div className="hq-controls">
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
          <span>Мұз кептелісі / ледовый затор</span>
          <select value={scenario.jamSite} onChange={(e) => setScenario({ ...scenario, jamSite: e.target.value })}>
            {jamSites.map((j) => (
              <option key={j.id} value={j.id}>
                {j.label}
              </option>
            ))}
          </select>
        </label>

        <div className="posts">
          {risk.posts.map((p) => (
            <div key={p.id} className={`post${p.overDanger ? " post-danger" : ""}`}>
              <span>{p.name}</span>
              <strong>
                {p.levelCm} / {p.dangerCm} см
              </strong>
            </div>
          ))}
        </div>
      </div>

      <p className="hq-summary">
        Қауіп аймағында / под угрозой: <strong>{atRisk.length}</strong> елді мекен, ≈{people.toLocaleString("ru-RU")} адам
      </p>

      <div className="hq-body">
        <FloodMap villages={risk.villages} readings={risk.posts} selected={selected} onSelect={setSelected} />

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
    </section>
  );
}

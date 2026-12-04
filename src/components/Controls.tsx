"use client";

import { useState } from "react";
import type { WhatIfResponse } from "@/app/api/whatif/route";
import { AIR_TEMP, DISCHARGE, KOKSARAI, SHYMKENT_TEMP, TEMP_DROP, jamSites } from "@/data/syr";
import type { Scenario } from "@/lib/risk";

function Range({
  label,
  value,
  unit,
  range,
  step = 1,
  hint,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  range: { min: number; max: number };
  step?: number;
  hint: string;
  onChange: (n: number) => void;
}) {
  return (
    <label className="control">
      <span>
        {label}: <strong>{value} {unit}</strong>
      </span>
      <input type="range" min={range.min} max={range.max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <small>{hint}</small>
    </label>
  );
}

export function ScenarioControls({ scenario: s, setScenario }: { scenario: Scenario; setScenario: (s: Scenario) => void }) {
  const set = (patch: Partial<Scenario>) => setScenario({ ...s, ...patch });
  return (
    <div className="controls">
      <fieldset className="controls-group">
        <legend>Жоғарғы ағыс / Верховья</legend>
        <Range
          label="Сброс Шардары"
          value={s.dischargeM3s}
          unit="м³/с"
          range={DISCHARGE}
          step={DISCHARGE.step}
          hint={`обычно 800–1250, тех. максимум ${DISCHARGE.realMax}`}
          onChange={(n) => set({ dischargeM3s: n })}
        />
        <Range
          label="Заполнение Коксарая"
          value={s.koksaraiPct}
          unit="%"
          range={KOKSARAI}
          hint="выше 85% контррегулятор не забирает излишек"
          onChange={(n) => set({ koksaraiPct: n })}
        />
        <Range
          label="Шымкент (бассейн Арыса)"
          value={s.shymkentTempC}
          unit="°C"
          range={SHYMKENT_TEMP}
          hint="теплее +5 °C — таяние, приток Арыса ниже Шардары"
          onChange={(n) => set({ shymkentTempC: n })}
        />
        <label className="control">
          <span>Климат</span>
          <div className="seg" role="group" aria-label="Климатический сценарий">
            <button type="button" aria-pressed={s.climate === "norm"} onClick={() => set({ climate: "norm" })}>
              Норма
            </button>
            <button type="button" aria-pressed={s.climate === "anomaly"} onClick={() => set({ climate: "anomaly" })}>
              Аномальный год
            </button>
          </div>
          <small>быстрое таяние ледников Тянь-Шаня + ливневый сток: +300 м³/с</small>
        </label>
      </fieldset>

      <fieldset className="controls-group">
        <legend>Төменгі ағыс / Низовья</legend>
        <Range
          label="Воздух"
          value={s.airTempC}
          unit="°C"
          range={AIR_TEMP}
          hint="−2…+6 °C — оттепель, ледоход"
          onChange={(n) => set({ airTempC: n })}
        />
        <Range
          label="Похолодание за 3 сут."
          value={s.tempDropC}
          unit="°C"
          range={TEMP_DROP}
          hint="резко после оттепели — шуга и зажоры"
          onChange={(n) => set({ tempDropC: n })}
        />
        <label className="control">
          <span>Ледовый затор</span>
          <select value={s.jamSite} onChange={(e) => set({ jamSite: e.target.value })}>
            {jamSites.map((j) => (
              <option key={j.id} value={j.id}>
                {j.label}
              </option>
            ))}
          </select>
          <small>задаёт оператор, ИИ по спутнику или детектор постов</small>
        </label>
        <label className="control control-check">
          <input type="checkbox" checked={s.soilSaturated} onChange={(e) => set({ soilSaturated: e.target.checked })} />
          <span>
            Почва поймы насыщена влагой
            <small>не впитывает — пропускная способность −10% (SMAP / Sentinel-1)</small>
          </span>
        </label>
      </fieldset>
    </div>
  );
}

const whatIfExamples = [
  "Температура в Шымкенте +12, Шардара увеличила сброс на 400, у Тасбогета затор",
  "Резко похолодало до −15 после оттепели, Коксарай заполнен на 95%",
  "Аномальный год, почва перенасыщена, сброс 2000",
];

/** Агент «Что будет, если…»: вводная словами → ИИ выставляет параметры → правила пересчитывают риск. */
export function WhatIf({ scenario, setScenario }: { scenario: Scenario; setScenario: (s: Scenario) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WhatIfResponse | null>(null);

  async function run(input: string) {
    if (!input.trim() || busy) return;
    setText(input);
    setBusy(true);
    try {
      const res = await fetch("/api/whatif", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: input, scenario }),
      });
      const data = (await res.json()) as WhatIfResponse;
      setResult(data);
      if (data.scenario) setScenario(data.scenario);
    } catch {
      setResult({ error: "Нет связи с сервером." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card whatif">
      <h3>«Не болады, егер…» / Что будет, если…</h3>
      <form
        className="whatif-form"
        onSubmit={(e) => {
          e.preventDefault();
          run(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Вводная словами: «Шардара +400, у Тасбогета затор…»"
          aria-label="Вводная для сценария"
        />
        <button type="submit" className="cta" disabled={busy || !text.trim()}>
          {busy ? "ИИ есептеп жатыр…" : "Пересчитать"}
        </button>
      </form>
      <div className="whatif-examples">
        {whatIfExamples.map((ex) => (
          <button key={ex} type="button" onClick={() => run(ex)} disabled={busy}>
            {ex}
          </button>
        ))}
      </div>
      {result?.error && <p className="bubble bubble-error">{result.error}</p>}
      {result?.changesRu && result.changesRu.length > 0 && (
        <ul className="whatif-changes" aria-live="polite">
          {result.changesRu.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      {result?.cached && <p className="muted">Gemini недоступен — вводную разобрали простыми правилами.</p>}
      <p className="muted">ИИ только переводит вводную в параметры. Зону затопления пересчитывают прозрачные правила.</p>
    </div>
  );
}

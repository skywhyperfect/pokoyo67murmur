"use client";

import { useState } from "react";
import type { WhatIfResponse } from "@/app/api/whatif/route";
import { AIR_TEMP, DISCHARGE, KOKSARAI, SHYMKENT_TEMP, TEMP_DROP, jamSites } from "@/data/syr";
import { useLang } from "@/lib/i18n";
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
      <span className="control-label">
        {label}
        <strong>
          {value} {unit}
        </strong>
      </span>
      <input type="range" min={range.min} max={range.max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <small>{hint}</small>
    </label>
  );
}

export function ScenarioControls({ scenario: s, setScenario }: { scenario: Scenario; setScenario: (s: Scenario) => void }) {
  const { lang, t } = useLang();
  const set = (patch: Partial<Scenario>) => setScenario({ ...s, ...patch });
  return (
    <div className="controls">
      <fieldset className="controls-group">
        <legend>{t("Жоғарғы ағыс", "Верховья")}</legend>
        <Range
          label={t("Шардара су тастауы", "Сброс Шардары")}
          value={s.dischargeM3s}
          unit="м³/с"
          range={DISCHARGE}
          step={DISCHARGE.step}
          hint={t(`әдетте 800–1250, техникалық шегі ${DISCHARGE.realMax}`, `обычно 800–1250, технический максимум ${DISCHARGE.realMax}`)}
          onChange={(n) => set({ dischargeM3s: n })}
        />
        <Range
          label={t("Көксарай толуы", "Заполнение Коксарая")}
          value={s.koksaraiPct}
          unit="%"
          range={KOKSARAI}
          hint={t("85%-дан жоғары артық суды қабылдай алмайды", "выше 85% не забирает излишек сброса")}
          onChange={(n) => set({ koksaraiPct: n })}
        />
        <Range
          label={t("Шымкент (Арыс алабы)", "Шымкент (бассейн Арыса)")}
          value={s.shymkentTempC}
          unit="°C"
          range={SHYMKENT_TEMP}
          hint={t("+5 °C-тан жылы — қар ериді, Арыс суы қосылады", "теплее +5 °C — таяние, приток Арыса ниже Шардары")}
          onChange={(n) => set({ shymkentTempC: n })}
        />
        <div className="control">
          <span className="control-label">{t("Климат", "Климат")}</span>
          <div className="seg" role="group" aria-label={t("Климат сценарийі", "Климатический сценарий")}>
            <button type="button" aria-pressed={s.climate === "norm"} onClick={() => set({ climate: "norm" })}>
              {t("Қалыпты", "Норма")}
            </button>
            <button type="button" aria-pressed={s.climate === "anomaly"} onClick={() => set({ climate: "anomaly" })}>
              {t("Аномал жыл", "Аномальный год")}
            </button>
          </div>
          <small>{t("Тянь-Шань мұздықтары тез ериді, жаңбыр суы: +300 м³/с", "быстрое таяние ледников Тянь-Шаня и ливни: +300 м³/с")}</small>
        </div>
      </fieldset>

      <fieldset className="controls-group">
        <legend>{t("Төменгі ағыс", "Низовья")}</legend>
        <Range
          label={t("Ауа температурасы", "Температура воздуха")}
          value={s.airTempC}
          unit="°C"
          range={AIR_TEMP}
          hint={t("−2…+6 °C — жылымық, мұз жүреді", "−2…+6 °C — оттепель, ледоход")}
          onChange={(n) => set({ airTempC: n })}
        />
        <Range
          label={t("3 тәулікте суыту", "Похолодание за 3 суток")}
          value={s.tempDropC}
          unit="°C"
          range={TEMP_DROP}
          hint={t("жылымықтан кейін күрт суыса — шуга, кептеліс", "резко после оттепели — шуга и зажоры")}
          onChange={(n) => set({ tempDropC: n })}
        />
        <label className="control">
          <span className="control-label">{t("Мұз кептелісі", "Ледовый затор")}</span>
          <select value={s.jamSite} onChange={(e) => set({ jamSite: e.target.value })}>
            {jamSites.map((j) => (
              <option key={j.id} value={j.id}>
                {lang === "kk" ? j.label : j.labelRu}
              </option>
            ))}
          </select>
          <small>{t("оператор, спутниктік ЖИ немесе бекет детекторы белгілейді", "задаёт оператор, ИИ по спутнику или детектор постов")}</small>
        </label>
        <label className="control control-check">
          <input type="checkbox" checked={s.soilSaturated} onChange={(e) => set({ soilSaturated: e.target.checked })} />
          <span>
            {t("Жайылма топырағы ылғалға қаныққан", "Почва поймы насыщена влагой")}
            <small>{t("суды сіңірмейді: өткізу қабілеті −10%", "не впитывает воду: пропускная способность −10%")}</small>
          </span>
        </label>
      </fieldset>
    </div>
  );
}

const whatIfExamples = {
  kk: [
    "Шымкентте +12, Шардара су тастауын 400-ге көбейтті, Тасбөгет маңында кептеліс",
    "Жылымықтан кейін −15-ке дейін күрт суытты, Көксарай 95%",
    "Аномал жыл, топырақ қаныққан, су тастауы 2000",
  ],
  ru: [
    "Температура в Шымкенте +12, Шардара увеличила сброс на 400, у Тасбогета затор",
    "Резко похолодало до −15 после оттепели, Коксарай заполнен на 95%",
    "Аномальный год, почва перенасыщена, сброс 2000",
  ],
};

/** Агент «Что будет, если…»: вводная словами → ИИ выставляет параметры → правила пересчитывают риск. */
export function WhatIf({ scenario, setScenario }: { scenario: Scenario; setScenario: (s: Scenario) => void }) {
  const { lang, t } = useLang();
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
      setResult({ error: t("Сервермен байланыс жоқ.", "Нет связи с сервером.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="whatif">
      <form
        className="whatif-form"
        onSubmit={(e) => {
          e.preventDefault();
          run(text);
        }}
      >
        <label className="whatif-label" htmlFor="whatif-input">
          {t("Егер…", "Что если…")}
        </label>
        <input
          id="whatif-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("Жағдайды сөзбен жазыңыз: «Шардара +400, Тасбөгетте кептеліс…»", "Опишите вводную словами: «Шардара +400, у Тасбогета затор…»")}
          aria-label={t("Сценарий кіріспесі", "Вводная для сценария")}
        />
        <button type="submit" className="cta" disabled={busy || !text.trim()}>
          {busy ? t("ЖИ есептеп жатыр…", "ИИ считает…") : t("Қайта есептеу", "Пересчитать")}
        </button>
      </form>
      <div className="whatif-examples">
        {whatIfExamples[lang].map((ex) => (
          <button key={ex} type="button" onClick={() => run(ex)} disabled={busy}>
            {ex}
          </button>
        ))}
      </div>
      {result?.error && <p className="bubble bubble-error">{result.error}</p>}
      {result?.changesRu && result.changesRu.length > 0 && (
        <ul className="whatif-changes" aria-live="polite" aria-label={t("ЖИ өзгертті", "ИИ изменил")}>
          {(lang === "kk" && result.changesKk?.length ? result.changesKk : result.changesRu).map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      {result?.cached && <p className="muted">{t("Gemini қолжетімсіз — мәтін қарапайым ережелермен талданды.", "Gemini недоступен — вводную разобрали простыми правилами.")}</p>}
      <p className="whatif-note">
        {t(
          "ЖИ тек сөзді параметрге аударады. Су басу аймағын ашық ережелер қайта есептейді.",
          "ИИ только переводит вводную в параметры. Зону затопления пересчитывают прозрачные правила.",
        )}
      </p>
    </div>
  );
}

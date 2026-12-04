"use client";

import { useState } from "react";
import type { SatAnalysis } from "@/app/api/satellite/route";
import { daysFromEvent, satSites as allSites, snapshotUrl } from "@/data/satellite";
import { jamSites } from "@/data/syr";
import { useLang } from "@/lib/i18n";
import { newIncident, type Incident } from "@/lib/incidents";
import {
  ICE_FROM_KM,
  computeRisk,
  levelLabel,
  waveHoursTo,
  type Scenario,
} from "@/lib/risk";
import { ScenarioControls } from "./Controls";

// Показываем только участки, для которых уже подобраны чистые снимки.
const satSites = allSites.filter((s) => s.frames.length > 0);

const cascadePoints = [
  { kk: "Шардара, су тастау", ru: "Шардара, сброс", km: 0 },
  { kk: "Көксарай", ru: "Коксарай", km: 150 },
  { kk: "Жаңақорған", ru: "Жанакорган", km: 330 },
  { kk: "Шиелі", ru: "Шиели", km: 430 },
  { kk: "Қызылорда", ru: "Кызылорда", km: 570 },
  { kk: "Жосалы", ru: "Жосалы", km: 835 },
  { kk: "Қазалы", ru: "Казалы", km: 1010 },
];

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
  const { lang, t } = useLang();
  const [siteId, setSiteId] = useState(satSites[0].id);
  const site = satSites.find((s) => s.id === siteId)!;
  const [frameIdx, setFrameIdx] = useState(0);
  const frame = site.frames[Math.min(frameIdx, site.frames.length - 1)];
  const [analysis, setAnalysis] = useState<{
    key: string;
    busy: boolean;
    result?: SatAnalysis;
    raised?: boolean;
  } | null>(null);
  const frameKey = frame ? `${site.id}|${frame.date}` : "";
  const current = analysis?.key === frameKey ? analysis : null;
  const jamLabel = (id: string) => {
    const j = jamSites.find((x) => x.id === id);
    return lang === "kk" ? j?.label : j?.labelRu;
  };

  async function analyze(live = false) {
    if (!frame) return;
    setAnalysis({ key: frameKey, busy: true });
    try {
      const res = await fetch("/api/satellite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: site.id,
          date: frame.date,
          layer: frame.layer,
          live,
        }),
      });
      const result = (await res.json()) as SatAnalysis;
      // ИИ сам поднимает тревогу: признаки затора/разлива → затор в сценарий + сигнал в штаб.
      const danger =
        !result.error &&
        result.usable &&
        (result.jamSigns || result.floodSigns) &&
        result.confidence >= 0.5;
      if (danger) {
        setScenario({ ...scenario, jamSite: site.jamSiteId });
        addIncident(
          newIncident({
            source: "satellite",
            villageId: site.jamSiteId,
            severity: "danger",
            title: t(
              `${site.nameKk}: ЖИ ${result.jamSigns ? "мұз кептелісінің белгілерін" : "судың арнадан шыққанын"} тапты (${frame.date})`,
              `${site.nameRu}: ИИ обнаружил ${result.jamSigns ? "признаки ледового затора" : "выход воды из русла"} (${frame.date})`,
            ),
            detail: t(
              `${result.findingsKk} Сенімділік ${Math.round(result.confidence * 100)}%. Кептеліс штаб сценарийіне өзі қосылды.`,
              `${result.findingsRu} Уверенность ${Math.round(result.confidence * 100)}%. Затор автоматически добавлен в сценарий штаба.`,
            ),
          }),
        );
      }
      setAnalysis({ key: frameKey, busy: false, result, raised: danger });
    } catch {
      setAnalysis({
        key: frameKey,
        busy: false,
        result: {
          error: t("Сервермен байланыс жоқ.", "Нет связи с сервером."),
        } as SatAnalysis,
      });
    }
  }

  // Формула для самого опасного села — каждое слагаемое видно и меняется ползунками.
  const top = [...risk.villages].sort((a, b) => b.score - a.score)[0];
  const cascade = cascadePoints.map((c) => ({
    ...c,
    hours: waveHoursTo(c.km, scenario),
    ice: c.km >= ICE_FROM_KM && scenario.airTempC <= 2,
    q: c.km === 0 ? scenario.dischargeM3s : risk.inflow.total,
  }));
  const r = current?.result;
  // «за 16 дней до прорыва» / «через 9 дней после» — честная привязка кадра к реальному событию.
  const relLabel = (date: string) => {
    const d = daysFromEvent(site, date);
    if (d === null) return "";
    if (d < 0) return t(`бұзылудан ${-d} күн бұрын`, `за ${-d} дн. до прорыва`);
    if (d > 0) return t(`бұзылудан ${d} күн кейін`, `через ${d} дн. после прорыва`);
    return t("бұзылу күні", "день прорыва");
  };

  return (
    <section className="panel" aria-labelledby="space-title">
      <div className="panel-head">
        <h2 id="space-title">
          {t("Болжам: толқын ауылға жеткенге дейін күндер бұрын", "Прогноз: за дни до прихода волны к сёлам")}
        </h2>
        <span className="demo-badge">
          {t(
            "спутник суреттері нақты: NASA, ESA",
            "спутниковые снимки реальные: NASA, ESA",
          )}
        </span>
      </div>

      <div className="space">
        <div className="forecast">
          <div className="card sat">
            <div className="sat-head">
              <h3>{t("Спутниктік ЖИ-детектор", "Спутниковый ИИ-детектор")}</h3>
              <select
                value={siteId}
                onChange={(e) => {
                  setSiteId(e.target.value);
                  setFrameIdx(0);
                }}
                aria-label={t("Өзен учаскесі", "Участок реки")}
              >
                {satSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {lang === "kk" ? s.nameKk : s.nameRu}
                  </option>
                ))}
              </select>
            </div>
            <p className="muted">
              {t(
                "ЖИ суретті жазғы арнамен салыстырады: су не мұз арнадан асып кетсе — дабыл.",
                "ИИ сравнивает снимок с летним руслом: если вода или лёд вышли за его пределы — тревога.",
              )}
            </p>

            {frame && (
              <>
                <div className="sat-pair">
                  <figure className="sat-frame sat-baseline">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={snapshotUrl(
                        site,
                        site.baseline.date,
                        site.baseline.layer,
                        480,
                        300,
                      )}
                      alt={t(
                        `${site.nameKk}, жаз ${site.baseline.date}`,
                        `${site.nameKk} летом, ${site.baseline.date}`,
                      )}
                    />
                    <figcaption>
                      {t(
                        `Эталон: жаз, ${site.baseline.date}`,
                        `Эталон: лето, ${site.baseline.date}`,
                      )}
                    </figcaption>
                  </figure>
                  <figure className="sat-frame">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={snapshotUrl(site, frame.date, frame.layer)}
                      alt={t(
                        `Сырдария, ${site.nameKk}, ${frame.date}`,
                        `Сырдарья, ${site.nameKk}, ${frame.date}`,
                      )}
                    />
                    <figcaption>
                      {frame.date}, {frame.layer === "S30" ? "Sentinel-2" : "Landsat"}, 30 м
                      {relLabel(frame.date) && <strong className="sat-rel"> · {relLabel(frame.date)}</strong>}
                    </figcaption>
                  </figure>
                </div>
                <div
                  className="sat-strip"
                  role="group"
                  aria-label={t("Сурет күндері", "Даты снимков")}
                >
                  {site.frames.map((f, i) => (
                    <button
                      key={f.date}
                      type="button"
                      aria-pressed={i === frameIdx}
                      onClick={() => setFrameIdx(i)}
                    >
                      {f.date}
                      {relLabel(f.date) && <small>{relLabel(f.date)}</small>}
                    </button>
                  ))}
                </div>
                {site.event && (
                  <p className="sat-event">
                    {t(site.event.kk, site.event.ru)}{" "}
                    <a href={site.event.sourceUrl} target="_blank" rel="noreferrer">
                      {t("Дереккөз", "Источник")}: {site.event.sourceName}
                    </a>
                  </p>
                )}
                <div className="sat-actions">
                  <button
                    type="button"
                    className="cta"
                    onClick={() => analyze(false)}
                    disabled={current?.busy}
                  >
                    {current?.busy
                      ? t("ЖИ суретті талдап жатыр…", "ИИ анализирует снимок…")
                      : t("Суретті ЖИ-мен талдау", "Проанализировать снимок")}
                  </button>
                  {r?.mode === "saved" && !current?.busy && (
                    <button type="button" className="ghost" onClick={() => analyze(true)}>
                      {t("Қазір қайта тексеру", "Перепроверить вживую")}
                    </button>
                  )}
                </div>
                {r && (
                  <div
                    className={`sat-result${current?.raised ? " sat-danger" : ""}`}
                    aria-live="polite"
                  >
                    {r.error ? (
                      <p className="bubble bubble-error">{r.error}</p>
                    ) : !r.usable ? (
                      <p>
                        {t(
                          "Сурет жарамсыз (бұлт не тұман).",
                          "Снимок непригоден (облака или дымка).",
                        )}{" "}
                        {t(r.findingsKk, r.findingsRu)}
                      </p>
                    ) : (
                      <>
                        <dl className="sat-metrics">
                          <div>
                            <dt>{t("Арнадағы мұз", "Лёд в русле")}</dt>
                            <dd>{r.iceCoverPct}%</dd>
                          </div>
                          <div>
                            <dt>{t("Кептеліс", "Затор")}</dt>
                            <dd>
                              {r.jamSigns
                                ? t("белгілері бар", "есть признаки")
                                : t("жоқ", "нет")}
                            </dd>
                          </div>
                          <div>
                            <dt>{t("Арнадан шығу", "Разлив")}</dt>
                            <dd>
                              {r.floodSigns
                                ? t("бар", "есть")
                                : t("жоқ", "нет")}
                            </dd>
                          </div>
                          <div>
                            <dt>{t("ЖИ келісімі", "Согласие ИИ")}</dt>
                            <dd>
                              {r.votes ?? "1/1"}, {Math.round(r.confidence * 100)}%
                            </dd>
                          </div>
                        </dl>
                        <p>{t(r.findingsKk, r.findingsRu)}</p>
                        {!current?.raised && (daysFromEvent(site, frame.date) ?? 0) > 0 && (
                          <p className="muted">
                            {t(
                              "Бұзылудан кейін су егістікте қатып, қар астында қалды: оптикалық суретте оны қардан ажырату қиын. Келесі қадам — бұлт пен қар арқылы көретін Sentinel-1 радары.",
                              "После прорыва вода замёрзла на полях и ушла под снег: на оптическом снимке её трудно отличить от снега. Следующий шаг — радар Sentinel-1, который видит сквозь облака и снег.",
                            )}
                          </p>
                        )}
                        {r.mode === "saved" && (
                          <p className="muted">
                            {t(
                              "Алдын ала тексерілген ЖИ талдауы (3 жүгіріс, көпшілік дауыс). Gemini-ді қазір шақыру үшін — «Қазір қайта тексеру».",
                              "Заранее проверенный прогон ИИ (3 прогона, большинство голосов). Чтобы вызвать Gemini прямо сейчас — «Перепроверить вживую».",
                            )}
                          </p>
                        )}
                        {r.cached && (
                          <p className="muted">
                            {t(
                              "Gemini қолжетімсіз — осы суреттің сақталған талдауы.",
                              "Gemini недоступен — показан сохранённый анализ этого кадра.",
                            )}
                          </p>
                        )}
                        {current?.raised && (
                          <p className="raised">
                            {t(
                              `ЖИ дабыл көтерді: «${jamLabel(site.jamSiteId)}» кептелісі сценарийге қосылды, ТЖ штабына хабар кетті.`,
                              `ИИ поднял тревогу: затор «${jamLabel(site.jamSiteId)}» добавлен в сценарий, штаб ДЧС уведомлён.`,
                            )}{" "}
                            <button
                              type="button"
                              className="linklike"
                              onClick={goHq}
                            >
                              {t("Штабты ашу", "Открыть штаб")}
                            </button>
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
          <div className="card cascade">
            <h3>{t("Толқын қашан жетеді", "Когда дойдёт волна")}</h3>
            <p className="muted">
              {t(
                `Ашық арнада ~3 км/сағ, мұз астында (${ICE_FROM_KM} км-ден төмен) ~2 км/сағ. Су тастауын өзгертсеңіз, уақыт қайта есептеледі.`,
                `Открытое русло ~3 км/ч, под ледоставом (ниже км ${ICE_FROM_KM}) ~2 км/ч. Измените сброс — время пересчитается.`,
              )}
            </p>
            <ol className="cascade-list">
              {cascade.map((c) => (
                <li key={c.km} className={c.ice ? "cascade-ice" : undefined}>
                  <span className="cascade-name">
                    {t(c.kk, c.ru)} <small>{c.km} км</small>
                  </span>
                  <span className="cascade-q">{c.q} м³/с</span>
                  <strong className="cascade-eta">
                    {c.km === 0
                      ? t("қазір", "сейчас")
                      : t(
                          `${c.hours} сағ (~${(c.hours / 24).toFixed(1)} тәул.)`,
                          `${c.hours} ч (~${(c.hours / 24).toFixed(1)} сут)`,
                        )}
                  </strong>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="forecast">
          <div className="card formula">
            <h3>
              {t("Интегралды қауіп индексі R", "Интегральный индекс риска R")}
            </h3>
            <div className="inflow">
              <span>
                {t("Шардара", "Шардара")} {risk.inflow.shardara}
              </span>
              <span>
                + {t("Көксарай", "Коксарай")} {risk.inflow.koksarai}
              </span>
              <span>
                + {t("Арыс", "Арыс")} {risk.inflow.arys}
              </span>
              <span>
                + {t("климат", "климат")} {risk.inflow.climate}
              </span>
              <strong>
                = {risk.inflow.total} м³/с {t("ауылдар тұсында", "у сёл")}
              </strong>
            </div>
            <div className={`ice-index ice-${risk.ice.kind}`}>
              <div
                className="ice-bar"
                style={{ width: `${risk.ice.value}%` }}
              />
              <span>
                {t("Мұз кептелісі қаупі", "Риск ледового зажора")}:{" "}
                <strong>{risk.ice.value}/100</strong>.{" "}
                {t(risk.ice.textKk, risk.ice.textRu)}
              </span>
            </div>
            <p className="formula-line">
              {t(
                "R = Q (су шығыны − арна) + Ж (кептеліс) + М (мұз) + Б (бөгет) + С (тұрғын суреті) + Т (жалған тыныштық)",
                "R = Q (расход − русло) + Ж (затор) + Л (лёд) + Д (дамба) + Ф (фото жителей) + З (ложное затишье)",
              )}
            </p>
            {top && top.score > 0 ? (
              <p className="formula-top">
                {t("Ең қауіпті ауыл", "Самое опасное село")}:{" "}
                <strong>
                  {lang === "kk" ? top.village.nameKk : top.village.nameRu}
                </strong>
                , R = {top.parts.q} + {top.parts.jam} + {top.parts.ice} +{" "}
                {top.parts.dam} + {top.parts.photo}{top.parts.calm ? ` + ${top.parts.calm}` : ""} ={" "}
                <strong>{top.score}</strong>,{" "}
                {levelLabel[top.level][lang].toLowerCase()}
              </p>
            ) : (
              <p className="formula-top">
                {t(
                  "Барлық ауылда R ≤ 1 — қауіп жоқ.",
                  "У всех сёл R ≤ 1 — угрозы нет.",
                )}
              </p>
            )}
            <p className="muted">
              {t(
                "Шектер: 0–1 төмен, 2 орташа, 3 жоғары, 4+ өте жоғары. Ережелер ашық, ЖИ қауіп деңгейін өзгертпейді.",
                "Пороги: 0–1 низкий, 2 средний, 3 высокий, 4+ критический. Правила открыты, ИИ уровень риска не меняет.",
              )}
            </p>
            <ScenarioControls scenario={scenario} setScenario={setScenario} />
          </div>
        </div>
      </div>
    </section>
  );
}

"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AlertsResponse } from "@/app/api/alerts/route";
import { objectLabel, objectLabelKk } from "@/data/syr";
import { useLang } from "@/lib/i18n";
import { groupIncidents, sourceLabel, type Incident } from "@/lib/incidents";
import { computeRisk, hoursToDanger, levelLabel, scenarioKey, zoneOf, type Scenario } from "@/lib/risk";
import { replay2018 } from "@/lib/replay";
import type { AlertsState } from "./App";
import { ScenarioControls, WhatIf } from "./Controls";
import { LevelChart } from "./LevelChart";
import { PhoneAlert } from "./PhoneAlert";
import { QrJoin } from "./QrJoin";
import { TelegramSend } from "./TelegramSend";
import { Dispatcher } from "./Dispatcher";
import { BufferCard, type BufferState } from "./BufferCard";

const FloodMap = dynamic(() => import("./FloodMap"), {
  ssr: false,
  loading: () => <div className="flood-map flood-map-loading" />,
});

const order = { critical: 0, high: 1, medium: 2, low: 3 } as const;
/** Горизонт графиков уровня: волна от Шардары до Казалинска подо льдом идёт ~16 суток, плюс подъём. */
const HORIZON_H = 21 * 24;

export function formatPeak(h: number | null, t: (kk: string, ru: string) => string) {
  if (h === null) return "—";
  if (h < 48) return t(`~${h} сағаттан кейін`, `через ~${h} ч`);
  const d = Math.round(h / 24);
  return t(`~${d} күннен кейін`, `через ~${d} дн.`);
}

const hhmm = (at: number) => new Date(at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

export type HqView = "map" | "alerts" | "dispatcher" | "buffer" | "posts";

export function HqTab({
  scenario,
  setScenario,
  risk,
  selected,
  setSelected,
  alerts,
  setAlerts,
  incidents,
  shared = false,
  view,
  setView,
}: {
  scenario: Scenario;
  setScenario: (s: Scenario) => void;
  risk: ReturnType<typeof computeRisk>;
  selected: string | null;
  setSelected: (id: string | null) => void;
  alerts: AlertsState;
  setAlerts: (a: AlertsState) => void;
  incidents: Incident[];
  shared?: boolean;
  view: HqView;
  setView: (v: HqView) => void;
}) {
  const { lang, t } = useLang();
  const [busy, setBusy] = useState(false);
  const [buffer, setBuffer] = useState<BufferState>(null);
  // Проигрывание сценария по шагам: step = индекс текущего шага, null — не играет.
  const [step, setStep] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  function play(i = 0) {
    if (timer.current) clearTimeout(timer.current);
    setStep(i);
    setAlerts(null);
    setScenario(replay2018[i].scenario);
    if (i === 4) setSelected("kalzhan");
    if (i < replay2018.length - 1) timer.current = setTimeout(() => play(i + 1), 2600);
  }
  function stop() {
    if (timer.current) clearTimeout(timer.current);
    setStep(null);
  }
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
      setView("alerts");
    } catch {
      setAlerts({ summary: [], alerts: [], error: t("Сервермен байланыс жоқ. Қайталап көріңіз.", "Нет связи с сервером. Попробуйте снова."), forKey: key });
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
  const objectCount = atRisk.reduce((s, v) => s + v.village.objects.length, 0);
  const sel = risk.villages.find((v) => v.village.id === selected);
  const name = (v: { nameKk: string; nameRu: string }) => (lang === "kk" ? v.nameKk : v.nameRu);

  return (
    <section className="hq" aria-labelledby="hq-title">
      <h2 id="hq-title" className="sr-only">{t("ТЖ штабы", "Штаб ДЧС")}</h2>

      <nav className="hq-tabs" role="tablist" aria-label={t("Штаб бөлімдері", "Разделы штаба")}>
        {(
          [
            ["map", t("Жағдай", "Обстановка"), atRisk.length || null],
            ["alerts", t("Ескертулер", "Оповещения"), alerts?.alerts.length || null],
            ["dispatcher", t("ЖИ-диспетчер", "ИИ-диспетчер"), null],
            ["buffer", t("Күріш алқаптары", "Буфер чеков"), buffer && buffer.forKey === key ? buffer.selected.length || null : null],
            ["posts", t("Гидробекеттер", "Гидропосты"), risk.anomalies.length || null],
          ] as const
        ).map(([id, label, badge]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className="hq-tab" onClick={() => setView(id)}>
            {label}
            {badge !== null && <span className="hq-tab-badge">{badge}</span>}
          </button>
        ))}
      </nav>

      {view === "map" && (
      <div className="hq-main">
        <div className="hq-stage">
          <WhatIf scenario={scenario} setScenario={setScenario} />
          <div className="map-wrap">
            <FloodMap
              villages={risk.villages}
              readings={risk.posts}
              selected={selected}
              onSelect={setSelected}
              incidents={incidents}
              bufferIds={buffer && buffer.forKey === key ? buffer.selected.map((p) => p.id) : null}
            />
            <dl className="map-kpis">
              <div className={atRisk.length ? "kpi-hot" : undefined}>
                <dt>{t("ауыл қауіпте", "сёл под угрозой")}</dt>
                <dd>{atRisk.length}</dd>
              </div>
              <div>
                <dt>{t("тұрғын", "жителей")}</dt>
                <dd>{people.toLocaleString("ru-RU")}</dd>
              </div>
              <div>
                <dt>{t("қарт/мүгедек бар үй", "домов с уязвимыми")}</dt>
                <dd>{vulnerable}</dd>
              </div>
              <div>
                <dt>{t("маңызды нысан", "критич. объектов")}</dt>
                <dd>{objectCount}</dd>
              </div>
            </dl>
            <ul className="map-legend" aria-label={t("Белгілер", "Легенда")}>
              <li><i className="lg-low" />{t("төмен", "низкий")}</li>
              <li><i className="lg-med" />{t("орташа", "средний")}</li>
              <li><i className="lg-high" />{t("жоғары", "высокий")}</li>
              <li><i className="lg-crit" />{t("өте жоғары", "критический")}</li>
              <li><i className="lg-calm" />{t("жалған тыныштық", "ложное затишье")}</li>
              <li><i className="lg-post" />{t("гидробекет", "гидропост")}</li>
            </ul>
            <span className="demo-badge map-demo">{t("демо-деректер", "демо-данные")}</span>
            {step !== null && (
              <div className="replay-caption" role="status">
                <div className="replay-steps" aria-hidden="true">
                  {replay2018.map((_, i) => (
                    <i key={i} className={i <= step ? "on" : undefined} />
                  ))}
                </div>
                <p>
                  <strong>
                    {t("Қадам", "Шаг")} {step + 1}/{replay2018.length}.
                  </strong>{" "}
                  {t(replay2018[step].kk, replay2018[step].ru)}
                </p>
                <button type="button" className="vc-close" onClick={stop} aria-label={t("Жабу", "Закрыть")}>
                  ×
                </button>
              </div>
            )}
          </div>
        </div>

        <aside className="hq-side" aria-label={t("Жедел панель", "Оперативная панель")}>
          <div className="side-block side-cta">
            <button type="button" className="replay-btn" onClick={() => play(0)} disabled={step !== null && step < replay2018.length - 1}>
              <span aria-hidden="true">▶</span>
              <span>
                {step !== null && step < replay2018.length - 1 ? t("Сценарий жүріп жатыр…", "Сценарий идёт…") : t("Сценарий: 2018 қаңтар", "Сценарий: январь 2018")}
              </span>
            </button>
            <button type="button" className="cta cta-big" onClick={generate} disabled={busy || atRisk.length === 0}>
              {busy ? t("ЖИ ескерту жазып жатыр…", "ИИ пишет оповещения…") : t("Ескерту жасау", "Сформировать оповещения")}
            </button>
          </div>

          {sel && (
            <div className={`side-block village-card zone-${zoneOf(sel.level, sel.hoursToPeak, sel.falseCalm).id}`}>
              <div className="vc-head">
                <h3>
                  {name(sel.village)} <small>{sel.village.district}</small>
                </h3>
                <button type="button" className="vc-close" onClick={() => setSelected(null)} aria-label={t("Жабу", "Закрыть")}>
                  ×
                </button>
              </div>
              <p className="zone">{zoneOf(sel.level, sel.hoursToPeak, sel.falseCalm)[lang]} · {t("Су шыңы", "Пик")} {formatPeak(sel.hoursToPeak, t)}</p>
              <dl className="facts">
                <dt>{t("Эвакопункт", "Эвакопункт")}</dt>
                <dd>{t(sel.village.evacKk, sel.village.evacRu)}</dd>
                <dt>{t("Жүрмеу керек жол", "Не ехать через")}</dt>
                <dd>{t(sel.village.roadRiskKk, sel.village.roadRiskRu)}</dd>
                <dt>{t("Қарт, мүгедек бар үйлер", "Дома с уязвимыми")}</dt>
                <dd>{sel.village.vulnerableHomes}</dd>
              </dl>
              {sel.village.damWeak && sel.level !== "low" && (
                <p className="dam-hold">
                  {t(
                    `Бөгет: су жотада ~48 сағаттан ұзақ тұрса, бөгет денесі жібиді. Су шыңы ${formatPeak(sel.hoursToPeak, t)} — оған дейін нығайтып, кейін ~48 сағат кезекші болу керек.`,
                    `Дамба: если вода стоит у гребня дольше ~48 ч, тело дамбы размокает. Пик ${formatPeak(sel.hoursToPeak, t)} — укрепить до пика и дежурить ~48 ч после.`,
                  )}
                </p>
              )}
              <ul className="objects">
                {sel.village.objects.map((o) => (
                  <li key={o.nameRu} className={`obj obj-${o.type}`}>
                    {(lang === "kk" ? objectLabelKk : objectLabel)[o.type]}: {o.nameRu}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="side-block incidents" aria-live="polite">
            <h3>
              {t("Кіріс сигналдар", "Входящие сигналы")}
              {shared && <span className="live-tag">{t("нақты уақыт", "в реальном времени")}</span>}
            </h3>
            {incidents.length === 0 ? (
              <p className="muted">{t("Әзірге сигнал жоқ.", "Пока сигналов нет.")}</p>
            ) : (
              <ul>
                {groupIncidents(incidents).map((i) => (
                  <li key={`${i.id}-${i.count}`} className={`incident incident-${i.severity}${i.count > 1 ? " incident-group" : ""}`}>
                    <span className="incident-src">
                      {sourceLabel[i.source][lang]}
                      {i.count > 1 && <b className="incident-count">×{i.count}</b>}
                    </span>
                    <strong>{i.title}</strong>
                    <span>{i.count > 1 ? t(`${i.count} растау — бір карточкаға біріктірілді`, `Несколько подтверждений: ${i.count} в одной карточке`) : i.detail}</span>
                    <time>
                      {i.count > 1 && hhmm(i.firstAt) !== hhmm(i.at) && `${hhmm(i.firstAt)}–`}
                      {hhmm(i.at)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="side-block side-qr">
            <QrJoin villageId={selected ?? "zhosaly"} compact />
          </div>

          <div className="side-block">
            <h3>{t("Ауылдар қауіп бойынша", "Сёла по уровню риска")}</h3>
            <ol className="village-list">
              {sorted.map((v) => (
                <li key={v.village.id}>
                  <button
                    type="button"
                    className={`village village-${v.level}${v.village.id === selected ? " village-selected" : ""}`}
                    onClick={() => setSelected(v.village.id)}
                    aria-pressed={v.village.id === selected}
                    title={(lang === "kk" ? v.reasonsKk : v.reasons).join("; ")}
                  >
                    <span className="village-name">{name(v.village)}</span>
                    <span className="village-meter" aria-hidden="true">
                      <span style={{ width: `${Math.max(4, Math.min(100, (v.score / 5) * 100))}%` }} />
                    </span>
                    <span className="village-level">{levelLabel[v.level][lang]}</span>
                    {v.hoursToPeak !== null && v.level !== "low" && (
                      <span className="village-peak">
                        {t("Су шыңы", "Пик")} {formatPeak(v.hoursToPeak, t)}
                        {v.reasons.length > 0 && <> · {(lang === "kk" ? v.reasonsKk : v.reasons)[0]}</>}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>
      )}

      {view === "alerts" && !alerts && (
        <div className="card hq-empty">
          <h3>{t("Ескертулер әлі жасалмады", "Оповещения ещё не сформированы")}</h3>
          <button type="button" className="cta cta-big" onClick={generate} disabled={busy || atRisk.length === 0}>
            {busy ? t("ЖИ ескерту жазып жатыр…", "ИИ пишет оповещения…") : t("Ескерту жасау", "Сформировать оповещения")}
          </button>
          {atRisk.length === 0 && <p className="muted">{t("Барлық ауыл жасыл аймақта.", "Все сёла в зелёной зоне.")}</p>}
        </div>
      )}

      {view === "alerts" && alerts && (
        <div className={`alerts${stale ? " alerts-stale" : ""}`} aria-live="polite">
          {stale && <p className="alerts-note">{t("Сценарий өзгерді — ескертуді қайта жасаңыз.", "Сценарий изменился — сформируйте оповещения заново.")}</p>}
          {alerts.error ? (
            <p className="bubble bubble-error">{alerts.error}</p>
          ) : (
            <>
              <div className="card ai-summary">
                <h3>{t("Штабқа ЖИ қорытындысы", "ИИ-сводка для штаба")}</h3>
                <ol>
                  {alerts.summary.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
                {alerts.cached && (
                  <p className="ai-note">
                    {t("Gemini қолжетімсіз — мәтін сол деректерден үлгімен жиналды.", "Gemini недоступен — тексты собраны по шаблону из тех же фактов.")}
                  </p>
                )}
                {alerts.alerts.length > 0 && <TelegramSend scenario={scenario} alerts={alerts.alerts} disabled={stale} />}
              </div>
              {alerts.alerts.length > 0 && <PhoneAlert alerts={alerts.alerts} villageId={selected} onVillage={setSelected} />}
            </>
          )}
        </div>
      )}

      {view === "dispatcher" && <Dispatcher scenario={scenario} />}

      {view === "buffer" && (
        <>
          <BufferCard scenario={scenario} buffer={buffer} setBuffer={setBuffer} />
          {buffer && buffer.forKey === key && buffer.selected.length > 0 && (
            <button type="button" className="cta hq-to-map" onClick={() => setView("map")}>
              {t("Картадан көрсету", "Показать на карте")}
            </button>
          )}
        </>
      )}

      {view === "posts" && (
      <div className="hq-detail">
        <div className="card">
          <h3>{t("Сценарий параметрлері", "Параметры сценария")}</h3>
          <ScenarioControls scenario={scenario} setScenario={setScenario} />
        </div>

        <div className="hq-detail-side">
          <div className={`card anomalies${risk.anomalies.length ? " anomalies-on" : ""}`} aria-live="polite">
            <h3>{t("Бекеттер аномалиясы", "Аномалии на постах")}</h3>
            {risk.anomalies.length === 0 ? (
              <p className="muted">{t("Аномалия жоқ: барлық бекетте деңгей су тастауына сай.", "Аномалий нет: уровни на всех постах соответствуют сбросу.")}</p>
            ) : (
              <ul>
                {risk.anomalies.map((a) => (
                  <li key={a.textRu}>{t(a.textKk, a.textRu)}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="card posts-wrap">
            <table className="posts-table">
              <caption>{t("Гидробекеттер, ағыс бойымен", "Гидропосты сверху вниз по течению")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("Бекет", "Пост")}</th>
                  <th scope="col">{t("Деңгей / қауіпті, см", "Уровень / опасный, см")}</th>
                  <th scope="col">{t("21 тәулікке болжам", "Прогноз на 21 сут")}</th>
                  <th scope="col">{t("Жылдамдық, м/с", "Скорость, м/с")}</th>
                  <th scope="col">{t("Су, °C", "Вода, °C")}</th>
                </tr>
              </thead>
              <tbody>
                {risk.posts.map((p) => (
                  <tr key={p.id} className={p.overDanger ? "post-danger" : undefined}>
                    <th scope="row">
                      {p.name} <small>{t("км", "км")} {p.riverKm}</small>
                    </th>
                    <td>
                      {p.levelCm} / {p.dangerCm}
                      {p.dangerReal ? "" : "*"}
                      {p.levelCm !== p.expectedCm && (
                        <small className={p.levelCm > p.expectedCm ? "dev-up" : "dev-down"}>
                          {" "}
                          {p.levelCm > p.expectedCm ? "▲" : "▼"} {Math.abs(p.levelCm - p.expectedCm)}
                        </small>
                      )}
                    </td>
                    <td className="lc-cell">
                      <LevelChart p={p} horizonH={HORIZON_H} label={t(`${p.name}: деңгей болжамы`, `${p.name}: прогноз уровня`)} />
                      {(() => {
                        const h = hoursToDanger(p, HORIZON_H);
                        return (
                          <small className={h === null ? "lc-ok" : "lc-warn"}>
                            {h === null ? t("қауіпті деңгейге жетпейді", "до опасного не дойдёт") : h === 0 ? t("қазір қауіпті деңгейде", "уже на опасном уровне") : t(`қауіпті деңгей ${formatPeak(h, t)}`, `опасный уровень ${formatPeak(h, t)}`)}
                          </small>
                        );
                      })()}
                    </td>
                    <td>{p.velocityMs}</td>
                    <td>{p.waterTempC}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}
    </section>
  );
}

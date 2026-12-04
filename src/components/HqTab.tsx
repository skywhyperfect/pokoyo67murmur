"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { AlertsResponse } from "@/app/api/alerts/route";
import { objectLabel, objectLabelKk } from "@/data/syr";
import { useLang } from "@/lib/i18n";
import { sourceLabel, type Incident } from "@/lib/incidents";
import { computeRisk, levelLabel, scenarioKey, zoneOf, type Scenario } from "@/lib/risk";
import type { AlertsState } from "./App";
import { ScenarioControls, WhatIf } from "./Controls";
import { PhoneAlert } from "./PhoneAlert";

const FloodMap = dynamic(() => import("./FloodMap"), {
  ssr: false,
  loading: () => <div className="flood-map flood-map-loading" />,
});

const order = { critical: 0, high: 1, medium: 2, low: 3 } as const;

export function formatPeak(h: number | null, t: (kk: string, ru: string) => string) {
  if (h === null) return "—";
  if (h < 48) return t(`~${h} сағаттан кейін`, `через ~${h} ч`);
  const d = Math.round(h / 24);
  return t(`~${d} күннен кейін`, `через ~${d} дн.`);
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
  shared = false,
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
}) {
  const { lang, t } = useLang();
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
    <section className="panel" aria-labelledby="hq-title">
      <div className="panel-head">
        <h2 id="hq-title">{t("ТЖ штабы", "Штаб ДЧС")}</h2>
        <span className="demo-badge">{t("демо-деректер", "демо-данные")}</span>
      </div>

      <WhatIf scenario={scenario} setScenario={setScenario} />

      <div className="kpis">
        <div className="kpi">
          <strong>{atRisk.length}</strong>
          <span>{t("ауыл қауіпте", "сёл под угрозой")}</span>
        </div>
        <div className="kpi">
          <strong>{people.toLocaleString("ru-RU")}</strong>
          <span>{t("тұрғын", "жителей")}</span>
        </div>
        <div className="kpi">
          <strong>{vulnerable}</strong>
          <span>{t("үйде қарт не мүгедек адам бар", "домов с пожилыми и инвалидами")}</span>
        </div>
        <div className="kpi">
          <strong>{objectCount}</strong>
          <span>{t("маңызды нысан аймақта", "критических объектов в зоне")}</span>
        </div>
        <button type="button" className="cta" onClick={generate} disabled={busy || atRisk.length === 0}>
          {busy ? t("ЖИ ескерту жазып жатыр…", "ИИ пишет оповещения…") : t("Ескерту жасау", "Сформировать оповещения")}
        </button>
      </div>

      <div className="hq-body">
        <FloodMap villages={risk.villages} readings={risk.posts} selected={selected} onSelect={setSelected} incidents={incidents} />

        <div className="side">
          {incidents.length > 0 && (
            <div className="card incidents" aria-live="polite">
              <h3>{t("Кіріс сигналдар", "Входящие сигналы")}</h3>
              {shared && <p className="muted">{t("Барлық құрылғыдан нақты уақытта (Supabase)", "Со всех устройств в реальном времени (Supabase)")}</p>}
              <ul>
                {incidents.map((i) => (
                  <li key={i.id} className={`incident incident-${i.severity}`}>
                    <span className="incident-src">{sourceLabel[i.source][lang]}</span>
                    <strong>{i.title}</strong>
                    <span>{i.detail}</span>
                    <time>{new Date(i.at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</time>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sel && (
            <div className={`card village-card zone-${zoneOf(sel.level).id}`}>
              <h3>
                {name(sel.village)} <small>{sel.village.district}</small>
              </h3>
              <p className="zone">{zoneOf(sel.level)[lang]}</p>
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

          <ol className="village-list">
            {sorted.map((v) => (
              <li key={v.village.id}>
                <button
                  type="button"
                  className={`village village-${v.level}${v.village.id === selected ? " village-selected" : ""}`}
                  onClick={() => setSelected(v.village.id)}
                  aria-pressed={v.village.id === selected}
                >
                  <span className="village-name">
                    {name(v.village)} <small>{v.village.district}</small>
                  </span>
                  <span className="village-level">{levelLabel[v.level][lang]}</span>
                  {v.hoursToPeak !== null && (
                    <span className="village-peak">
                      {t("Су шыңы", "Пик воды")} {formatPeak(v.hoursToPeak, t)}
                    </span>
                  )}
                  {v.reasons.length > 0 && <span className="village-reasons">{(lang === "kk" ? v.reasonsKk : v.reasons).join("; ")}</span>}
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {alerts && (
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
                <p className="ai-note">
                  {t(
                    "Қауіпті гидробекет деректері бойынша ережелер есептеді. ЖИ түсіндіреді және мәтін жазады, шешімді ТЖД қабылдайды.",
                    "Риск посчитали правила по данным гидропостов. ИИ объясняет и пишет тексты, решение за ДЧС.",
                  )}
                </p>
              </div>
              {alerts.alerts.length > 0 && <PhoneAlert alerts={alerts.alerts} villageId={selected} onVillage={setSelected} />}
            </>
          )}
        </div>
      )}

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
            <p className="muted">
              {t(
                "Тек шек емес: көрші бекеттерді салыстырамыз. Жоғарыда су көтеріліп, төменде түссе — арасында кептеліс.",
                "Не просто порог: сравниваем соседние посты. Выше по течению вода растёт, ниже падает — значит, между ними затор.",
              )}
            </p>
          </div>

          <div className="card posts-wrap">
            <table className="posts-table">
              <caption>{t("Гидробекеттер, ағыс бойымен", "Гидропосты сверху вниз по течению")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("Бекет", "Пост")}</th>
                  <th scope="col">{t("Деңгей / қауіпті, см", "Уровень / опасный, см")}</th>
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
                    <td>{p.velocityMs}</td>
                    <td>{p.waterTempC}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <small className="muted">
              {t(
                "* шартты шек; Қазалы 743 см — нақты қауіпті деңгей. (IoT) — орнатуды ұсынатын виртуал датчиктер. ▲▼ — су тастауы бойынша есептен ауытқу.",
                "* условный порог; Казалинск 743 см — реальный опасный уровень. (IoT) — виртуальные датчики, которые предлагаем установить. ▲▼ — отклонение от расчёта по сбросу.",
              )}
            </small>
          </div>
        </div>
      </div>
    </section>
  );
}

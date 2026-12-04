"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { AlertsResponse } from "@/app/api/alerts/route";
import { site } from "@/config/site";
import { villages } from "@/data/syr";
import type { Incident } from "@/lib/incidents";
import { fromRow, getBrowserSupabase, type IncidentRow } from "@/lib/supabase";
import { useLang } from "@/lib/i18n";
import { computeRisk, defaultScenario, sanitizeScenario, type Scenario } from "@/lib/risk";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { About } from "./About";
import { CitizenTab } from "./CitizenTab";
import { HqTab, type HqView } from "./HqTab";
import { SpaceTab } from "./SpaceTab";

export type AlertsState = (AlertsResponse & { forKey: string }) | null;

const icon = (d: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

const tabs = [
  {
    id: "space",
    kk: "Болжам",
    ru: "Прогноз",
    icon: icon(
      <>
        <path d="M4 7l5-3 6 3 5-3v13l-5 3-6-3-5 3z" />
        <path d="M9 4v13M15 7v13" />
      </>,
    ),
  },
  {
    id: "hq",
    kk: "Штаб",
    ru: "Штаб",
    icon: icon(
      <>
        <rect x="3" y="4" width="18" height="13" rx="2" />
        <path d="M8 21h8M12 17v4M7 12l3-3 3 2 4-4" />
      </>,
    ),
  },
  {
    id: "citizen",
    kk: "Тұрғын",
    ru: "Житель",
    icon: icon(
      <>
        <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
        <path d="M11 18.5h2" />
      </>,
    ),
  },
  {
    id: "about",
    kk: "Жоба",
    ru: "О проекте",
    icon: icon(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v6M12 7.5v.5" />
      </>,
    ),
  },
] as const;
export type TabId = (typeof tabs)[number]["id"];

function LangSwitch() {
  const { lang, setLang } = useLang();
  return (
    <div className="lang" role="group" aria-label="Тіл / Язык">
      <button type="button" aria-pressed={lang === "kk"} onClick={() => setLang("kk")} lang="kk">
        ҚАЗ
      </button>
      <button type="button" aria-pressed={lang === "ru"} onClick={() => setLang("ru")} lang="ru">
        РУС
      </button>
    </div>
  );
}

const everyTick = (cb: () => void) => {
  const id = setInterval(cb, 15_000);
  return () => clearInterval(id);
};
const noSubscribe = () => () => {};

function Clock() {
  // На сервере времени нет (пустая строка), в браузере — текущее HH:MM.
  const now = useSyncExternalStore(
    everyTick,
    () => new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
    () => "",
  );
  if (!now) return null;
  return <time className="bar-clock">{now}</time>;
}

// Одно состояние на всё приложение: сценарий, оповещения и входящие сигналы
// видны во всех режимах — SOS жителя сразу появляется в штабе.
export function App() {
  const { lang, t } = useLang();
  // Ссылка из QR-кода: ?tab=citizen&v=zhosaly — телефон жюри сразу открывает экран жителя.
  const search = useSyncExternalStore(noSubscribe, () => window.location.search, () => "");
  const q = new URLSearchParams(search);
  const urlTab = tabs.find((x) => x.id === q.get("tab"))?.id;
  const urlVillage = villages.find((x) => x.id === q.get("v"))?.id ?? null;
  const [tabChoice, setTab] = useState<TabId | null>(null);
  // Раздел штаба: виден и в боковой панели, и вкладками над картой.
  const [hqView, setHqView] = useState<HqView>("map");
  const tab: TabId = tabChoice ?? urlTab ?? "hq";
  const [scenario, setScenario] = useState<Scenario>(defaultScenario);
  const [selectedChoice, setSelected] = useState<string | null | undefined>(undefined);
  const selected = selectedChoice === undefined ? urlVillage : selectedChoice;
  const [alerts, setAlerts] = useState<AlertsState>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [shared, setShared] = useState(false);

  const risk = useMemo(() => computeRisk(scenario), [scenario]);

  // Общая обстановка: экран штаба рассылает сценарий и оповещения всем телефонам (Supabase Realtime Broadcast).
  // Телефон жителя показывает ту же зону и то же WhatsApp-сообщение, что сформировал штаб.
  const live = useRef({ tab, scenario, alerts });
  const stateChannel = useRef<RealtimeChannel | null>(null);
  useEffect(() => {
    live.current = { tab, scenario, alerts };
  });
  const broadcast = () => {
    const { tab: tb, scenario: sc, alerts: al } = live.current;
    if (tb !== "hq") return;
    stateChannel.current?.send({ type: "broadcast", event: "state", payload: { scenario: sc, alerts: al } }).catch(() => {});
  };
  useEffect(() => {
    if (tab === "hq") broadcast();
  }, [tab, scenario, alerts]);

  // Добавить сигнал, если такого id ещё нет (свой сигнал вернётся и через Realtime).
  const merge = (i: Incident) =>
    setIncidents((list) => (list.some((x) => x.id === i.id) ? list : [i, ...list].sort((a, b) => b.at - a.at).slice(0, 30)));

  // Общая лента в Supabase: SOS с телефона жюри появляется на экране штаба.
  useEffect(() => {
    let alive = true;
    fetch("/api/incidents")
      .then((r) => r.json())
      .then((d: { enabled: boolean; incidents: IncidentRow[] }) => {
        if (!alive || !d.enabled) return;
        setShared(true);
        d.incidents.map(fromRow).forEach(merge);
      })
      .catch(() => {});
    const db = getBrowserSupabase();
    const channel = db
      ?.channel("incidents-feed")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "incidents" }, (p) => merge(fromRow(p.new as IncidentRow)))
      .subscribe();
    const state = db
      ?.channel("syr-state")
      .on("broadcast", { event: "state" }, ({ payload }) => {
        // Штаб на этом устройстве — главный, чужое состояние не принимаем.
        if (live.current.tab === "hq" || !payload?.scenario) return;
        const sc = sanitizeScenario(payload.scenario);
        setScenario(sc);
        setAlerts(payload.alerts && Array.isArray(payload.alerts.alerts) ? (payload.alerts as AlertsState) : null);
      })
      .on("broadcast", { event: "hello" }, () => broadcast())
      .subscribe((status) => {
        if (status === "SUBSCRIBED") state?.send({ type: "broadcast", event: "hello", payload: {} }).catch(() => {});
      });
    stateChannel.current = state ?? null;
    return () => {
      alive = false;
      if (channel) db?.removeChannel(channel);
      if (state) db?.removeChannel(state);
      stateChannel.current = null;
    };
  }, []);

  const addIncident = (i: Incident) => {
    merge(i);
    fetch("/api/incidents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(i),
    }).catch(() => {});
  };
  const newSignals = incidents.filter((i) => i.severity !== "info").length;

  // Статус обстановки для верхней панели — по худшему селу.
  const red = risk.villages.filter((v) => v.level === "high" || v.level === "critical").length;
  const yellow = risk.villages.filter((v) => v.level === "medium").length;
  const status =
    red > 0
      ? { cls: "status-red", kk: `Қауіп: ${red} ауыл қызыл аймақта`, ru: `Угроза: ${red} ${red === 1 ? "село" : red < 5 ? "села" : "сёл"} в красной зоне` }
      : yellow > 0
        ? { cls: "status-yellow", kk: `Назар: ${yellow} ауыл сары аймақта`, ru: `Внимание: ${yellow} ${yellow === 1 ? "село" : yellow < 5 ? "села" : "сёл"} в жёлтой зоне` }
        : { cls: "status-green", kk: "Жағдай тұрақты", ru: "Обстановка спокойная" };

  return (
    <div className="shell">
      <header className="bar">
        <button type="button" className="brand" onClick={() => setTab("about")} aria-label={t("Жоба туралы", "О проекте")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="brand-logo" src="/logo.png" width={40} height={40} alt="Pokoyo AI" />
          <span>
            {site.product}
            <small>{t("Сырдария тасқынынан ерте ескерту", "Раннее оповещение о паводках на Сырдарье")}</small>
          </span>
        </button>
        <p className={`bar-status ${status.cls}`} aria-live="polite">
          <span className="bar-dot" aria-hidden="true" />
          {t(status.kk, status.ru)}
        </p>
        <div className="bar-right">
          {shared && (
            <span className="bar-live" title={t("Сигналдар барлық құрылғыдан нақты уақытта", "Сигналы со всех устройств в реальном времени")}>
              <span className="live-dot" aria-hidden="true" />
              {t("Онлайн", "Онлайн")}
            </span>
          )}
          <Clock />
          <LangSwitch />
        </div>
      </header>

      <nav className="rail" role="tablist" aria-label={t("Бөлім", "Раздел")}>
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className="rail-item" onClick={() => setTab(x.id)}>
            {x.icon}
            <span>{lang === "kk" ? x.kk : x.ru}</span>
            {x.id === "hq" && newSignals > 0 && (
              <em className="rail-badge" aria-label={t("жаңа сигналдар", "новые сигналы")}>
                {newSignals}
              </em>
            )}
          </button>
        )).flatMap((el, i) =>
          tabs[i].id !== "hq"
            ? [el]
            : [
                el,
                <div key="hq-sub" className="rail-sub" role="group" aria-label={t("Штаб бөлімдері", "Разделы штаба")}>
                  {(
                    [
                      ["map", t("Жағдай", "Обстановка")],
                      ["alerts", t("Ескерту", "Оповещения")],
                      ["dispatcher", t("Диспетчер", "Диспетчер")],
                      ["buffer", t("Чектер", "Буфер чеков")],
                      ["posts", t("Бекеттер", "Гидропосты")],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className="rail-subitem"
                      aria-current={tab === "hq" && hqView === id ? "true" : undefined}
                      onClick={() => {
                        setTab("hq");
                        setHqView(id);
                      }}
                    >
                      {label}
                      {id === "alerts" && alerts && alerts.alerts.length > 0 && <i className="rail-dot" aria-hidden="true" />}
                    </button>
                  ))}
                </div>,
              ],
        )}
      </nav>

      <main className="stage">
        {tab === "space" && (
          <SpaceTab scenario={scenario} setScenario={setScenario} risk={risk} addIncident={addIncident} goHq={() => setTab("hq")} />
        )}
        {tab === "hq" && (
          <HqTab
            scenario={scenario}
            setScenario={setScenario}
            risk={risk}
            selected={selected}
            setSelected={setSelected}
            alerts={alerts}
            setAlerts={setAlerts}
            incidents={incidents}
            shared={shared}
            view={hqView}
            setView={setHqView}
          />
        )}
        {tab === "citizen" && (
          <CitizenTab
            scenario={scenario}
            setScenario={setScenario}
            risk={risk}
            selected={selected}
            setSelected={setSelected}
            alerts={alerts}
            addIncident={addIncident}
          />
        )}
        {tab === "about" && <About goHq={() => setTab("hq")} />}
      </main>
    </div>
  );
}

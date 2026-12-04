"use client";

import { useEffect, useMemo, useState } from "react";
import type { AlertsResponse } from "@/app/api/alerts/route";
import type { Incident } from "@/lib/incidents";
import { fromRow, getBrowserSupabase, type IncidentRow } from "@/lib/supabase";
import { useLang } from "@/lib/i18n";
import { computeRisk, defaultScenario, type Scenario } from "@/lib/risk";
import { CitizenTab } from "./CitizenTab";
import { HqTab } from "./HqTab";
import { SpaceTab } from "./SpaceTab";

export type AlertsState = (AlertsResponse & { forKey: string }) | null;

const tabs = [
  { id: "space", kk: "Болжам", ru: "Прогноз", subKk: "Жоғарғы ағыс, климат, ғарыш", subRu: "Верховья, климат, космос" },
  { id: "hq", kk: "ТЖ штабы", ru: "Штаб ДЧС", subKk: "Карта, сценарий, ескерту", subRu: "Карта, сценарий, оповещения" },
  { id: "citizen", kk: "Тұрғын", ru: "Житель", subKk: "Менің ауылым, SOS, сурет", subRu: "Моё село, SOS, фото" },
] as const;
type TabId = (typeof tabs)[number]["id"];

// Одно состояние на всё приложение: сценарий, оповещения и входящие сигналы
// видны во всех трёх режимах — SOS жителя сразу появляется в штабе.
export function App() {
  const { t } = useLang();
  const [tab, setTab] = useState<TabId>("hq");
  const [scenario, setScenario] = useState<Scenario>(defaultScenario);
  const [selected, setSelected] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<AlertsState>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);

  const risk = useMemo(() => computeRisk(scenario), [scenario]);
  const [shared, setShared] = useState(false);

  // Добавить сигнал, если такого id ещё нет (свой сигнал вернётся и через Realtime).
  const merge = (i: Incident) => setIncidents((list) => (list.some((x) => x.id === i.id) ? list : [i, ...list].sort((a, b) => b.at - a.at).slice(0, 30)));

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
    return () => {
      alive = false;
      if (channel) db?.removeChannel(channel);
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

  return (
    <div className="app">
      <nav className="tabs" role="tablist" aria-label={t("Режим", "Режим")}>
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className="tab" onClick={() => setTab(x.id)}>
            <strong>{t(x.kk, x.ru)}</strong>
            <span>{t(x.subKk, x.subRu)}</span>
            {x.id === "hq" && newSignals > 0 && (
              <em className="tab-badge" aria-label={t("жаңа сигналдар", "новые сигналы")}>
                {newSignals}
              </em>
            )}
          </button>
        ))}
      </nav>

      {tab === "space" && (
        <SpaceTab
          scenario={scenario}
          setScenario={setScenario}
          risk={risk}
          addIncident={addIncident}
          goHq={() => setTab("hq")}
        />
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
    </div>
  );
}

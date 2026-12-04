"use client";

import { useMemo, useState } from "react";
import type { AlertsResponse } from "@/app/api/alerts/route";
import type { Incident } from "@/lib/incidents";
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
  const addIncident = (i: Incident) => setIncidents((list) => [i, ...list].slice(0, 30));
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

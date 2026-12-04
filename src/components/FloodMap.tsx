"use client";

// Leaflet читает window при импорте — этот модуль грузится только через
// next/dynamic(..., { ssr: false }) из клиентского компонента (см. HqTab).
import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, Polyline, Rectangle, TileLayer, Tooltip } from "react-leaflet";
import { paddies, paddyStatusLabel } from "@/data/paddies";
import { posts, villages as allVillages } from "@/data/syr";
import { useLang } from "@/lib/i18n";
import type { Incident } from "@/lib/incidents";
import { levelLabel, type PostReading, type VillageRisk } from "@/lib/risk";

// Leaflet пишет цвета в SVG-атрибуты, где CSS-переменные работают не везде, — поэтому hex.
// Держать в синхроне с --risk-* в globals.css.
// Вся долина Сырдарьи в пределах области: от Жанакоргана до Аральска.
const RIVER_BOUNDS: [[number, number], [number, number]] = [
  [Math.min(...allVillages.map((v) => v.lat)) - 0.15, Math.min(...allVillages.map((v) => v.lon)) - 0.2],
  [Math.max(...allVillages.map((v) => v.lat)) + 0.15, Math.max(...allVillages.map((v) => v.lon)) + 0.2],
];

export const riskColor: Record<VillageRisk["level"], string> = {
  low: "#3f9d5a",
  medium: "#f2b705",
  high: "#e8590c",
  critical: "#c92a2a",
};
const RIVER = "#12324a";

export default function FloodMap({
  villages,
  readings,
  selected,
  onSelect,
  incidents = [],
  bufferIds = null,
}: {
  villages: VillageRisk[];
  readings: PostReading[];
  selected: string | null;
  onSelect: (id: string) => void;
  incidents?: Incident[];
  /** Режим «Буфер рисовых чеков»: какие массивы выбраны (null — режим выключен). */
  bufferIds?: string[] | null;
}) {
  const { lang, t } = useLang();
  const sel = allVillages.find((v) => v.id === selected);
  const selRisk = villages.find((v) => v.village.id === selected);
  const sos = incidents.filter((i) => i.villageId && (i.source === "sos" || i.source === "photo" || i.source === "satellite"));

  return (
    <MapContainer bounds={RIVER_BOUNDS} boundsOptions={{ padding: [24, 24] }} scrollWheelZoom={false} className="flood-map">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {/* Массивы рисовых чеков: видны только в режиме буфера; выбранные подсвечены бирюзовым. */}
      {bufferIds &&
        paddies.map((p) => {
          const on = bufferIds.includes(p.id);
          const bad = p.status === "dam_damaged" || p.status === "sown";
          return (
            <Rectangle
              key={`${p.id}-${on}`}
              bounds={[
                [p.lat - 0.06, p.lon - 0.09],
                [p.lat + 0.06, p.lon + 0.09],
              ]}
              pathOptions={{
                color: on ? "#0f6e63" : bad ? "#c92a2a" : "#6b7f86",
                weight: on ? 3 : 1.5,
                dashArray: on ? undefined : "4 4",
                fillColor: on ? "#1f9e8f" : "#ffffff",
                fillOpacity: on ? 0.55 : 0.15,
              }}
            >
              <Tooltip permanent={on} direction="left">
                №{p.no} {lang === "kk" ? p.nameKk : p.nameRu} — {paddyStatusLabel[p.status][lang]}
              </Tooltip>
            </Rectangle>
          );
        })}

      {readings.map((r) => {
        const p = posts.find((x) => x.id === r.id)!;
        return (
          <CircleMarker
            key={`${r.id}-${r.overDanger}`}
            center={[p.lat, p.lon]}
            radius={6}
            pathOptions={{ color: RIVER, weight: 2, fillColor: r.overDanger ? riskColor.critical : "#ffffff", fillOpacity: 1 }}
          >
            <Tooltip>
              {t("Гидробекет", "Гидропост")} {r.name}: {r.levelCm} / {r.dangerCm} см{r.overDanger ? t(" — қауіпті деңгейден жоғары", " — выше опасного") : ""}
            </Tooltip>
          </CircleMarker>
        );
      })}

      {/* Маршрут эвакуации выбранного села: от села к эвакопункту в стороне от реки. */}
      {sel && selRisk && selRisk.level !== "low" && (
        <>
          <Polyline positions={[[sel.lat, sel.lon], [sel.evacLat, sel.evacLon]]} pathOptions={{ color: RIVER, weight: 3, dashArray: "6 6" }}>
            <Tooltip sticky>{t(`Эвакуация жолы: «${sel.roadRiskKk}» арқылы емес`, `Маршрут эвакуации: в обход «${sel.roadRiskRu}»`)}</Tooltip>
          </Polyline>
          <CircleMarker center={[sel.evacLat, sel.evacLon]} radius={7} pathOptions={{ color: RIVER, weight: 2, fillColor: "#1c6fd1", fillOpacity: 1 }}>
            <Tooltip permanent direction="right">
              {t("Эвакопункт", "Эвакопункт")}: {t(sel.evacKk, sel.evacRu)}
            </Tooltip>
          </CircleMarker>
        </>
      )}

      {villages.map((v) => (
        <CircleMarker
          key={`${v.village.id}-${v.level}-${v.falseCalm}-${v.village.id === selected}`}
          center={[v.village.lat, v.village.lon]}
          radius={v.village.id === selected ? 14 : 10}
          eventHandlers={{ click: () => onSelect(v.village.id) }}
          pathOptions={{
            color: v.village.id === selected ? RIVER : v.falseCalm ? "#7b3fc4" : "#ffffff",
            weight: v.village.id === selected ? 3 : v.falseCalm ? 4 : 2,
            dashArray: v.falseCalm ? "4 3" : undefined,
            fillColor: riskColor[v.level],
            fillOpacity: 0.95,
          }}
        >
          <Tooltip>
            <strong>{lang === "kk" ? v.village.nameKk : v.village.nameRu}</strong>: {levelLabel[v.level][lang].toLowerCase()}
            {v.falseCalm && (lang === "kk" ? " · жалған тыныштық" : " · ложное затишье")}
          </Tooltip>
        </CircleMarker>
      ))}

      {/* Входящие сигналы: SOS жителей, фото, спутниковая детекция. */}
      {sos.map((i, n) => {
        const v = allVillages.find((x) => x.id === i.villageId)!;
        return (
          <CircleMarker
            key={i.id}
            center={[v.lat + 0.06 + n * 0.015, v.lon + 0.06]}
            radius={8}
            pathOptions={{ color: "#ffffff", weight: 2, fillColor: i.source === "satellite" ? "#1c6fd1" : "#c92a2a", fillOpacity: 1 }}
          >
            <Tooltip permanent direction="top" className="sos-tip">
              {i.source === "satellite" ? t("Спутник", "Спутник") : i.source === "photo" ? t("Сурет", "Фото") : "SOS"}
            </Tooltip>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}

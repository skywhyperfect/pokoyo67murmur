"use client";

// Leaflet читает window при импорте — этот модуль грузится только через
// next/dynamic(..., { ssr: false }) из клиентского компонента (см. FloodApp).
import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import { levelLabel, type PostReading, type VillageRisk } from "@/lib/risk";
import { posts } from "@/data/syr";

// Leaflet пишет цвета в SVG-атрибуты, где CSS-переменные работают не везде, — поэтому hex.
// Держать в синхроне с --risk-* в globals.css.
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
}: {
  villages: VillageRisk[];
  readings: PostReading[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <MapContainer center={[45.0, 64.6]} zoom={7} scrollWheelZoom={false} className="flood-map">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {readings.map((r) => {
        const p = posts.find((x) => x.id === r.id)!;
        return (
          <CircleMarker
            key={r.id}
            center={[p.lat, p.lon]}
            radius={6}
            pathOptions={{ color: RIVER, weight: 2, fillColor: r.overDanger ? riskColor.critical : "#ffffff", fillOpacity: 1 }}
          >
            <Tooltip>
              Гидропост {r.name}: {r.levelCm} / {r.dangerCm} см{r.overDanger ? " — выше опасного!" : ""}
            </Tooltip>
          </CircleMarker>
        );
      })}

      {villages.map((v) => (
        <CircleMarker
          key={`${v.village.id}-${v.level}-${v.village.id === selected}`}
          center={[v.village.lat, v.village.lon]}
          radius={v.village.id === selected ? 14 : 10}
          eventHandlers={{ click: () => onSelect(v.village.id) }}
          pathOptions={{
            color: v.village.id === selected ? RIVER : "#ffffff",
            weight: v.village.id === selected ? 3 : 2,
            fillColor: riskColor[v.level],
            fillOpacity: 0.95,
          }}
        >
          <Tooltip>
            <strong>{v.village.nameKk}</strong> — {levelLabel[v.level].kk} / {levelLabel[v.level].ru}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}

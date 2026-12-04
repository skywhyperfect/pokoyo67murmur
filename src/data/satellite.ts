// Реальные спутниковые снимки: NASA HLS (Harmonized Landsat + Sentinel-2, 30 м/пиксель)
// через бесплатный NASA Worldview Snapshot API — без ключа, за любую дату с 2013 г.
// Ниже — даты, где участок попал в кадр без облаков/пропусков (проверено скриптом).

export type SatSite = {
  id: string;
  nameKk: string;
  nameRu: string;
  /** Участок затора, который детектор может поднять в штаб (id из jamSites). */
  jamSiteId: string;
  /** lat_min, lon_min, lat_max, lon_max */
  bbox: [number, number, number, number];
  frames: { date: string; layer: "S30" | "L30"; note?: string }[];
  /** Летний эталон (межень): с ним ИИ сравнивает кадр — ищет расширение воды/льда за пределы русла. */
  baseline: { date: string; layer: "S30" | "L30" };
};

export const satSites: SatSite[] = [
  {
    id: "kalzhan",
    nameKk: "Қалжан ахун маңы",
    nameRu: "Окрестности Калжан ахуна",
    jamSiteId: "kalzhan",
    bbox: [44.83, 65.18, 44.97, 65.43],
    frames: [
      { date: "2018-01-13", layer: "S30", note: "январь 2018: лёд вышел из русла" },
      { date: "2018-01-23", layer: "S30" },
      { date: "2024-01-15", layer: "S30", note: "спокойная зима" },
    ],
    baseline: { date: "2025-07-13", layer: "S30" },
  },
  {
    id: "zhosaly",
    nameKk: "Жосалы маңы",
    nameRu: "Окрестности Жосалы",
    jamSiteId: "zhosaly",
    bbox: [45.42, 63.95, 45.56, 64.2],
    frames: [
      { date: "2024-01-15", layer: "S30", note: "ледостав" },
      { date: "2024-02-09", layer: "S30" },
      { date: "2024-03-15", layer: "S30", note: "лёд сошёл" },
    ],
    baseline: { date: "2025-07-13", layer: "S30" },
  },
  {
    id: "kazaly",
    nameKk: "Қазалы маңы",
    nameRu: "Окрестности Казалы",
    jamSiteId: "kazaly",
    bbox: [45.7, 61.98, 45.84, 62.23],
    frames: [],
    baseline: { date: "2025-07-13", layer: "S30" },
  },
];

export function snapshotUrl(site: SatSite, date: string, layer: "S30" | "L30", width = 960, height = 600) {
  const [a, b, c, d] = site.bbox;
  return (
    "https://wvs.earthdata.nasa.gov/api/v1/snapshot?REQUEST=GetSnapshot" +
    `&TIME=${date}&BBOX=${a},${b},${c},${d}&CRS=EPSG:4326` +
    `&LAYERS=HLS_${layer}_Nadir_BRDF_Adjusted_Reflectance&FORMAT=image/jpeg&WIDTH=${width}&HEIGHT=${height}`
  );
}

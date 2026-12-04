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
  /** Реальное событие на участке — кадры подписываются «за N дней до / через N дней после». */
  event?: { date: string; kk: string; ru: string; sourceName: string; sourceUrl: string };
};

/** Сколько дней от события до кадра (отрицательное — до события). null, если кадр из другого сезона. */
export function daysFromEvent(site: SatSite, date: string) {
  if (!site.event) return null;
  const d = Math.round((Date.parse(date) - Date.parse(site.event.date)) / 86_400_000);
  return Math.abs(d) <= 60 ? d : null;
}

export const satSites: SatSite[] = [
  {
    id: "kalzhan",
    nameKk: "Қалжан ахун маңы",
    nameRu: "Окрестности Калжан ахуна",
    jamSiteId: "kalzhan",
    bbox: [44.83, 65.18, 44.97, 65.43],
    frames: [
      { date: "2018-01-13", layer: "S30" },
      { date: "2018-01-23", layer: "S30" },
      { date: "2018-02-07", layer: "S30" },
      { date: "2024-01-15", layer: "S30", note: "спокойная зима для сравнения" },
    ],
    baseline: { date: "2025-07-13", layer: "S30" },
    event: {
      date: "2018-01-29",
      kk: "29.01.2018: Сырдария Қалжан ахун ауылы маңында бөгетті бұзды (кептеліс пен шуга), 2000 га-дан астам жер су астында қалды, ТЖ режимі енгізілді.",
      ru: "29.01.2018: Сырдарья прорвала дамбу у аула Калжан ахуна (заторы и шуга), затоплено более 2000 га, введён режим ЧС.",
      sourceName: "Караван",
      sourceUrl: "https://www.caravan.kz/news/reka-syrdarya-probila-dambu-i-zatopila-tysyachi-gektarov-selkhozugodijj-na-yuge-strany-416169/",
    },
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

// Массивы рисовых чеков вдоль Сырдарьи как управляемые паводковые ёмкости («буфер чеков»).
// Зимой и ранней весной большая часть чеков не засеяна: часть пикового расхода можно временно
// завести через шлюзы в свободные чеки и удержать до спада волны.
// ВСЕ ПАРАМЕТРЫ СИНТЕТИЧЕСКИЕ (демо): площади, глубины, шлюзы, статусы — условные.

export type PaddyStatus = "free" | "fallow" | "winter_crop" | "sown" | "dam_damaged";

export type Paddy = {
  id: string;
  no: number;
  nameKk: string;
  nameRu: string;
  /** Место водозабора на реке, км от Шардары. */
  riverKm: number;
  lat: number;
  lon: number;
  areaHa: number;
  /** Средняя глубина безопасного удержания, м. */
  depthM: number;
  /** Пропускная способность подводящего канала/шлюза, м³/с. */
  inletM3s: number;
  status: PaddyStatus;
};

export const paddyStatusLabel: Record<PaddyStatus, { kk: string; ru: string }> = {
  free: { kk: "бос", ru: "свободен" },
  fallow: { kk: "пар", ru: "пар" },
  winter_crop: { kk: "күздік егін", ru: "озимые" },
  sown: { kk: "егілген", ru: "засеян" },
  dam_damaged: { kk: "білікке зақым", ru: "повреждён вал" },
};

/** Условная «цена» затопления, тыс. ₸ за гектар (промывка, ремонт валов, потеря посевов). */
export const DAMAGE_PER_HA: Record<PaddyStatus, number> = { free: 8, fallow: 15, winter_crop: 140, sown: 600, dam_damaged: 0 };

export const paddies: Paddy[] = [
  { id: "p1", no: 1, nameKk: "Шиелі сол жағалау массиві", nameRu: "Шиелийский левобережный массив", riverKm: 440, lat: 44.1, lon: 66.88, areaHa: 3200, depthM: 0.45, inletM3s: 60, status: "free" },
  { id: "p2", no: 2, nameKk: "Тасбөгет массиві", nameRu: "Тасбогетский массив", riverKm: 552, lat: 44.68, lon: 65.66, areaHa: 1800, depthM: 0.4, inletM3s: 40, status: "free" },
  { id: "p3", no: 3, nameKk: "Тереңөзек массиві", nameRu: "Теренозекский массив", riverKm: 632, lat: 45.0, lon: 65.12, areaHa: 2600, depthM: 0.4, inletM3s: 50, status: "fallow" },
  { id: "p4", no: 4, nameKk: "Жалағаш массиві", nameRu: "Жалагашский массив", riverKm: 692, lat: 45.0, lon: 64.6, areaHa: 3000, depthM: 0.35, inletM3s: 55, status: "winter_crop" },
  { id: "p5", no: 5, nameKk: "Қармақшы массиві", nameRu: "Кармакшинский массив", riverKm: 798, lat: 45.2, lon: 64.36, areaHa: 2200, depthM: 0.4, inletM3s: 45, status: "free" },
  { id: "p6", no: 6, nameKk: "Жосалы массиві", nameRu: "Жосалинский массив", riverKm: 828, lat: 45.42, lon: 63.98, areaHa: 1500, depthM: 0.35, inletM3s: 35, status: "dam_damaged" },
  { id: "p7", no: 7, nameKk: "Қазалы массиві", nameRu: "Казалинский массив", riverKm: 995, lat: 45.66, lon: 62.28, areaHa: 2400, depthM: 0.4, inletM3s: 45, status: "free" },
];

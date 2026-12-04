// Данные «Сыр Сақшысы».
// РЕАЛЬНОЕ: названия сёл и районов, гидропосты, опасный уровень Казалинска (743 см),
//           диапазон сбросов Шардары (обычно 800–1250, максимум 2570 м³/с).
// СИНТЕТИКА (демо-данные): координаты (примерные, сверить), пропускная способность русла
//           у сёл, расстояния по реке, базовые уровни постов, эвакопункты.

export type Village = {
  id: string;
  nameKk: string;
  nameRu: string;
  district: string;
  lat: number;
  lon: number;
  /** Условное расстояние от Шардаринского водохранилища по реке, км. */
  riverKm: number;
  /** Сброс, который русло у села пропускает без выхода из берегов, м³/с (синтетика). */
  capacityM3s: number;
  /** Дамбу уже прорывало/размывало. */
  damWeak: boolean;
  population: number;
  evacKk: string;
  evacRu: string;
  livestockKk: string;
  note?: string;
};

export const villages: Village[] = [
  { id: "zhanakorgan", nameKk: "Жаңақорған", nameRu: "Жанакорган", district: "Жаңақорған ауданы", lat: 43.91, lon: 67.25, riverKm: 330, capacityM3s: 2500, damWeak: false, population: 22000, evacKk: "№1 мектеп (шартты)", evacRu: "Школа №1 (условно)", livestockKk: "Қаратөбе жайылымы (шартты)" },
  { id: "shieli", nameKk: "Шиелі", nameRu: "Шиели", district: "Шиелі ауданы", lat: 44.17, lon: 66.75, riverKm: 430, capacityM3s: 2400, damWeak: false, population: 28000, evacKk: "Аудандық мәдениет үйі (шартты)", evacRu: "Районный дом культуры (условно)", livestockKk: "Шиелі төбесі (шартты)" },
  { id: "tasboget", nameKk: "Тасбөгет", nameRu: "Тасбогет", district: "Қызылорда қаласы", lat: 44.77, lon: 65.55, riverKm: 560, capacityM3s: 2100, damWeak: false, population: 15000, evacKk: "№65 мектеп (шартты)", evacRu: "Школа №65 (условно)", livestockKk: "Солтүстік жайылым (шартты)", note: "төмен жағалау" },
  { id: "kalzhan", nameKk: "Қалжан ахун", nameRu: "Калжан ахун", district: "Сырдария ауданы", lat: 44.9, lon: 65.3, riverKm: 610, capacityM3s: 2000, damWeak: true, population: 1800, evacKk: "Ауыл клубы (шартты)", evacRu: "Сельский клуб (условно)", livestockKk: "Шығыс төбе (шартты)", note: "2018 жылы бөгет бұзылған" },
  { id: "terenozek", nameKk: "Тереңөзек", nameRu: "Теренозек", district: "Сырдария ауданы", lat: 45.05, lon: 64.98, riverKm: 640, capacityM3s: 2100, damWeak: false, population: 12000, evacKk: "Аудандық спорт кешені (шартты)", evacRu: "Районный спорткомплекс (условно)", livestockKk: "Оңтүстік жайылым (шартты)" },
  { id: "zhalagash", nameKk: "Жалағаш", nameRu: "Жалагаш", district: "Жалағаш ауданы", lat: 45.08, lon: 64.67, riverKm: 700, capacityM3s: 2100, damWeak: false, population: 14000, evacKk: "№1 мектеп-гимназия (шартты)", evacRu: "Школа-гимназия №1 (условно)", livestockKk: "Жалағаш төбесі (шартты)" },
  { id: "kyzyltam", nameKk: "Қызылтам", nameRu: "Кызылтам", district: "Қармақшы ауданы", lat: 45.25, lon: 64.5, riverKm: 790, capacityM3s: 1800, damWeak: false, population: 1500, evacKk: "Ауылдық мектеп (шартты)", evacRu: "Сельская школа (условно)", livestockKk: "Құмды төбе (шартты)", note: "төмен жағалау" },
  { id: "durongar", nameKk: "Дүр Оңғар", nameRu: "Дур Онгар", district: "Қармақшы ауданы", lat: 45.33, lon: 64.38, riverKm: 805, capacityM3s: 1800, damWeak: false, population: 2200, evacKk: "Ауыл әкімдігі ғимараты (шартты)", evacRu: "Здание акимата села (условно)", livestockKk: "Батыс төбе (шартты)", note: "төмен жағалау" },
  { id: "iirkol", nameKk: "Иіркөл", nameRu: "Ииркол", district: "Қармақшы ауданы", lat: 45.4, lon: 64.25, riverKm: 815, capacityM3s: 1800, damWeak: false, population: 1700, evacKk: "Ауылдық клуб (шартты)", evacRu: "Сельский клуб (условно)", livestockKk: "Иіркөл төбесі (шартты)", note: "төмен жағалау" },
  { id: "karmakshy", nameKk: "Қармақшы", nameRu: "Кармакшы", district: "Қармақшы ауданы", lat: 45.45, lon: 64.17, riverKm: 825, capacityM3s: 1900, damWeak: false, population: 3500, evacKk: "№12 мектеп (шартты)", evacRu: "Школа №12 (условно)", livestockKk: "Солтүстік төбе (шартты)" },
  { id: "zhosaly", nameKk: "Жосалы", nameRu: "Жосалы", district: "Қармақшы ауданы", lat: 45.49, lon: 64.08, riverKm: 835, capacityM3s: 1900, damWeak: false, population: 20000, evacKk: "№1 мектеп (шартты эвакопункт)", evacRu: "Школа №1 (условный эвакопункт)", livestockKk: "Теміржол бойындағы төбе (шартты)" },
  { id: "abai", nameKk: "Абай", nameRu: "Абай", district: "Қазалы ауданы", lat: 45.7, lon: 62.45, riverKm: 1000, capacityM3s: 1600, damWeak: true, population: 2500, evacKk: "Ауылдық мектеп (шартты)", evacRu: "Сельская школа (условно)", livestockKk: "Шөлейт төбе (шартты)", note: "бөгет 3 жерден шайылған" },
  { id: "kazaly", nameKk: "Қазалы", nameRu: "Казалы", district: "Қазалы ауданы", lat: 45.76, lon: 62.1, riverKm: 1010, capacityM3s: 1700, damWeak: false, population: 8000, evacKk: "Қалалық мәдениет үйі (шартты)", evacRu: "Городской дом культуры (условно)", livestockKk: "Қазалы төбесі (шартты)" },
  { id: "aiteke", nameKk: "Әйтеке би", nameRu: "Айтеке би", district: "Қазалы ауданы", lat: 45.85, lon: 62.15, riverKm: 1020, capacityM3s: 1700, damWeak: false, population: 30000, evacKk: "Аудандық спорт кешені (шартты)", evacRu: "Районный спорткомплекс (условно)", livestockKk: "Солтүстік жайылым (шартты)" },
];

export type Post = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  riverKm: number;
  /** Уровень при сбросе 1000 м³/с, см (синтетика). */
  baseCm: number;
  /** Прирост уровня на каждые +100 м³/с сброса, см (синтетика). */
  kCmPer100: number;
  /** Опасный уровень, см. Казалинск — реальный (743), остальные условные. */
  dangerCm: number;
  dangerReal: boolean;
};

export const posts: Post[] = [
  { id: "tomenaryk", name: "Төменарық", lat: 44.05, lon: 66.95, riverKm: 400, baseCm: 420, kCmPer100: 4, dangerCm: 520, dangerReal: false },
  { id: "kyzylorda", name: "Қызылорда", lat: 44.84, lon: 65.5, riverKm: 570, baseCm: 480, kCmPer100: 5, dangerCm: 600, dangerReal: false },
  { id: "kazalinsk", name: "Қазалы (Казалинск)", lat: 45.76, lon: 62.12, riverKm: 1010, baseCm: 640, kCmPer100: 8, dangerCm: 743, dangerReal: true },
];

export type JamSite = { id: string; label: string; riverKm: number };

export const jamSites: JamSite[] = [
  { id: "none", label: "Кептеліс жоқ / Затора нет", riverKm: -1 },
  { id: "kalzhan", label: "Қалжан ахун маңы", riverKm: 612 },
  { id: "zhosaly", label: "Жосалы маңы", riverKm: 836 },
  { id: "kyzyltam", label: "Қызылтам маңы", riverKm: 791 },
  { id: "kazaly", label: "Қазалы маңы", riverKm: 1011 },
];

export const DISCHARGE = { min: 800, max: 2600, step: 50, normal: 1000, realMax: 2570 } as const;

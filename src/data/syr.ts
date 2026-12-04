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
  /** Эвакопункт на карте (синтетика: в стороне от реки). */
  evacLat: number;
  evacLon: number;
  /** Дорога, которую может размыть (синтетика) — маршрут эвакуации её обходит. */
  roadRiskKk: string;
  roadRiskRu: string;
  /** Домохозяйства с пожилыми/людьми с инвалидностью — приоритет для бригад (синтетика). */
  vulnerableHomes: number;
  objects: CriticalObject[];
};

export type CriticalObject = { type: "school" | "hospital" | "power" | "burial" | "water"; nameRu: string };

export const objectLabelKk: Record<CriticalObject["type"], string> = {
  school: "Мектеп",
  hospital: "Аурухана / ФАП",
  power: "ЭБЖ / қосалқы станция",
  burial: "Мал қорымы (күйдіргі) — экологиялық қауіп",
  water: "Су алу орны",
};

export const objectLabel: Record<CriticalObject["type"], string> = {
  school: "Школа",
  hospital: "Больница / ФАП",
  power: "ЛЭП / подстанция",
  burial: "Скотомогильник (сибирская язва) — экологический риск",
  water: "Водозабор",
};

export const villages: Village[] = [
  { id: "zhanakorgan", nameKk: "Жаңақорған", nameRu: "Жанакорган", district: "Жаңақорған ауданы", lat: 43.91, lon: 67.25, riverKm: 330, capacityM3s: 2500, damWeak: false, population: 22000, evacKk: "№1 мектеп (шартты)", evacRu: "Школа №1 (условно)", livestockKk: "Қаратөбе жайылымы (шартты)", evacLat: 43.95, evacLon: 67.25, roadRiskKk: "Жағалау көшесі", roadRiskRu: "Береговая улица", vulnerableHomes: 140, objects: [{ type: "hospital", nameRu: "Районная больница" }, { type: "school", nameRu: "Школа №1" }] },
  { id: "shieli", nameKk: "Шиелі", nameRu: "Шиели", district: "Шиелі ауданы", lat: 44.17, lon: 66.75, riverKm: 430, capacityM3s: 2400, damWeak: false, population: 28000, evacKk: "Аудандық мәдениет үйі (шартты)", evacRu: "Районный дом культуры (условно)", livestockKk: "Шиелі төбесі (шартты)", evacLat: 44.21, evacLon: 66.77, roadRiskKk: "Өзен бойы жолы", roadRiskRu: "Дорога вдоль реки", vulnerableHomes: 170, objects: [{ type: "hospital", nameRu: "Районная больница" }, { type: "power", nameRu: "Подстанция 35 кВ" }] },
  { id: "tasboget", nameKk: "Тасбөгет", nameRu: "Тасбогет", district: "Қызылорда қаласы", lat: 44.77, lon: 65.55, riverKm: 560, capacityM3s: 2100, damWeak: false, population: 15000, evacKk: "№65 мектеп (шартты)", evacRu: "Школа №65 (условно)", livestockKk: "Солтүстік жайылым (шартты)", note: "төмен жағалау", evacLat: 44.8, evacLon: 65.58, roadRiskKk: "Сыр жағалауы көшесі", roadRiskRu: "Улица Сыр жағалауы", vulnerableHomes: 120, objects: [{ type: "school", nameRu: "Школа №65" }, { type: "water", nameRu: "Водозабор Тасбогет" }] },
  { id: "kalzhan", nameKk: "Қалжан ахун", nameRu: "Калжан ахун", district: "Сырдария ауданы", lat: 44.9, lon: 65.3, riverKm: 610, capacityM3s: 2000, damWeak: true, population: 1800, evacKk: "Ауыл клубы (шартты)", evacRu: "Сельский клуб (условно)", livestockKk: "Шығыс төбе (шартты)", note: "29.01.2018 дамбу прорвало (заторы и шуга)", evacLat: 44.86, evacLon: 65.33, roadRiskKk: "Бөгет бойындағы жол", roadRiskRu: "Дорога по дамбе", vulnerableHomes: 35, objects: [{ type: "school", nameRu: "Сельская школа" }, { type: "burial", nameRu: "Скотомогильник у старого русла" }] },
  { id: "terenozek", nameKk: "Тереңөзек", nameRu: "Теренозек", district: "Сырдария ауданы", lat: 45.05, lon: 64.98, riverKm: 640, capacityM3s: 2100, damWeak: false, population: 12000, evacKk: "Аудандық спорт кешені (шартты)", evacRu: "Районный спорткомплекс (условно)", livestockKk: "Оңтүстік жайылым (шартты)", evacLat: 45.01, evacLon: 64.98, roadRiskKk: "Теміржол өткелі", roadRiskRu: "Ж/д переезд у реки", vulnerableHomes: 90, objects: [{ type: "hospital", nameRu: "Районная больница" }, { type: "power", nameRu: "ЛЭП 110 кВ через пойму" }] },
  { id: "zhalagash", nameKk: "Жалағаш", nameRu: "Жалагаш", district: "Жалағаш ауданы", lat: 45.08, lon: 64.67, riverKm: 700, capacityM3s: 2100, damWeak: false, population: 14000, evacKk: "№1 мектеп-гимназия (шартты)", evacRu: "Школа-гимназия №1 (условно)", livestockKk: "Жалағаш төбесі (шартты)", evacLat: 45.12, evacLon: 64.7, roadRiskKk: "Өзенге шығатын жол", roadRiskRu: "Съезд к реке", vulnerableHomes: 110, objects: [{ type: "hospital", nameRu: "Районная больница" }, { type: "school", nameRu: "Школа-гимназия №1" }] },
  { id: "kyzyltam", nameKk: "Қызылтам", nameRu: "Кызылтам", district: "Қармақшы ауданы", lat: 45.25, lon: 64.5, riverKm: 790, capacityM3s: 1800, damWeak: false, population: 1500, evacKk: "Ауылдық мектеп (шартты)", evacRu: "Сельская школа (условно)", livestockKk: "Құмды төбе (шартты)", note: "төмен жағалау", evacLat: 45.21, evacLon: 64.52, roadRiskKk: "Далдабай–Қызылтам жолы", roadRiskRu: "Дорога Далдабай–Кызылтам", vulnerableHomes: 30, objects: [{ type: "school", nameRu: "Сельская школа" }, { type: "burial", nameRu: "Скотомогильник у поймы" }] },
  { id: "durongar", nameKk: "Дүр Оңғар", nameRu: "Дур Онгар", district: "Қармақшы ауданы", lat: 45.33, lon: 64.38, riverKm: 805, capacityM3s: 1800, damWeak: false, population: 2200, evacKk: "Ауыл әкімдігі ғимараты (шартты)", evacRu: "Здание акимата села (условно)", livestockKk: "Батыс төбе (шартты)", note: "төмен жағалау", evacLat: 45.37, evacLon: 64.4, roadRiskKk: "Ауыл ішіндегі көпір", roadRiskRu: "Мост в селе", vulnerableHomes: 40, objects: [{ type: "school", nameRu: "Сельская школа" }, { type: "power", nameRu: "ЛЭП 10 кВ" }] },
  { id: "iirkol", nameKk: "Иіркөл", nameRu: "Ииркол", district: "Қармақшы ауданы", lat: 45.4, lon: 64.25, riverKm: 815, capacityM3s: 1800, damWeak: false, population: 1700, evacKk: "Ауылдық клуб (шартты)", evacRu: "Сельский клуб (условно)", livestockKk: "Иіркөл төбесі (шартты)", note: "төмен жағалау", evacLat: 45.44, evacLon: 64.23, roadRiskKk: "Жағалау жолы", roadRiskRu: "Береговая дорога", vulnerableHomes: 28, objects: [{ type: "school", nameRu: "Сельская школа" }] },
  { id: "karmakshy", nameKk: "Қармақшы", nameRu: "Кармакшы", district: "Қармақшы ауданы", lat: 45.45, lon: 64.17, riverKm: 825, capacityM3s: 1900, damWeak: false, population: 3500, evacKk: "№12 мектеп (шартты)", evacRu: "Школа №12 (условно)", livestockKk: "Солтүстік төбе (шартты)", evacLat: 45.48, evacLon: 64.21, roadRiskKk: "Арна бойындағы жол", roadRiskRu: "Дорога вдоль канала", vulnerableHomes: 60, objects: [{ type: "school", nameRu: "Школа №12" }, { type: "hospital", nameRu: "ФАП" }] },
  { id: "zhosaly", nameKk: "Жосалы", nameRu: "Жосалы", district: "Қармақшы ауданы", lat: 45.49, lon: 64.08, riverKm: 835, capacityM3s: 1900, damWeak: false, population: 20000, evacKk: "№1 мектеп (шартты эвакопункт)", evacRu: "Школа №1 (условный эвакопункт)", livestockKk: "Теміржол бойындағы төбе (шартты)", evacLat: 45.525, evacLon: 64.11, roadRiskKk: "Абай көшесінің жағалау бөлігі", roadRiskRu: "Прибрежная часть ул. Абая", vulnerableHomes: 260, objects: [{ type: "hospital", nameRu: "Районная больница" }, { type: "school", nameRu: "Школа №1" }, { type: "power", nameRu: "Подстанция Жосалы" }, { type: "burial", nameRu: "Скотомогильник к югу от реки" }] },
  { id: "abai", nameKk: "Абай", nameRu: "Абай", district: "Қазалы ауданы", lat: 45.7, lon: 62.45, riverKm: 1000, capacityM3s: 1600, damWeak: true, population: 2500, evacKk: "Ауылдық мектеп (шартты)", evacRu: "Сельская школа (условно)", livestockKk: "Шөлейт төбе (шартты)", note: "в прошлом дамбу размывало в 3 местах", evacLat: 45.74, evacLon: 62.48, roadRiskKk: "Бөгет бойындағы жол", roadRiskRu: "Дорога по дамбе", vulnerableHomes: 45, objects: [{ type: "school", nameRu: "Сельская школа" }, { type: "burial", nameRu: "Скотомогильник у дамбы" }] },
  { id: "kazaly", nameKk: "Қазалы", nameRu: "Казалы", district: "Қазалы ауданы", lat: 45.76, lon: 62.1, riverKm: 1010, capacityM3s: 1700, damWeak: false, population: 8000, evacKk: "Қалалық мәдениет үйі (шартты)", evacRu: "Городской дом культуры (условно)", livestockKk: "Қазалы төбесі (шартты)", evacLat: 45.795, evacLon: 62.07, roadRiskKk: "Өзенге жақын көше", roadRiskRu: "Улица у реки", vulnerableHomes: 95, objects: [{ type: "hospital", nameRu: "Больница" }, { type: "water", nameRu: "Водозабор Казалы" }] },
  { id: "aiteke", nameKk: "Әйтеке би", nameRu: "Айтеке би", district: "Қазалы ауданы", lat: 45.85, lon: 62.15, riverKm: 1020, capacityM3s: 1700, damWeak: false, population: 30000, evacKk: "Аудандық спорт кешені (шартты)", evacRu: "Районный спорткомплекс (условно)", livestockKk: "Солтүстік жайылым (шартты)", evacLat: 45.88, evacLon: 62.18, roadRiskKk: "Темір жол асты", roadRiskRu: "Проезд под ж/д", vulnerableHomes: 240, objects: [{ type: "hospital", nameRu: "Районная больница" }, { type: "school", nameRu: "Школа №5" }, { type: "power", nameRu: "Подстанция 110 кВ" }] },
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
  /** Виртуальный пост (IoT-датчик, который предлагаем поставить), а не станция Казгидромета. */
  virtual?: boolean;
};

// По течению сверху вниз — детектор аномалий сравнивает соседние посты.
export const posts: Post[] = [
  { id: "tomenaryk", name: "Төменарық", lat: 44.05, lon: 66.95, riverKm: 400, baseCm: 420, kCmPer100: 4, dangerCm: 520, dangerReal: false },
  { id: "kyzylorda", name: "Қызылорда", lat: 44.84, lon: 65.5, riverKm: 570, baseCm: 480, kCmPer100: 5, dangerCm: 600, dangerReal: false },
  { id: "zhalagash", name: "Жалағаш (IoT)", lat: 45.12, lon: 64.74, riverKm: 700, baseCm: 450, kCmPer100: 5, dangerCm: 560, dangerReal: false, virtual: true },
  { id: "karmakshy", name: "Қармақшы (IoT)", lat: 45.4, lon: 64.3, riverKm: 820, baseCm: 430, kCmPer100: 6, dangerCm: 540, dangerReal: false, virtual: true },
  { id: "zhosaly", name: "Жосалы төмен (IoT)", lat: 45.53, lon: 63.96, riverKm: 850, baseCm: 420, kCmPer100: 6, dangerCm: 530, dangerReal: false, virtual: true },
  { id: "kazalinsk", name: "Қазалы (Казалинск)", lat: 45.76, lon: 62.12, riverKm: 1010, baseCm: 640, kCmPer100: 8, dangerCm: 743, dangerReal: true },
];

/** label — по-казахски, labelRu — по-русски. */
export type JamSite = { id: string; label: string; labelRu: string; riverKm: number };

export const jamSites: JamSite[] = [
  { id: "none", label: "Кептеліс жоқ", labelRu: "Затора нет", riverKm: -1 },
  { id: "tasboget", label: "Тасбөгет маңы", labelRu: "у Тасбогета", riverKm: 561 },
  { id: "kalzhan", label: "Қалжан ахун маңы", labelRu: "у Калжан ахуна", riverKm: 612 },
  { id: "zhosaly", label: "Жосалы маңы", labelRu: "у Жосалы", riverKm: 836 },
  { id: "kyzyltam", label: "Қызылтам маңы", labelRu: "у Кызылтама", riverKm: 791 },
  { id: "kazaly", label: "Қазалы маңы", labelRu: "у Казалы", riverKm: 1011 },
];

export const DISCHARGE = { min: 800, max: 2600, step: 50, normal: 1000, realMax: 2570 } as const;
/** Заполнение Коксарайского контррегулятора, %: выше ~85% он уже не может забрать излишек сброса. */
export const KOKSARAI = { min: 40, max: 100, normal: 70 } as const;
/** Температура воздуха, °C: в окне оттепели (−2…+6) лёд вскрывается — ледоход и риск заторов. */
export const AIR_TEMP = { min: -25, max: 15, normal: -12 } as const;
/** Перепад температуры за 3 суток (похолодание), °C: резкое похолодание после оттепели — шуга и зажоры. */
export const TEMP_DROP = { min: 0, max: 20, normal: 2 } as const;
/** Температура в Шымкенте (верховья, бассейн Арыса), °C: тепло → таяние → приток Арыса ниже Шардары. */
export const SHYMKENT_TEMP = { min: -15, max: 20, normal: 0 } as const;

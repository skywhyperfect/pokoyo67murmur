// Анти-заторный маршрутизатор эвакуации. Если всем отправить один «лучший» маршрут, все выедут
// одновременно и встанут в пробку. Здесь село делится на кварталы (ближе к реке — раньше),
// и каждому кварталу выдаётся свой маршрут и своё окно выезда так, чтобы ни одна дорога
// не получала машин больше, чем пропускает. Жадная балансировка потоков, как у сетевых пакетов.
// Дороги, пропускная способность и деление на кварталы — условные (демо).
import type { Village } from "@/data/syr";

export type Wave = { zone: string; people: number; vehicles: number; route: string; startMin: number; endMin: number };
export type RoutePlan = {
  village: string;
  people: number;
  vehicles: number;
  routes: { name: string; capacity_pcu_per_hour: number; travel_min: number; zones: number }[];
  waves: Wave[];
  clearance_balanced_min: number;
  clearance_naive_min: number;
  avoid_road: string;
  fits_before_peak: boolean | null;
  note: string;
};

const NO_CAR_SHARE = 0.6; // как в расчёте ресурсов диспетчера
const PEOPLE_PER_CAR = 2.5;
const BUS_SEATS = 45;
const BUS_PCU = 2.5; // автобус занимает дорогу как 2,5 легковых
const NAIVE_CAPACITY_FACTOR = 0.5; // при одновременном выезде всех по одной дороге поток падает примерно вдвое (условно)
const STEP = 5; // окна округляем до 5 минут

const ceilTo = (x: number, step: number) => Math.ceil(x / step) * step;

function routesFor(v: Village) {
  // Три выезда к эвакопункту в обход опасной дороги (условно, одинаковая схема для всех сёл).
  return [
    { name: "главная дорога к эвакопункту", cap: 900, travel: 15 },
    { name: "объезд через трассу", cap: 600, travel: 25 },
    { name: `полевая дорога (не через «${v.roadRiskRu}»)`, cap: 300, travel: 35 },
  ];
}

export function planRoutes(v: Village, people: number, hoursToPeak: number | null): RoutePlan {
  const routes = routesFor(v);
  const nZones = Math.min(8, Math.max(3, Math.ceil(people / 400)));
  const cars = (people * (1 - NO_CAR_SHARE)) / PEOPLE_PER_CAR;
  const buses = (people * NO_CAR_SHARE) / BUS_SEATS;
  const pcuTotal = cars + buses * BUS_PCU;

  // Кварталы: 1 — у реки (выезжает первым). Чуть больше людей у реки — там плотнее частный сектор.
  const weights = Array.from({ length: nZones }, (_, i) => 1 + (nZones - i) * 0.08);
  const wSum = weights.reduce((s, w) => s + w, 0);

  const free = routes.map(() => 0); // минута, с которой дорога свободна
  const used = routes.map(() => 0);
  const waves: Wave[] = [];
  for (let i = 0; i < nZones; i++) {
    const share = weights[i] / wSum;
    const pcu = pcuTotal * share;
    // Выбираем дорогу, по которой этот квартал быстрее всех доберётся до эвакопункта.
    let best = 0;
    let bestFinish = Infinity;
    routes.forEach((r, k) => {
      const finish = free[k] + (pcu / r.cap) * 60 + r.travel;
      if (finish < bestFinish) {
        bestFinish = finish;
        best = k;
      }
    });
    const start = ceilTo(free[best], STEP);
    const end = ceilTo(start + (pcu / routes[best].cap) * 60, STEP);
    free[best] = end;
    used[best]++;
    waves.push({
      zone: i === 0 ? "Квартал 1 (у реки)" : i === nZones - 1 ? `Квартал ${i + 1} (дальний от реки)` : `Квартал ${i + 1}`,
      people: Math.round(people * share),
      vehicles: Math.round(cars * share + buses * share),
      route: routes[best].name,
      startMin: start,
      endMin: end,
    });
  }

  const balanced = Math.max(...waves.map((w) => w.endMin + routes.find((r) => r.name === w.route)!.travel));
  const naive = ceilTo((pcuTotal / (routes[0].cap * NAIVE_CAPACITY_FACTOR)) * 60 + routes[0].travel, STEP);
  return {
    village: v.nameRu,
    people,
    vehicles: Math.round(cars + buses),
    routes: routes.map((r, k) => ({ name: r.name, capacity_pcu_per_hour: r.cap, travel_min: r.travel, zones: used[k] })),
    waves,
    clearance_balanced_min: balanced,
    clearance_naive_min: Math.max(naive, balanced),
    avoid_road: v.roadRiskRu,
    fits_before_peak: hoursToPeak === null ? null : balanced <= Math.max(1, hoursToPeak - 2) * 60,
    note: "Дороги, пропускная способность и деление на кварталы условные (демо). «Без балансировки» — все выезжают сразу по главной дороге, поток падает вдвое.",
  };
}

/** «0:25» — минуты от команды на выезд. */
export const fmtMin = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;

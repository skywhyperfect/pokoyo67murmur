// Запасные ответы без ИИ: если все модели Gemini недоступны (429/503), демо не падает.
// Тексты собираются из тех же фактов правил — ничего не выдумываем. В интерфейсе помечаются.
import { jamSites } from "@/data/syr";
import { levelLabel, sanitizeScenario, zoneOf, type Scenario, type VillageRisk } from "@/lib/risk";

const kkZone = { red: "Қызыл аймақ", yellow: "Сары аймақ", green: "Жасыл аймақ", calm: "Жалған тыныштық — өзенге қайтпаңыз" } as const;
const ruZone = { red: "Красная зона", yellow: "Жёлтая зона", green: "Зелёная зона", calm: "Ложное затишье — не возвращайтесь к реке" } as const;

export function templateAlerts(targets: VillageRisk[]) {
  const peak = (h: number | null, kk: boolean) => {
    if (h === null) return "";
    const when = h < 48 ? (kk ? `~${h} сағаттан кейін` : `~${h} ч`) : kk ? `~${Math.round(h / 24)} күннен кейін` : `~${Math.round(h / 24)} сут`;
    return kk ? `Су шыңы ${when}.` : `Пик воды через ${when}.`;
  };
  const alerts = targets.map((t) => {
    const z = zoneOf(t.level, null, t.falseCalm).id as keyof typeof kkZone;
    const v = t.village;
    return {
      villageId: v.id,
      kk: `${kkZone[z]}: ${v.nameKk}. ${peak(t.hoursToPeak, true)} Малды: ${v.livestockKk}. Жылы орын, эвакопункт: ${v.evacKk}. ${v.roadRiskKk} арқылы жүрмеңіз. Құжат, дәрі, су алыңыз. Төтенше жағдайда: 112`,
      ru: `${ruZone[z]}: ${v.nameRu}. ${peak(t.hoursToPeak, false)} Скот: ${v.livestockKk}. Обогрев и эвакопункт: ${v.evacRu}. Не ехать через «${v.roadRiskRu}». Возьмите документы, лекарства, воду. Экстренно: 112`,
    };
  });
  const summary = targets.slice(0, 3).map((t, i) => {
    const objs = t.village.objects.map((o) => o.nameRu).join(", ");
    return `Приоритет №${i + 1}: ${t.village.nameRu} — ${levelLabel[t.level].ru.toLowerCase()} риск (${t.reasons[0] ?? "подъём воды"}). Объекты: ${objs}. Домов с уязвимыми жителями: ${t.village.vulnerableHomes}.`;
  });
  return { summary, alerts };
}

/** Простой разбор вводной без ИИ: числа и ключевые слова. */
export function parseWhatIf(text: string, cur: Scenario): { scenario: Scenario; changesRu: string[] } {
  const t = text.toLowerCase().replace(/−/g, "-");
  const next: Partial<Scenario> = {};
  const changes: string[] = [];
  const num = (re: RegExp) => {
    const m = t.match(re);
    return m ? Number(m[1].replace(",", ".")) : null;
  };
  // В JS \w не ловит кириллицу — буквы перечисляем явно.
  const L = "[а-яёәіңғүұқөһ]*";
  const plus = num(new RegExp(`(?:увелич${L}|подня${L}|добав${L})\\s*(?:сброс${L}\\s*)?(?:на\\s*)?(\\d{2,4})`)) ?? num(new RegExp(`(\\d{2,4})\\s*-?\\s*(?:ге|ке|қа|ға)?\\s*көбейт`)) ?? num(new RegExp(`сброс${L}\\s*\\+\\s*(\\d{2,4})`));
  const abs = num(new RegExp(`(?:сброс|тастау)${L}\\s*(?:до\\s*)?(\\d{3,4})`));
  if (plus !== null && /сброс|шардар|тастау/.test(t)) next.dischargeM3s = cur.dischargeM3s + plus;
  else if (abs !== null) next.dischargeM3s = abs;
  const shym = num(new RegExp(`шымкент${L}[^\\d+-]*([+-]?\\d{1,2})`));
  if (shym !== null) next.shymkentTempC = shym;
  const kok = num(new RegExp(`(?:коксара|көксара)${L}[^\\d]*(\\d{2,3})\\s*%`));
  if (kok !== null) next.koksaraiPct = kok;
  const cold = num(/(-?\d{1,2})\s*-?\s*(?:ке|ге|қа|ға)?\s*дейін[^.,]*суыт/) ?? num(new RegExp(`похолод${L}[^\\d-]*(-?\\d{1,2})`));
  if (cold !== null) {
    next.airTempC = -Math.abs(cold);
    // «после оттепели» — до похолодания было около +2 °C.
    const thawBefore = /оттепел|жылымық/i.test(text);
    next.tempDropC = Math.max(0, (thawBefore ? 2 : cur.airTempC) - next.airTempC);
  }
  if (/аномал|ледник|ливн|мұздық/.test(t)) next.climate = "anomaly";
  if (/почв[а-я]*\s*(пере)?насыщ|насыщ[а-я]*\s*почв|топырақ[а-яәіңғүұқөһ]*\s*қаны/.test(t)) next.soilSaturated = true;
  if (/затор[а-я]*\s*(убрал|нет)|кептеліс жоқ/.test(t)) next.jamSite = "none";
  else {
    const stems: Record<string, string> = { tasboget: "тасб[оө]гет", kalzhan: "калжан|қалжан", zhosaly: "жосал", kyzyltam: "кызылтам|қызылтам", kazaly: "казал|қазал" };
    for (const [id, re] of Object.entries(stems)) if (new RegExp(re).test(t)) next.jamSite = id;
  }
  const scenario = sanitizeScenario(next, cur);
  if (scenario.dischargeM3s !== cur.dischargeM3s) changes.push(`Сброс Шардары: ${scenario.dischargeM3s} м³/с`);
  if (scenario.shymkentTempC !== cur.shymkentTempC) changes.push(`Шымкент: ${scenario.shymkentTempC} °C`);
  if (scenario.koksaraiPct !== cur.koksaraiPct) changes.push(`Коксарай: ${scenario.koksaraiPct}%`);
  if (scenario.airTempC !== cur.airTempC) changes.push(`Воздух: ${scenario.airTempC} °C, похолодание ${scenario.tempDropC} °C`);
  if (scenario.climate !== cur.climate) changes.push("Климат: аномальный год");
  if (scenario.soilSaturated !== cur.soilSaturated) changes.push("Почва поймы насыщена");
  if (scenario.jamSite !== cur.jamSite) changes.push(`Затор: ${jamSites.find((j) => j.id === scenario.jamSite)?.labelRu}`);
  return { scenario, changesRu: changes };
}

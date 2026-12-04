// Telegram-бот @SyrSaqshysyBot: житель подписывается на своё село, получает оповещения штаба,
// спрашивает Тырну, шлёт SOS и фото — сигналы попадают в ту же ленту штаба, что и с сайта.
// Риск считают правила по последней обстановке, разосланной штабом (таблица bot_state).
import { randomUUID } from "node:crypto";
import { villages } from "@/data/syr";
import { assessPhoto } from "@/lib/photo";
import { limitedKey } from "@/lib/ratelimit";
import { defaultScenario, sanitizeScenario, type Scenario } from "@/lib/risk";
import { getServerSupabase } from "@/lib/supabase";
import { downloadFile, sendMessage, tg } from "@/lib/telegram";
import { askTyrna, factsAnswer, villageRisk } from "@/lib/tyrna";

export type Lang = "kk" | "ru";
type Sub = { village_id: string | null; lang: Lang };

// --- Хранилище ---------------------------------------------------------------

export async function getSub(chatId: number): Promise<Sub | null> {
  const db = getServerSupabase();
  if (!db) return null;
  const { data } = await db.from("tg_subscribers").select("village_id, lang").eq("chat_id", chatId).maybeSingle();
  return (data as Sub | null) ?? null;
}

async function saveSub(chatId: number, patch: Partial<Sub>) {
  const db = getServerSupabase();
  if (!db) return;
  const { error } = await db.from("tg_subscribers").upsert({ chat_id: chatId, ...patch, updated_at: new Date().toISOString() });
  if (error) console.error("tg_subscribers upsert", error.message);
}

async function deleteSub(chatId: number) {
  await getServerSupabase()?.from("tg_subscribers").delete().eq("chat_id", chatId);
}

/** Последняя обстановка от штаба; если штаб ещё ничего не рассылал — обычный режим реки. */
export async function getState(): Promise<{ scenario: Scenario; sentAt: string | null }> {
  const db = getServerSupabase();
  if (!db) return { scenario: defaultScenario, sentAt: null };
  const { data } = await db.from("bot_state").select("scenario, sent_at").eq("id", 1).maybeSingle();
  return data ? { scenario: sanitizeScenario(data.scenario), sentAt: data.sent_at as string } : { scenario: defaultScenario, sentAt: null };
}

export async function saveState(scenario: Scenario) {
  const { error } = (await getServerSupabase()?.from("bot_state").upsert({ id: 1, scenario, sent_at: new Date().toISOString() })) ?? {};
  if (error) console.error("bot_state upsert", error.message);
}

export async function addIncident(i: { source: "sos" | "safe" | "photo"; severity: "info" | "warn" | "danger"; villageId: string; title: string; detail: string }) {
  const v = villages.find((x) => x.id === i.villageId);
  const { error } = (await getServerSupabase()
    ?.from("incidents")
    .insert({ id: randomUUID(), source: i.source, severity: i.severity, village_id: i.villageId, title: i.title.slice(0, 200), detail: i.detail.slice(0, 600), lat: v?.lat ?? null, lon: v?.lon ?? null })) ?? {};
  if (error) console.error("incidents insert (bot)", error.message);
  return !error;
}

// --- Тексты и кнопки ---------------------------------------------------------

const BTN = {
  status: { kk: "📊 Жағдай", ru: "📊 Обстановка" },
  sos: { kk: "🆘 Көмек керек", ru: "🆘 Нужна помощь" },
  safe: { kk: "✅ Мен қауіпсізбін", ru: "✅ Я в безопасности" },
  village: { kk: "🏘 Ауылды ауыстыру", ru: "🏘 Сменить село" },
  home: { kk: "📍 Менің үйім қауіпте ме?", ru: "📍 Мой дом в опасности?" },
} as const;

const is = (text: string, b: { kk: string; ru: string }) => text === b.kk || text === b.ru;
const L = (lang: Lang, kk: string, ru: string) => (lang === "kk" ? kk : ru);
const vName = (id: string | null, lang: Lang) => {
  const v = villages.find((x) => x.id === id);
  return v ? (lang === "kk" ? v.nameKk : v.nameRu) : "";
};

const mainKeyboard = (lang: Lang) => ({
  keyboard: [
    [{ text: BTN.status[lang] }, { text: BTN.sos[lang] }],
    [{ text: BTN.home[lang], request_location: true }],
    [{ text: BTN.safe[lang] }, { text: BTN.village[lang] }],
  ],
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: L(lang, "Покойоға сұрақ жазыңыз…", "Задайте вопрос Покойо…"),
});

const villageKeyboard = (lang: Lang) => {
  const rows: { text: string; callback_data: string }[][] = [];
  villages.forEach((v, i) => {
    if (i % 2 === 0) rows.push([]);
    rows[rows.length - 1].push({ text: lang === "kk" ? v.nameKk : v.nameRu, callback_data: `v:${v.id}` });
  });
  rows.push([{ text: lang === "kk" ? "🇷🇺 Русский" : "🇰🇿 Қазақша", callback_data: `l:${lang === "kk" ? "ru" : "kk"}` }]);
  return { inline_keyboard: rows };
};

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString("ru-RU", { timeZone: "Asia/Qyzylorda", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export async function statusText(villageId: string, lang: Lang) {
  const { scenario, sentAt } = await getState();
  const vr = villageRisk(villageId, scenario);
  const when = sentAt
    ? L(lang, `Штабтың соңғы мәліметі: ${fmtTime(sentAt)}`, `Последние данные штаба: ${fmtTime(sentAt)}`)
    : L(lang, "Штаб әзірге ескерту жібермеді — өзен қалыпты режимде.", "Штаб пока не рассылал оповещений — река в обычном режиме.");
  return `📍 ${vName(villageId, lang)}\n\n${factsAnswer(vr, lang === "kk")}\n\n${when}`;
}

const askVillage = (chatId: number, lang: Lang) =>
  sendMessage(chatId, L(lang, "Қай ауылдасыз? Таңдаңыз — штаб ескертулерін осы ауыл бойынша жібереміз.", "В каком вы селе? Выберите — оповещения штаба будут приходить по этому селу."), {
    reply_markup: villageKeyboard(lang),
  });

const HELP = {
  kk: "Мен — Покойо, «Сыр Сақшысы» көмекшісі.\n\n• Штаб ескерту жіберсе — бірден осында келеді.\n• «📍 Менің үйім қауіпте ме?» — геолокация жіберіңіз: қауіп деңгейі, эвакопункт пен маршрут.\n• «📊 Жағдай» — ауылыңыздағы қауіп, эвакопункт, қай жолмен жүрмеу керек.\n• «🆘 Көмек керек» — сигнал ТЖ штабына барады.\n• Су, мұз не бөгет суретін жіберіңіз — ЖИ бағалап, штабқа береді.\n• Кез келген сұрақты жазыңыз — қазақша не орысша.\n\nӨмірге қауіп төнсе — бірден 112.\n/stop — жазылымнан шығу.",
  ru: "Я — Покойо, помощник «Сыр Сақшысы».\n\n• Если штаб разошлёт оповещение — оно сразу придёт сюда.\n• «📍 Мой дом в опасности?» — отправьте геолокацию: уровень риска, эвакопункт и маршрут.\n• «📊 Обстановка» — риск в вашем селе, эвакопункт, какую дорогу обходить.\n• «🆘 Нужна помощь» — сигнал уйдёт в штаб ДЧС.\n• Пришлите фото воды, льда или дамбы — ИИ оценит и передаст в штаб.\n• Задайте любой вопрос — по-казахски или по-русски.\n\nЕсли угроза жизни — сразу 112.\n/stop — отписаться.",
};

// --- Обработка обновлений ----------------------------------------------------

type TgUser = { language_code?: string };
type TgMessage = {
  chat: { id: number; type: string };
  from?: TgUser;
  text?: string;
  photo?: { file_id: string; width: number; height: number }[];
  location?: { latitude: number; longitude: number };
};
type TgCallback = { id: string; data?: string; from: TgUser; message?: { chat: { id: number } } };
export type TgUpdate = { message?: TgMessage; callback_query?: TgCallback };

const defaultLang = (u?: TgUser): Lang => (u?.language_code === "ru" ? "ru" : "kk");

export async function handleUpdate(u: TgUpdate) {
  if (u.callback_query) return handleCallback(u.callback_query);
  const m = u.message;
  if (!m || m.chat.type !== "private") return;
  const chatId = m.chat.id;

  if (limitedKey(`tg|${chatId}`, 15)) {
    if (!limitedKey(`tg-warn|${chatId}`, 1)) await sendMessage(chatId, "⏳ Бір минут күтіңіз / Подождите минуту.");
    return;
  }

  const sub = await getSub(chatId);
  const lang: Lang = sub?.lang ?? defaultLang(m.from);
  const villageId = sub?.village_id ?? null;
  const text = (m.text ?? "").trim();

  if (text.startsWith("/start")) {
    const payload = text.split(/\s+/)[1];
    const fromLink = villages.find((v) => v.id === payload);
    if (fromLink) {
      await saveSub(chatId, { village_id: fromLink.id, lang });
      await sendMessage(chatId, `${L(lang, "Сәлеметсіз бе! Сіз жазылдыңыз:", "Здравствуйте! Вы подписаны на село:")} ${vName(fromLink.id, lang)} ✅\n\n${HELP[lang]}`, { reply_markup: mainKeyboard(lang) });
      return sendMessage(chatId, await statusText(fromLink.id, lang));
    }
    await saveSub(chatId, { lang });
    await sendMessage(chatId, HELP[lang], { reply_markup: mainKeyboard(lang) });
    return villageId ? sendMessage(chatId, await statusText(villageId, lang)) : askVillage(chatId, lang);
  }
  if (text === "/stop") {
    await deleteSub(chatId);
    return sendMessage(chatId, L(lang, "Жазылым тоқтатылды, деректеріңіз өшірілді. Қайта қосылу: /start", "Подписка отменена, ваши данные удалены. Снова подписаться: /start"), {
      reply_markup: { remove_keyboard: true },
    });
  }
  if (text === "/help") return sendMessage(chatId, HELP[lang], { reply_markup: mainKeyboard(lang) });
  if (text === "/lang") {
    const next: Lang = lang === "kk" ? "ru" : "kk";
    await saveSub(chatId, { lang: next });
    return sendMessage(chatId, L(next, "Тіл: қазақша 🇰🇿", "Язык: русский 🇷🇺"), { reply_markup: mainKeyboard(next) });
  }
  if (text === "/village" || is(text, BTN.village)) return askVillage(chatId, lang);

  if (m.location) return handleLocation(chatId, m.location, lang);

  // Дальше всё про конкретное село.
  if (!villageId) return askVillage(chatId, lang);
  const v = villages.find((x) => x.id === villageId)!;

  if (text === "/status" || is(text, BTN.status)) return sendMessage(chatId, await statusText(villageId, lang), { reply_markup: mainKeyboard(lang) });

  if (text === "/sos" || is(text, BTN.sos)) {
    if (limitedKey(`tg-sos|${chatId}`, 3, 10 * 60_000)) {
      return sendMessage(chatId, L(lang, "Сигналыңыз штабта бар. Қауіп төнсе — 112-ге қоңырау шалыңыз.", "Ваш сигнал уже в штабе. Если угроза жизни — звоните 112."));
    }
    const ok = await addIncident({ source: "sos", severity: "danger", villageId, title: `${v.nameRu}: нужна помощь (Telegram)`, detail: "Житель нажал «Нужна помощь» в Telegram-боте" });
    return sendMessage(
      chatId,
      ok
        ? L(lang, `🆘 Сигнал ТЖ штабына жіберілді (${v.nameKk}). Қауіпсіз жерге шығыңыз, телефонды өшірмеңіз. Өмірге қауіп төнсе — 112.`, `🆘 Сигнал отправлен в штаб ДЧС (${v.nameRu}). Выйдите в безопасное место, не выключайте телефон. Если угроза жизни — 112.`)
        : L(lang, "Штабқа жіберу сәтсіз болды. Бірден 112-ге қоңырау шалыңыз.", "Не удалось отправить в штаб. Сразу звоните 112."),
    );
  }

  if (is(text, BTN.safe)) {
    if (!limitedKey(`tg-safe|${chatId}`, 2, 10 * 60_000)) {
      await addIncident({ source: "safe", severity: "info", villageId, title: `${v.nameRu}: житель в безопасности (Telegram)`, detail: "Житель отметился «Я в безопасности» в Telegram-боте" });
    }
    return sendMessage(chatId, L(lang, "✅ Рақмет! Штаб сіздің қауіпсіз екеніңізді біледі.", "✅ Спасибо! Штаб знает, что вы в безопасности."));
  }

  if (m.photo?.length) return handlePhoto(chatId, m.photo, villageId, lang);

  if (!text || text.startsWith("/")) return sendMessage(chatId, HELP[lang], { reply_markup: mainKeyboard(lang) });

  // Свободный вопрос — Тырна (ИИ) по фактам села.
  await tg("sendChatAction", { chat_id: chatId, action: "typing" });
  const { scenario } = await getState();
  const { text: answer } = await askTyrna([{ role: "user", content: text.slice(0, 1000) }], villageRisk(villageId, scenario), "\nПиши простым текстом, без Markdown.");
  return sendMessage(chatId, answer);
}

// --- «Менің үйім қауіпте ме?»: геолокация → ближайшее село → риск, эвакопункт, маршрут ---

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

async function handleLocation(chatId: number, loc: { latitude: number; longitude: number }, lang: Lang) {
  const me = { lat: loc.latitude, lon: loc.longitude };
  const [nearest] = villages.map((v) => ({ v, d: km(me, v) })).sort((a, b) => a.d - b.d);
  const v = nearest.v;
  // Дальше 40 км от сёл системы — честно говорим, что дом вне зоны мониторинга.
  if (nearest.d > 40) {
    return sendMessage(
      chatId,
      L(
        lang,
        `Сіз бақылаудағы ауылдардан алыссыз (ең жақыны — ${v.nameKk}, ~${Math.round(nearest.d)} км). Жүйе Сырдария бойындағы ${villages.length} ауылды бақылайды. Ауылды қолмен таңдауға болады.`,
        `Вы далеко от сёл под мониторингом (ближайшее — ${v.nameRu}, ~${Math.round(nearest.d)} км). Система следит за ${villages.length} сёлами вдоль Сырдарьи. Село можно выбрать вручную.`,
      ),
      { reply_markup: villageKeyboard(lang) },
    );
  }
  await saveSub(chatId, { village_id: v.id, lang });
  const evac = { lat: v.evacLat, lon: v.evacLon };
  const route = `https://www.google.com/maps/dir/?api=1&origin=${me.lat},${me.lon}&destination=${evac.lat},${evac.lon}&travelmode=driving`;
  const head = L(
    lang,
    `🏠 Сіздің үйіңіз ${v.nameKk} ауылына жақын (~${nearest.d.toFixed(1)} км). Осы ауылдың ескертулеріне жазылдыңыз ✅`,
    `🏠 Ваш дом рядом с селом ${v.nameRu} (~${nearest.d.toFixed(1)} км). Вы подписаны на оповещения этого села ✅`,
  );
  await sendMessage(chatId, `${head}\n\n${await statusText(v.id, lang)}`, { reply_markup: mainKeyboard(lang) });
  // Эвакопункт — точкой на карте прямо в Telegram, и маршрут до него в обход опасной дороги.
  await tg("sendVenue", {
    chat_id: chatId,
    latitude: evac.lat,
    longitude: evac.lon,
    title: L(lang, `Эвакопункт: ${v.evacKk}`, `Эвакопункт: ${v.evacRu}`),
    address: `${v.nameRu}, ~${km(me, evac).toFixed(1)} км`,
  });
  return sendMessage(
    chatId,
    L(lang, `🧭 Эвакопунктқа маршрут: ${route}\n⚠️ ${v.roadRiskKk} арқылы жүрмеңіз — суды шайып кетуі мүмкін.`, `🧭 Маршрут до эвакопункта: ${route}\n⚠️ Не ездите через «${v.roadRiskRu}» — её может размыть.`),
  );
}

async function handlePhoto(chatId: number, photo: NonNullable<TgMessage["photo"]>, villageId: string, lang: Lang) {
  if (limitedKey(`tg-photo|${chatId}`, 4, 10 * 60_000)) {
    return sendMessage(chatId, L(lang, "Суреттер тым көп. Бірнеше минуттан кейін жіберіңіз.", "Слишком много фото. Пришлите через несколько минут."));
  }
  await tg("sendChatAction", { chat_id: chatId, action: "typing" });
  // Самый крупный вариант не больше ~1280 px — хватает для оценки и укладывается в лимиты.
  const best = [...photo].filter((p) => Math.max(p.width, p.height) <= 1280).pop() ?? photo[0];
  const image = await downloadFile(best.file_id);
  if (!image) return sendMessage(chatId, L(lang, "Суретті жүктей алмадым. Қайта жіберіңіз.", "Не удалось загрузить фото. Пришлите ещё раз."));
  try {
    const r = await assessPhoto(image, "image/jpeg", villageId);
    const v = villages.find((x) => x.id === villageId)!;
    if (r.relevant) {
      await addIncident({
        source: "photo",
        villageId,
        severity: r.severity >= 4 ? "danger" : r.severity >= 3 ? "warn" : "info",
        title: `${v.nameRu}: фото жителя (Telegram), опасность ${r.severity}/5`,
        detail: r.summaryRu,
      });
    }
    return sendMessage(
      chatId,
      r.relevant
        ? L(lang, `📷 ЖИ бағасы: қауіп ${r.severity}/5. Сигнал штабқа жіберілді.\n\n${r.adviceKk}`, `📷 Оценка ИИ: опасность ${r.severity}/5. Сигнал передан в штаб.\n\n${r.adviceRu}`)
        : L(lang, `📷 Суретте су тасқынына қатысты белгі көрінбейді.\n\n${r.adviceKk}`, `📷 На фото не видно признаков паводка.\n\n${r.adviceRu}`),
    );
  } catch (err) {
    console.error("bot photo:", err instanceof Error ? err.message : err);
    return sendMessage(chatId, L(lang, "ЖИ қазір қолжетімсіз. Қауіп болса — «🆘 Көмек керек» не 112.", "ИИ сейчас недоступен. Если опасно — «🆘 Нужна помощь» или 112."));
  }
}

async function handleCallback(q: TgCallback) {
  const chatId = q.message?.chat.id;
  if (!chatId || !q.data) return tg("answerCallbackQuery", { callback_query_id: q.id });
  const sub = await getSub(chatId);
  let lang: Lang = sub?.lang ?? defaultLang(q.from);

  if (q.data.startsWith("l:")) {
    lang = q.data === "l:ru" ? "ru" : "kk";
    await saveSub(chatId, { lang });
    await tg("answerCallbackQuery", { callback_query_id: q.id });
    await sendMessage(chatId, L(lang, "Тіл: қазақша 🇰🇿", "Язык: русский 🇷🇺"), { reply_markup: mainKeyboard(lang) });
    return askVillage(chatId, lang);
  }

  const v = villages.find((x) => `v:${x.id}` === q.data);
  if (!v) return tg("answerCallbackQuery", { callback_query_id: q.id });
  await saveSub(chatId, { village_id: v.id, lang });
  await tg("answerCallbackQuery", { callback_query_id: q.id, text: `✅ ${vName(v.id, lang)}` });
  await sendMessage(chatId, `${L(lang, "Жазылдыңыз:", "Вы подписаны на село:")} ${vName(v.id, lang)} ✅`, { reply_markup: mainKeyboard(lang) });
  return sendMessage(chatId, await statusText(v.id, lang));
}

// Ссылка «Отправить в WhatsApp»: открывает WhatsApp с готовым текстом оповещения,
// человек выбирает контакт или группу села. Без API и регистрации — работает на любом телефоне.
// В текст добавляем подписку на Telegram-бота, чтобы соседи получали следующие оповещения сами.
export function waShareLink(villageName: string, villageId: string, alertText: string, lang: "kk" | "ru", urgent = true) {
  const sub = lang === "kk" ? "Ескертулерге жазылу (Telegram):" : "Подписаться на оповещения (Telegram):";
  const text = `${urgent ? "🚨" : "📍"} Сыр Сақшысы — ${villageName}\n\n${alertText}\n\n${sub} https://t.me/SyrSaqshysyBot?start=${villageId}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Подписка на WhatsApp-бота: ссылка wa.me на номер бота с командой «START <село>». Пусто, если номер не задан. */
const WA_BOT = (process.env.NEXT_PUBLIC_WA_NUMBER ?? "").replace(/\D/g, "");
export const waSubscribeLink = (villageId: string) => (WA_BOT ? `https://wa.me/${WA_BOT}?text=${encodeURIComponent(`START ${villageId}`)}` : "");

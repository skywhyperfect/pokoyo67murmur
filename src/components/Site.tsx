"use client";

import { site } from "@/config/site";
import { LangProvider, useLang } from "@/lib/i18n";
import { App } from "./App";
import { Tyrna } from "./Tyrna";

function LangSwitch() {
  const { lang, setLang } = useLang();
  return (
    <div className="lang" role="group" aria-label="Тіл / Язык">
      <button type="button" aria-pressed={lang === "kk"} onClick={() => setLang("kk")} lang="kk">
        Қазақша
      </button>
      <button type="button" aria-pressed={lang === "ru"} onClick={() => setLang("ru")} lang="ru">
        Русский
      </button>
    </div>
  );
}

function Page() {
  const { lang, t } = useLang();
  return (
    <>
      <header className="topbar">
        <span className="wordmark">
          <Tyrna size={44} />
          <span>
            {site.product}
            <small>{t("Сырдария тасқынынан ерте ескерту", "Раннее оповещение о паводках")}</small>
          </span>
        </span>
        <LangSwitch />
      </header>

      <main>
        <section className="hero">
          <h1>{site.headline[lang]}</h1>
          <p className="lede">{site.description[lang]}</p>
        </section>
        <App />
      </main>

      <section className="made" aria-labelledby="made-title">
        <h2 id="made-title">{t("Не дайын алынды, ЖИ не істейді, біз не жасадық", "Что взято готовым, что делает ИИ, что сделали мы")}</h2>
        <div className="made-grid">
          <div>
            <h3>{t("Дайын алынды", "Взято готовым")}</h3>
            <p>
              {t(
                "Next.js, Tailwind CSS, Gemini API, Leaflet және OpenStreetMap картасы, NASA HLS спутник суреттері, Supabase (дерекқор, нақты уақыт), Vercel хостингі. Кодты Claude Code ЖИ-көмекшісімен жаздық.",
                "Next.js, Tailwind CSS, Gemini API, Leaflet и карта OpenStreetMap, спутниковые снимки NASA HLS, Supabase (база и реальное время), хостинг Vercel. Код писали с ИИ-ассистентом Claude Code.",
              )}
            </p>
          </div>
          <div>
            <h3>{t("ЖИ (Gemini) не істейді", "Что делает ИИ (Gemini)")}</h3>
            <ul>
              <li>{t("Спутник суретін жазғы арнамен салыстырып, кептеліс пен тасқынды іздейді", "Сравнивает спутниковый снимок с летним руслом и ищет затор или разлив")}</li>
              <li>{t("Сөзбен жазылған жағдайды модель параметрлеріне айналдырады", "Превращает вводную словами в параметры модели")}</li>
              <li>{t("Штабқа шолу мен ауылдарға қазақша/орысша ескерту жазады", "Пишет сводку штабу и оповещения сёлам на казахском и русском")}</li>
              <li>{t("Тұрғынның фотосын бағалайды", "Оценивает фото жителя")}</li>
              <li>{t("Тұрғынға өз ауылының деректерімен жауап береді", "Отвечает жителю по данным его села")}</li>
            </ul>
          </div>
          <div>
            <h3>{t("Хакатонда өзіміз жасадық", "Сделали сами на хакатоне")}</h3>
            <p>
              {t(
                "Қауіп моделі (R формуласы, толқынның жету уақыты, мұз индексі, Арыс пен Көксарай ағыны), көрші бекеттер арқылы кептеліс детекторы, үш интерфейс, ЖИ-сіз қосалқы режим, SOS сигналдарының ортақ таспасы.",
                "Модель риска (формула R, время добегания волны, ледовый индекс, приток Арыса и Коксарая), детектор затора по соседним постам, три интерфейса, запасной режим без ИИ, общая лента SOS-сигналов.",
              )}
            </p>
          </div>
        </div>
        <p className="made-note">
          {t(
            "ЖИ қай жер қауіпті екенін шешпейді: қауіп деңгейін серверде ашық ережелер есептейді. Нақты деректер: ауылдар, бекеттер, Қазалы шегі 743 см, Шардара тастауы 800–2570 м³/с, 2018 және 2025 оқиғалары, спутник суреттері. Қалғаны — «демо-деректер» белгісі бар синтетика. Жеке деректер жоқ.",
            "ИИ не решает, где опасно: уровень риска считают открытые правила на сервере. Реальные данные: сёла, посты, порог Казалинска 743 см, сбросы Шардары 800–2570 м³/с, события 2018 и 2025 годов, спутниковые снимки. Остальное — синтетика с меткой «демо-данные». Персональных данных нет.",
          )}
        </p>
      </section>
      <footer className="footer">
        <div>
          <h2>{t("Немен жасалған", "Сделано с помощью")}</h2>
          <ul className="stack">
            {site.stack.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
        <p className="credit">
          {t("Команда", "Команда")} {site.team}. INNOFEST Kyzylorda 2026, AI Software.{" "}
          {t("Спутник суреттері: NASA HLS (Landsat, Sentinel-2). Карта: © OpenStreetMap.", "Спутниковые снимки: NASA HLS (Landsat, Sentinel-2). Карта: © OpenStreetMap.")}
        </p>
      </footer>
    </>
  );
}

export function Site() {
  return (
    <LangProvider>
      <Page />
    </LangProvider>
  );
}

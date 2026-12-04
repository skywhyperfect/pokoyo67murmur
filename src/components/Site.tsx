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

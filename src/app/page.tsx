import { App } from "@/components/App";
import { Tyrna } from "@/components/Tyrna";
import { site } from "@/config/site";

export default function Home() {
  return (
    <>
      <header className="topbar">
        <span className="wordmark">
          <Tyrna size={40} />
          {site.product}
        </span>
        <span className="team">команда {site.team}</span>
      </header>

      <main>
        <section className="hero hero-compact">
          <h1>{site.headline}</h1>
          <p className="lede">{site.description}</p>
        </section>

        <App />
      </main>

      <footer className="footer">
        <div>
          <h2>Сделано с помощью</h2>
          <ul className="stack">
            {site.stack.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <p className="credit">
          INNOFEST Kyzylorda 2026 · AI Software · Спутниковые снимки: NASA HLS (Landsat, Sentinel-2) · Карта: © OpenStreetMap
        </p>
      </footer>
    </>
  );
}

import { Chat } from "@/components/Chat";
import { FloodApp } from "@/components/FloodApp";
import { site } from "@/config/site";
import { Tyrna } from "@/components/Tyrna";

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

        <FloodApp />

        <section className="resident" aria-labelledby="resident-title">
          <h2 id="resident-title">Тұрғынға / Жителю</h2>
          <Chat />
        </section>

        <section className="steps" aria-labelledby="how">
          <h2 id="how">Как это работает</h2>
          <ol>
            {site.steps.map((s) => (
              <li key={s.title}>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>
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
        <p className="credit">INNOFEST Kyzylorda 2026, трек AI Software Development</p>
      </footer>
    </>
  );
}

"use client";

import { useState } from "react";
import type { DispatchResponse } from "@/lib/dispatcher";
import { useLang } from "@/lib/i18n";
import type { Scenario } from "@/lib/risk";

const toolLabel: Record<string, { kk: string; ru: string }> = {
  get_situation: { kk: "Гидрологиялық жағдай", ru: "Гидрологическая обстановка" },
  get_village_risks: { kk: "Ауылдардың қаупі", ru: "Риск сёл" },
  get_incidents: { kk: "Тұрғын сигналдары (SOS, фото)", ru: "Сигналы жителей (SOS, фото)" },
  estimate_resources: { kk: "Ресурс есебі", ru: "Расчёт ресурсов" },
  simulate_scenario: { kk: "«Егер…» модельдеу", ru: "Моделирование «что если»" },
  plan_evacuation_routes: { kk: "Кептеліссіз шығу жоспары", ru: "Маршруты выезда без пробок" },
};

const examples = {
  kk: ["Қай ауылдан бастау керек, қанша автобус пен қайық керек?", "Шардара тастауды 2500-ге көтерсе, кімді қосамыз?", "SOS сигналдарын ескеріп бригадаларды қалай бөлеміз?", "Жосалыдан кептеліссіз қалай шығарамыз?"],
  ru: ["Кого эвакуировать первым и сколько нужно автобусов и лодок?", "Что если Шардара поднимет сброс до 2500? Кого добавить?", "Как распределить бригады с учётом SOS от жителей?", "Как вывезти Жосалы без пробок: какой квартал когда и куда?"],
};

/** ИИ-диспетчер: агент сам запрашивает данные функциями и собирает план для штаба. */
export function Dispatcher({ scenario }: { scenario: Scenario }) {
  const { lang, t } = useLang();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DispatchResponse | null>(null);

  async function run(q: string) {
    if (!q.trim() || busy) return;
    setText(q);
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/dispatcher", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, scenario }),
      });
      setResult((await res.json()) as DispatchResponse);
    } catch {
      setResult({ answer: "", trace: [], ai: false, error: t("Сервермен байланыс жоқ.", "Нет связи с сервером.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card dispatcher">
      <div className="dispatcher-head">
        <h3>{t("ЖИ-диспетчер", "ИИ-диспетчер")}</h3>
        <p className="muted">
          {t(
            "ЖИ-агент өзі деректерді сұрайды: ауылдар қаупі, SOS, ресурс есебі, «егер…» модельдеу — және штабқа әрекет жоспарын береді.",
            "ИИ-агент сам запрашивает данные: риск сёл, SOS, расчёт ресурсов, моделирование «что если» — и выдаёт штабу план действий.",
          )}
        </p>
      </div>
      <form
        className="whatif-form"
        onSubmit={(e) => {
          e.preventDefault();
          run(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("Диспетчерге сұрақ…", "Вопрос диспетчеру…")}
          aria-label={t("Диспетчерге сұрақ", "Вопрос ИИ-диспетчеру")}
        />
        <button type="submit" className="cta" disabled={busy || !text.trim()}>
          {busy ? t("Жоспарлап жатыр…", "Планирует…") : t("Жоспар құру", "Составить план")}
        </button>
      </form>
      <div className="whatif-examples">
        {examples[lang].map((ex) => (
          <button key={ex} type="button" onClick={() => run(ex)} disabled={busy}>
            {ex}
          </button>
        ))}
      </div>

      {busy && <p className="dispatcher-wait" role="status">{t("Агент деректерді сұрап жатыр…", "Агент запрашивает данные…")}</p>}
      {result && (
        <div className="dispatcher-result" aria-live="polite">
          {result.trace.length > 0 && (
            <ol className="dispatcher-trace" aria-label={t("ЖИ шақырған функциялар", "Какие функции вызвал ИИ")}>
              {result.trace.map((s, i) => (
                <li key={i}>
                  <code>{s.tool}</code>
                  <span>{toolLabel[s.tool]?.[lang] ?? s.tool}</span>
                  <small>{s.note}</small>
                </li>
              ))}
            </ol>
          )}
          {result.error ? <p className="bubble bubble-error">{result.error}</p> : <p className="dispatcher-answer">{result.answer}</p>}
          <p className="ai-note">
            {t(
              "Сандарды жүйе функциялары ережелермен есептейді, ЖИ тек оларды сұрап, жоспарға жинайды. Нормативтер шартты.",
              "Цифры считают функции системы по правилам, ИИ только запрашивает их и собирает план. Нормативы условные.",
            )}
          </p>
        </div>
      )}
    </div>
  );
}

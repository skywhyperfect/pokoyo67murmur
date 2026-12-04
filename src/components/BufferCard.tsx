"use client";

import { useState } from "react";
import type { BufferResponse } from "@/lib/buffer";
import { useLang } from "@/lib/i18n";
import { scenarioKey, type Scenario } from "@/lib/risk";

export type BufferState = (BufferResponse & { forKey: string }) | null;

const examples = {
  kk: ["№2 массивке тимеңіз — шлюз жөндеуде", "Тек бос чектер, күздік егінге тимеңіз"],
  ru: ["Массив №2 не трогать — там ремонт шлюза", "Только свободные чеки, озимые не трогать"],
};

/** «Буфер рисовых чеков»: правила подбирают массивы и считают эффект, ИИ разбирает ограничения и пишет обоснование. */
export function BufferCard({ scenario, buffer, setBuffer }: { scenario: Scenario; buffer: BufferState; setBuffer: (b: BufferState) => void }) {
  const { lang, t } = useLang();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const key = scenarioKey(scenario);
  const stale = buffer !== null && buffer.forKey !== key;

  async function run(constraint: string) {
    if (busy) return;
    setText(constraint);
    setBusy(true);
    try {
      const res = await fetch("/api/buffer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario, constraint }),
      });
      const data = (await res.json()) as BufferResponse;
      setBuffer({ ...data, forKey: key });
    } catch {
      setBuffer(null);
    } finally {
      setBusy(false);
    }
  }

  const b = buffer;
  const fmt = (n: number) => n.toLocaleString("ru-RU");
  return (
    <div className="card buffer">
      <div className="dispatcher-head">
        <h3>{t("Күріш чектері буфері", "Буфер рисовых чеков")}</h3>
        <p className="muted">
          {t(
            "Қыста күріш чектерінің көбі бос. Су шыңының бір бөлігін уақытша бос чектерге бұрып, төмендегі ауылдарды қорғауға болады.",
            "Зимой большая часть рисовых чеков свободна. Часть пика можно временно завести в свободные чеки выше опасного участка и защитить сёла ниже по течению.",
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
          placeholder={t("Шектеу (міндетті емес): «№2 массивке тимеңіз…»", "Ограничение (необязательно): «Массив №2 не трогать…»")}
          aria-label={t("Штаб шектеуі", "Ограничение штаба")}
        />
        <button type="submit" className="cta" disabled={busy}>
          {busy ? t("Есептеп жатыр…", "Считаем…") : t("Буферді есептеу", "Рассчитать буфер")}
        </button>
      </form>
      <div className="whatif-examples">
        {examples[lang].map((ex) => (
          <button key={ex} type="button" onClick={() => run(ex)} disabled={busy}>
            {ex}
          </button>
        ))}
      </div>

      {b && (
        <div className={`buffer-result${stale ? " alerts-stale" : ""}`} aria-live="polite">
          {stale && <p className="alerts-note">{t("Сценарий өзгерді — буферді қайта есептеңіз.", "Сценарий изменился — пересчитайте буфер.")}</p>}
          {b.constraint?.noteRu && <p className="whatif-changes-note">🧠 {b.constraint.noteRu}</p>}
          {b.target && b.selected.length > 0 && (
            <>
              <dl className="buffer-kpis">
                <div>
                  <dt>{t("Шыңды кесу", "Срез пика")}</dt>
                  <dd>−{b.totalCut} м³/с</dd>
                </div>
                <div>
                  <dt>{t("Чектерге су", "Принято в чеки")}</dt>
                  <dd>{(b.volumeK / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} {t("млн м³", "млн м³")}</dd>
                </div>
                <div>
                  <dt>{t("Қауіп төмендеді", "Снизили риск")}</dt>
                  <dd>
                    {b.changed.length} {t("ауыл", "сёл")}
                  </dd>
                </div>
                <div>
                  <dt>{t("Шешім құны (шартты)", "Цена решения (усл.)")}</dt>
                  <dd>{fmt(b.costMln)} {t("млн ₸", "млн ₸")}</dd>
                </div>
              </dl>
              <p className="buffer-ba">
                <strong>{lang === "kk" ? b.target.nameKk : b.target.nameRu}:</strong> {b.before.level.toLowerCase()} → <strong>{b.after.level.toLowerCase()}</strong>
                {" · "}
                {t("шығын", "расход")} {fmt(b.before.flow)} → {fmt(b.after.flow)} м³/с
                {b.before.postName && b.before.postCm !== undefined && b.after.postCm !== undefined && (
                  <>
                    {" · "}
                    {t("бекет", "пост")} {b.before.postName}: {b.before.postCm} → {b.after.postCm} {t("см", "см")} ({t("қауіпті", "опасная")} {b.before.postDangerCm})
                  </>
                )}
              </p>
              <ul className="buffer-picks">
                {b.selected.map((p) => (
                  <li key={p.id}>
                    <span className="buffer-no">№{p.no}</span>
                    <span>{lang === "kk" ? p.nameKk : p.nameRu}</span>
                    <small>
                      {p.status} · −{p.cutM3s} м³/с · {fmt(p.volumeK)} {t("мың м³", "тыс. м³")}
                    </small>
                  </li>
                ))}
              </ul>
              {b.changed.length > 0 && (
                <ul className="whatif-changes">
                  {b.changed.map((c) => (
                    <li key={c.nameRu}>
                      {lang === "kk" ? c.nameKk : c.nameRu}: {c.from.toLowerCase()} → {c.to.toLowerCase()}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <p className="dispatcher-answer">{b.rationale}</p>
          {b.checklist.length > 0 && (
            <div>
              <h4 className="buffer-h">{t("Кезекшіге чек-лист", "Чек-лист для дежурного")}</h4>
              <ol className="buffer-list">
                {b.checklist.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ol>
            </div>
          )}
          {b.risks.length > 0 && (
            <div>
              <h4 className="buffer-h">{t("Қалған тәуекелдер", "Остающиеся риски")}</h4>
              <ul className="buffer-list">
                {b.risks.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}
          {b.skipped.length > 0 && (
            <p className="ai-note">
              {t("Алынбады", "Не взяты")}: {b.skipped.map((s) => `№${s.no} — ${s.reason}`).join("; ")}.
            </p>
          )}
          <p className="ai-note">
            {t(
              "Массивтерді және әсерді ережелер есептейді (тәуекел моделі + бұрулар), ЖИ шектеуді түсініп, негіздеме жазады. Чектер параметрлері шартты. Шлюзді ашу туралы шешім — пайдаланушылар мен ТЖД.",
              "Массивы и эффект считают правила (модель риска с отводами), ИИ понимает ограничение и пишет обоснование. Параметры чеков условные. Решение об открытии шлюзов — за эксплуатантами и ДЧС.",
            )}
            {!b.ai && t(" (Gemini қолжетімсіз — мәтін үлгімен.)", " (Gemini недоступен — текст по шаблону.)")}
          </p>
        </div>
      )}
    </div>
  );
}

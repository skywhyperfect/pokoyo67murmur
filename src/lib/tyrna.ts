// Тырна — ответы жителю по фактам его села. Общая логика для чата на сайте и Telegram-бота.
import { ThinkingLevel } from "@google/genai";
import { site } from "@/config/site";
import { villages } from "@/data/syr";
import { getAi, hedged } from "@/lib/gemini";
import { computeRisk, levelLabel, zoneOf, type Scenario } from "@/lib/risk";

export type ChatMessage = { role: "user" | "assistant"; content: string };

export const isKk = (text: string) => /[әіңғүұқөһ]/i.test(text);

/** Факты о селе жителя — сервер считает риск сам, ИИ получает их готовыми. */
export function villageRisk(villageId: unknown, scenario: Scenario) {
  const v = villages.find((x) => x.id === villageId);
  if (!v) return null;
  return { v, r: computeRisk(scenario).villages.find((x) => x.village.id === v.id)! };
}
export type VillageFacts = ReturnType<typeof villageRisk>;

/** Ответ без ИИ — из тех же фактов. */
export function factsAnswer(vr: VillageFacts, kk: boolean) {
  if (!vr) return kk ? "Қауіп төнсе — 112-ге қоңырау шалыңыз." : "Если грозит опасность — звоните 112.";
  const { v, r } = vr;
  const peak = r.hoursToPeak === null ? null : r.hoursToPeak < 48 ? `~${r.hoursToPeak} ${kk ? "сағатта" : "ч"}` : `~${Math.round(r.hoursToPeak / 24)} ${kk ? "күнде" : "дн."}`;
  const z = zoneOf(r.level, r.hoursToPeak, r.falseCalm);
  return kk
    ? `${z.kk}. ${peak ? `Су шыңы ${peak} күтіледі. ` : ""}Эвакопункт: ${v.evacKk}. Малды ${v.livestockKk} жаққа айдаңыз. ${v.roadRiskKk} арқылы жүрмеңіз. Құжат, дәрі, су, телефон алыңыз. Қауіп төнсе — 112 және «Көмек керек» батырмасы.`
    : `${z.ru}. ${peak ? `Пик воды ожидается через ${peak}. ` : ""}Эвакопункт: ${v.evacRu}. Скот перегоните: ${v.livestockKk}. Не ездите через: ${v.roadRiskRu}. Возьмите документы, лекарства, воду, телефон. Если грозит опасность — 112 и кнопка «Нужна помощь».`;
}

export function fallbackAnswer(vr: VillageFacts, question: string) {
  const kk = isKk(question);
  if (!vr) return factsAnswer(vr, kk);
  return `${factsAnswer(vr, kk)}\n\n${kk ? "(Gemini қолжетімсіз — жауап жүйе деректерінен жиналды.)" : "(Gemini недоступен — ответ собран из данных системы.)"}`;
}

function villageFacts(vr: VillageFacts) {
  if (!vr) return "";
  const { v, r } = vr;
  return `
ФАКТЫ О СЕЛЕ ЖИТЕЛЯ (посчитаны правилами системы, не меняй и не выдумывай других):
- Село: ${v.nameKk} (${v.district})
- Уровень риска: ${levelLabel[r.level].kk} / ${levelLabel[r.level].ru}; ${zoneOf(r.level, r.hoursToPeak, r.falseCalm).kk} / ${zoneOf(r.level, r.hoursToPeak, r.falseCalm).ru}
- Пик воды (су шыңы) через: ${r.hoursToPeak === null ? "угрозы нет" : `~${r.hoursToPeak} ч`}
- Причины: ${r.reasons.length ? r.reasons.join("; ") : "нет"}
- Эвакопункт: ${v.evacKk} / ${v.evacRu}
- Скот перегонять: ${v.livestockKk}
- Не ехать через (может размыть): ${v.roadRiskKk} / ${v.roadRiskRu}
- Экстренный номер: 112`;
}

/**
 * Ответ Тырны. Язык ответа = язык вопроса (казахские буквы → казахский).
 * Страховка от перегрузки бесплатных моделей: если основная молчит 3 с — параллельно запасная;
 * если за 12 с нет никакого ответа — отвечаем по фактам села без ИИ.
 */
export async function askTyrna(messages: ChatMessage[], vr: VillageFacts, extraRules = ""): Promise<{ text: string; ai: boolean }> {
  const lastQuestion = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const ai = getAi();
  if (!ai) return { text: fallbackAnswer(vr, lastQuestion), ai: false };

  const contents = messages.slice(-20).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const replyKk = isKk(lastQuestion);

  try {
    const text = await hedged((model, signal) =>
      ai.models
        .generateContent({
          model,
          contents,
          config: {
            systemInstruction: `${site.systemPrompt}${villageFacts(vr)}\nОтвечай ТОЛЬКО на ${replyKk ? "казахском" : "русском"} языке (на нём задан вопрос). Ответ — не больше 5 коротких предложений.${extraRules}`,
            maxOutputTokens: 700,
            // Без долгих «размышлений» — житель ждёт ответ за секунды.
            ...(model.includes("3.5") ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } } : {}),
            abortSignal: signal,
          },
        })
        .then((r) => {
          const t = r.text?.trim();
          if (!t) throw new Error("empty answer");
          return t;
        }),
    );
    return { text, ai: true };
  } catch (err) {
    console.error("tyrna fallback:", err instanceof Error ? err.message : err);
    return { text: fallbackAnswer(vr, lastQuestion), ai: false };
  }
}

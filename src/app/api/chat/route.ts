import { ThinkingLevel } from "@google/genai";
import { site } from "@/config/site";
import { rateLimited, tooMany } from "@/lib/ratelimit";
import { villages } from "@/data/syr";
import { getAi, hedged } from "@/lib/gemini";
import { computeRisk, levelLabel, sanitizeScenario, zoneOf, type Scenario } from "@/lib/risk";

type ChatMessage = { role: "user" | "assistant"; content: string };

const textResponse = (body: BodyInit) =>
  new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Факты о селе жителя — сервер считает риск сам, ИИ получает их готовыми. */
function villageRisk(villageId: unknown, scenario: Scenario) {
  const v = villages.find((x) => x.id === villageId);
  if (!v) return null;
  return { v, r: computeRisk(scenario).villages.find((x) => x.village.id === v.id)! };
}

/** Запасной ответ без ИИ — из тех же фактов, на языке вопроса. */
function fallbackAnswer(vr: ReturnType<typeof villageRisk>, question: string) {
  const kk = /[әіңғүұқөһ]/i.test(question);
  if (!vr) return kk ? "Қауіп төнсе — 112-ге қоңырау шалыңыз." : "Если грозит опасность — звоните 112.";
  const { v, r } = vr;
  const peak = r.hoursToPeak === null ? null : r.hoursToPeak < 48 ? `~${r.hoursToPeak} ${kk ? "сағатта" : "ч"}` : `~${Math.round(r.hoursToPeak / 24)} ${kk ? "күнде" : "дн."}`;
  const z = zoneOf(r.level, r.hoursToPeak);
  return kk
    ? `${z.kk}. ${peak ? `Су шыңы ${peak} күтіледі. ` : ""}Эвакопункт: ${v.evacKk}. Малды ${v.livestockKk} жаққа айдаңыз. ${v.roadRiskKk} арқылы жүрмеңіз. Құжат, дәрі, су, телефон алыңыз. Қауіп төнсе — 112 және «Көмек керек» батырмасы.\n\n(Gemini қолжетімсіз — жауап жүйе деректерінен жиналды.)`
    : `${z.ru}. ${peak ? `Пик воды ожидается через ${peak}. ` : ""}Эвакопункт: ${v.evacRu}. Скот перегоните: ${v.livestockKk}. Не ездите через: ${v.roadRiskRu}. Возьмите документы, лекарства, воду, телефон. Если грозит опасность — 112 и кнопка «Нужна помощь».\n\n(Gemini недоступен — ответ собран из данных системы.)`;
}

function villageFacts(vr: ReturnType<typeof villageRisk>) {
  if (!vr) return "";
  const { v, r } = vr;
  return `
ФАКТЫ О СЕЛЕ ЖИТЕЛЯ (посчитаны правилами системы, не меняй и не выдумывай других):
- Село: ${v.nameKk} (${v.district})
- Уровень риска: ${levelLabel[r.level].kk} / ${levelLabel[r.level].ru}; ${zoneOf(r.level, r.hoursToPeak).kk} / ${zoneOf(r.level, r.hoursToPeak).ru}
- Пик воды (су шыңы) через: ${r.hoursToPeak === null ? "угрозы нет" : `~${r.hoursToPeak} ч`}
- Причины: ${r.reasons.length ? r.reasons.join("; ") : "нет"}
- Эвакопункт: ${v.evacKk} / ${v.evacRu}
- Скот перегонять: ${v.livestockKk}
- Не ехать через (может размыть): ${v.roadRiskKk} / ${v.roadRiskRu}
- Экстренный номер: 112`;
}

export async function POST(request: Request) {
  let messages: ChatMessage[];
  if (rateLimited(request, "chat", 20)) return tooMany();
  let facts = "";
  let vr: ReturnType<typeof villageRisk> = null;
  try {
    const body = await request.json();
    messages = body.messages;
    if (!Array.isArray(messages) || messages.length === 0) throw new Error();
    vr = villageRisk(body.villageId, sanitizeScenario(body.scenario));
    facts = villageFacts(vr);
  } catch {
    return Response.json({ error: "Нужен список сообщений в поле messages." }, { status: 400 });
  }

  const lastQuestion = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const ai = getAi();
  if (!ai) return textResponse(fallbackAnswer(vr, lastQuestion));

  const contents = messages.slice(-20).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  // Язык ответа = язык вопроса: казахские буквы → казахский, иначе русский.
  const replyKk = /[әіңғүұқөһ]/i.test(lastQuestion);

  // Страховка от перегрузки бесплатных моделей: если основная молчит 3 с — параллельно запасная,
  // берём первый ответ; если за 12 с нет никакого — отвечаем по фактам села без ИИ.
  try {
    const text = await hedged((model, signal) =>
      ai.models
        .generateContent({
          model,
          contents,
          config: {
            systemInstruction: `${site.systemPrompt}${facts}\nОтвечай ТОЛЬКО на ${replyKk ? "казахском" : "русском"} языке (на нём задан вопрос). Ответ — не больше 5 коротких предложений.`,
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
    return textResponse(text);
  } catch (err) {
    console.error("chat fallback:", err instanceof Error ? err.message : err);
    return textResponse(fallbackAnswer(vr, lastQuestion));
  }
}

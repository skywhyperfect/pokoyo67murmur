import { site } from "@/config/site";
import { villages } from "@/data/syr";
import { geminiErrorMessage, getAi, modelChain, isRetryable, errorStatus } from "@/lib/gemini";
import { computeRisk, levelLabel, sanitizeScenario, zoneOf, type Scenario } from "@/lib/risk";

type ChatMessage = { role: "user" | "assistant"; content: string };

const textResponse = (body: BodyInit) =>
  new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Факты о селе жителя — сервер считает риск сам, ИИ получает их готовыми. */
function villageFacts(villageId: unknown, scenario: Scenario) {
  const v = villages.find((x) => x.id === villageId);
  if (!v) return "";
  const r = computeRisk(scenario).villages.find((x) => x.village.id === v.id)!;
  return `
ФАКТЫ О СЕЛЕ ЖИТЕЛЯ (посчитаны правилами системы, не меняй и не выдумывай других):
- Село: ${v.nameKk} (${v.district})
- Уровень риска: ${levelLabel[r.level].kk} / ${levelLabel[r.level].ru}; ${zoneOf(r.level).kk} / ${zoneOf(r.level).ru}
- Пик воды (су шыңы) через: ${r.hoursToPeak === null ? "угрозы нет" : `~${r.hoursToPeak} ч`}
- Причины: ${r.reasons.length ? r.reasons.join("; ") : "нет"}
- Эвакопункт: ${v.evacKk} / ${v.evacRu}
- Скот перегонять: ${v.livestockKk}
- Не ехать через (может размыть): ${v.roadRiskKk} / ${v.roadRiskRu}
- Экстренный номер: 112`;
}

export async function POST(request: Request) {
  let messages: ChatMessage[];
  let facts = "";
  try {
    const body = await request.json();
    messages = body.messages;
    if (!Array.isArray(messages) || messages.length === 0) throw new Error();
    facts = villageFacts(body.villageId, sanitizeScenario(body.scenario));
  } catch {
    return Response.json({ error: "Нужен список сообщений в поле messages." }, { status: 400 });
  }

  const ai = getAi();
  if (!ai) return textResponse("\u0000Нет ключа API. Добавь GEMINI_API_KEY в .env.local и перезапусти сервер.");

  const encoder = new TextEncoder();
  const contents = messages.slice(-20).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const models = modelChain();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        for (let i = 0; ; i++) {
          let sent = false;
          try {
            const response = await ai.models.generateContentStream({
              model: models[i],
              contents,
              config: { systemInstruction: site.systemPrompt + facts },
            });
            for await (const chunk of response) {
              if (chunk.text) {
                controller.enqueue(encoder.encode(chunk.text));
                sent = true;
              }
            }
            break;
          } catch (err) {
            // Повторяем на другой модели, только если пользователь ещё ничего не увидел.
            if (sent || !isRetryable(err) || i === models.length - 1) throw err;
            console.warn(`Gemini ${models[i]} → ${errorStatus(err)}, пробую ${models[i + 1]}`);
          }
        }
      } catch (err) {
        console.error(err);
        controller.enqueue(encoder.encode(`\u0000${geminiErrorMessage(err)}`));
      } finally {
        controller.close();
      }
    },
  });

  return textResponse(stream);
}

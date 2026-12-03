import Anthropic from "@anthropic-ai/sdk";
import { site } from "@/config/site";

const client = new Anthropic();

type ChatMessage = { role: "user" | "assistant"; content: string };

export async function POST(request: Request) {
  let messages: ChatMessage[];
  try {
    ({ messages } = await request.json());
    if (!Array.isArray(messages) || messages.length === 0) throw new Error();
  } catch {
    return Response.json({ error: "Нужен список сообщений в поле messages." }, { status: 400 });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return new Response("\u0000Нет ключа API. Добавь ANTHROPIC_API_KEY в .env.local и перезапусти сервер.", {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const response = client.beta.messages.stream({
          model: "claude-opus-5-5",
          max_tokens: 16000,
          output_config: { effort: "low" },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system: site.systemPrompt,
          messages: messages.slice(-20),
        });

        for await (const event of response) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }

        const final = await response.finalMessage();
        if (final.stop_reason === "refusal") {
          controller.enqueue(encoder.encode("\n\nНа этот запрос ассистент не отвечает. Попробуй переформулировать."));
        }
      } catch (err) {
        const message =
          err instanceof Anthropic.AuthenticationError
            ? "Нет ключа API. Добавь ANTHROPIC_API_KEY в .env.local и перезапусти сервер."
            : err instanceof Anthropic.RateLimitError
              ? "Слишком много запросов. Подожди несколько секунд и отправь снова."
              : "ИИ сейчас недоступен. Проверь интернет и отправь снова.";
        console.error(err);
        controller.enqueue(encoder.encode(`\u0000${message}`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

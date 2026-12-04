import { rateLimited, tooMany } from "@/lib/ratelimit";
import { sanitizeScenario } from "@/lib/risk";
import { askTyrna, villageRisk, type ChatMessage, type VillageFacts } from "@/lib/tyrna";

const textResponse = (body: BodyInit) =>
  new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (rateLimited(request, "chat", 20)) return tooMany();
  let messages: ChatMessage[];
  let vr: VillageFacts = null;
  try {
    const body = await request.json();
    messages = body.messages;
    if (!Array.isArray(messages) || messages.length === 0) throw new Error();
    vr = villageRisk(body.villageId, sanitizeScenario(body.scenario));
  } catch {
    return Response.json({ error: "Нужен список сообщений в поле messages." }, { status: 400 });
  }
  return textResponse((await askTyrna(messages, vr)).text);
}

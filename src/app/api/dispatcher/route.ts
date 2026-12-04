import { dispatch } from "@/lib/dispatcher";
import { rateLimited, tooMany } from "@/lib/ratelimit";

// ИИ-диспетчер штаба: агент с вызовом функций (риск сёл, лента SOS, расчёт ресурсов, «что если»).
export const maxDuration = 60;

export async function POST(request: Request) {
  if (rateLimited(request, "dispatcher", 8)) return tooMany();
  let question = "";
  let scenario: unknown = null;
  try {
    const body = await request.json();
    question = String(body.question ?? "").trim().slice(0, 600);
    scenario = body.scenario;
  } catch {}
  if (!question) return Response.json({ error: "Напишите вопрос." }, { status: 400 });
  return Response.json(await dispatch(question, scenario));
}

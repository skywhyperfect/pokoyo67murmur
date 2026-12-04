import { planBuffer } from "@/lib/buffer";
import { rateLimited, tooMany } from "@/lib/ratelimit";

// «Буфер рисовых чеков»: подбор массивов для временного отвода пика (правила) + обоснование ИИ.
export const maxDuration = 30;

export async function POST(request: Request) {
  if (rateLimited(request, "buffer", 12)) return tooMany();
  let body: { scenario?: unknown; targetId?: unknown; constraint?: unknown } = {};
  try {
    body = await request.json();
  } catch {}
  return Response.json(await planBuffer(body.scenario, body.targetId, String(body.constraint ?? "").slice(0, 300)));
}

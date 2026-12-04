import { rateLimited, tooMany } from "@/lib/ratelimit";
import { geminiErrorMessage, getAi } from "@/lib/gemini";
import { assessPhoto } from "@/lib/photo";

export type { PhotoAssessment } from "@/lib/photo";

const MAX_BYTES = 3_500_000; // лимит тела запроса Vercel ~4.5 МБ; клиент сжимает фото

export async function POST(request: Request) {
  if (rateLimited(request, "photo", 10)) return tooMany();
  let image = "";
  let mimeType = "image/jpeg";
  let villageId: unknown = null;
  try {
    const body = await request.json();
    image = String(body.image ?? "");
    mimeType = /^image\/(jpeg|png|webp)$/.test(body.mimeType) ? body.mimeType : "image/jpeg";
    villageId = body.villageId;
  } catch {}
  if (!image || image.length > MAX_BYTES) return Response.json({ error: "Нужно фото до ~2.5 МБ." }, { status: 400 });
  if (!getAi()) return Response.json({ error: "Нет ключа API." }, { status: 500 });

  try {
    return Response.json(await assessPhoto(image, mimeType, villageId));
  } catch (err) {
    console.error(err);
    return Response.json({ error: geminiErrorMessage(err) }, { status: 502 });
  }
}

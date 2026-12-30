import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireCreator } from "@/lib/server/creatorAccess";
import { getRequestUserId } from "@/lib/server/userAuth";
import { r2PresignPut, r2PublicUrl } from "@/lib/server/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COLLAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_COLLAGE_BYTES = 15 * 1024 * 1024;

/**
 * POST /api/storage/sign  (Authorization: Bearer <supabase access token>)
 * Body: { kind: "photo" }   → { id, main: { key, uploadUrl, url }, thumb: { key, uploadUrl, url } }   (creators only)
 *       { kind: "collage", contentType, size } → { key, uploadUrl, url }                                  (any signed-in user)
 * All files live in Cloudflare R2 under <user_id>/. The browser PUTs the file to uploadUrl with the signed Content-Type
 * (image/jpeg for photos; a collage is JPEG, PNG or WebP of exactly `size` bytes, at most 15 MB).
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { kind?: unknown; contentType?: unknown; size?: unknown } | null;
  const slot = async (key: string, type = "image/jpeg", size?: number) => ({ key, uploadUrl: await r2PresignPut(key, type, size), url: r2PublicUrl(key) });
  try {
    if (body?.kind === "collage") {
      const userId = await getRequestUserId(req);
      if (!userId) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
      const type = typeof body.contentType === "string" && Object.hasOwn(COLLAGE_TYPES, body.contentType) ? body.contentType : null;
      if (!type) return NextResponse.json({ error: "Only JPEG, PNG or WebP images" }, { status: 415 });
      const size = body.size;
      if (typeof size !== "number" || !Number.isInteger(size) || size < 1 || size > MAX_COLLAGE_BYTES) {
        return NextResponse.json({ error: "The image must be 15 MB or smaller" }, { status: 413 });
      }
      return NextResponse.json(await slot(`${userId}/collages/${randomUUID()}.${COLLAGE_TYPES[type]}`, type, size));
    }
    if (body?.kind !== "photo") return NextResponse.json({ error: "Unknown kind" }, { status: 400 });
    const gate = await requireCreator(req);
    if (gate instanceof NextResponse) return gate;
    const id = randomUUID();
    const [main, thumb] = await Promise.all([slot(`${gate.userId}/${id}.jpg`), slot(`${gate.userId}/${id}_thumb.jpg`)]);
    return NextResponse.json({ id, main, thumb });
  } catch (err) {
    console.error("[api/storage/sign]", err);
    return NextResponse.json({ error: "Could not prepare the upload" }, { status: 500 });
  }
}

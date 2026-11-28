import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireCreator } from "@/lib/server/creatorAccess";
import { getRequestUserId } from "@/lib/server/userAuth";
import { r2PresignPut, r2PublicUrl } from "@/lib/server/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/storage/sign  (Authorization: Bearer <supabase access token>)
 * Body: { kind: "photo" }   → { id, main: { key, uploadUrl, url }, thumb: { key, uploadUrl, url } }   (creators only)
 *       { kind: "collage" } → { key, uploadUrl, url }                                                    (any signed-in user)
 * All files live in Cloudflare R2 under <user_id>/. The browser PUTs the JPEG to uploadUrl with Content-Type: image/jpeg.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { kind?: unknown } | null;
  const slot = async (key: string) => ({ key, uploadUrl: await r2PresignPut(key, "image/jpeg"), url: r2PublicUrl(key) });
  try {
    if (body?.kind === "collage") {
      const userId = await getRequestUserId(req);
      if (!userId) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
      return NextResponse.json(await slot(`${userId}/collages/${randomUUID()}.jpg`));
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

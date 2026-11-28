import { NextResponse } from "next/server";
import { getRequestUserId } from "@/lib/server/userAuth";
import { getSupabaseAdmin } from "@/lib/server/supabaseAdmin";
import { r2DeleteAll } from "@/lib/server/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/storage/discard  (Authorization: Bearer <supabase access token>)
 * Body: { keys: string[] }: removes R2 files of an upload that never got its DB row (failed insert).
 * Only keys inside the caller's own folder, and never a file that a photos row still uses.
 */
export async function POST(req: Request) {
  const userId = await getRequestUserId(req);
  if (!userId) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { keys?: unknown } | null;
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  if (!keys.length || keys.length > 4 || keys.some((k) => typeof k !== "string" || !k.startsWith(`${userId}/`) || k.includes(".."))) {
    return NextResponse.json({ error: "Bad keys" }, { status: 400 });
  }
  const { data, error } = await getSupabaseAdmin()
    .from("photos")
    .select("id")
    .eq("user_id", userId)
    .overlaps("storage_keys", keys as string[])
    .limit(1);
  if (error) return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
  if (data?.length) return NextResponse.json({ error: "Files are in use" }, { status: 409 });
  await r2DeleteAll(keys as string[]);
  return NextResponse.json({ ok: true });
}

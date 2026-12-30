import { NextResponse } from "next/server";
import { getRequestUserId } from "@/lib/server/userAuth";
import { getSupabaseAdmin } from "@/lib/server/supabaseAdmin";
import { r2DeleteAll } from "@/lib/server/r2";
import { serverEnv } from "@/lib/server/env";
import { isOwnedKey } from "@/lib/server/storageKeys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

interface Row {
  id: string;
  storage_provider: string | null;
  storage_path: string | null;
  storage_keys: string[] | null;
  photo_url: string | null;
  thumb_url: string | null;
  image_urls: string[] | null;
}

/** A malformed %-escape in a stored URL must not stop the account deletion */
function safeDecode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

/**
 * POST /api/account/delete  (Authorization: Bearer <supabase access token>)  Body: { confirm: "DELETE" }
 * Deletes the caller's account. The auth user goes first: profile, photos, comments, likes, lists and saved trips
 * cascade with it. Then the files. Admin accounts and the publishing account are refused: they hold the site's library.
 */
export async function POST(req: Request) {
  const userId = await getRequestUserId(req);
  if (!userId) return fail("Sign in required", 401);
  const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== "DELETE") return fail('Type DELETE to confirm', 400);

  try {
    const db = getSupabaseAdmin();
    const base = serverEnv.r2PublicUrl();
    const { data: profile, error: pErr } = await db.from("profiles").select("is_admin").eq("id", userId).maybeSingle();
    if (pErr) throw new Error(pErr.message);
    if (profile?.is_admin || userId === process.env.EXTERNAL_PUBLISH_USER_ID) return fail("Admin accounts can't be deleted from here", 403);

    const r2 = new Set<string>();
    const legacy = new Set<string>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db
        .from("photos")
        .select("id, storage_provider, storage_path, storage_keys, photo_url, thumb_url, image_urls")
        .eq("user_id", userId)
        .order("id")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      for (const row of (data ?? []) as Row[]) {
        const keys = row.storage_provider === "supabase" ? legacy : r2;
        // The row's paths are user-writable: only files in this user's (or this pin's) folder are removed
        for (const k of [row.storage_path, ...(row.storage_keys ?? [])]) if (k && isOwnedKey(k, userId, row.id)) keys.add(k);
        for (const url of [row.photo_url, row.thumb_url, ...(row.image_urls ?? [])]) {
          if (!url?.startsWith(`${base}/`)) continue;
          const key = safeDecode(url.slice(base.length + 1).split("?")[0]);
          if (key && isOwnedKey(key, userId, row.id)) r2.add(key);
        }
      }
      if ((data?.length ?? 0) < 1000) break;
    }

    const { error: delErr } = await db.auth.admin.deleteUser(userId);
    if (delErr) throw new Error(delErr.message);

    // Best effort: a storage hiccup leaves orphan files, never a half-deleted account
    await r2DeleteAll([...r2], `${userId}/`).catch((e) => console.error("[account/delete] R2 files left behind", userId, e));
    if (legacy.size) await db.storage.from("photos").remove([...legacy]).catch((e) => console.error("[account/delete] storage files left behind", userId, e));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[account/delete]", err);
    return fail("Could not delete the account. Nothing may have changed; try again or contact us.", 500);
  }
}

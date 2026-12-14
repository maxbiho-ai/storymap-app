import { NextResponse } from "next/server";
import { userClient } from "@/lib/server/creatorAccess";
import { alertWho, sendAdminTelegram, telegramConfigured } from "@/lib/server/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface Alert {
  is_new: boolean;
  email: string | null;
  name: string | null;
}

/**
 * POST /api/login-notify  (Authorization: Bearer <supabase access token>)
 * Tells the admin about the caller's sign-in on Telegram, if the Admin panel setting asks for it. The database decides
 * (claim_login_alert), so each sign-in alerts once and the body of the request is never used. Never fails the sign-in.
 */
export async function POST(req: Request) {
  const u = userClient(req);
  if (!u) return NextResponse.json({ ok: false }, { status: 401 });
  const { data: auth, error: authErr } = await u.client.auth.getUser(u.token);
  if (authErr || !auth.user) return NextResponse.json({ ok: false }, { status: 401 });
  // Nothing to send with: leave the sign-in unclaimed
  if (!telegramConfigured()) return NextResponse.json({ ok: true });

  try {
    const { data, error } = await u.client.rpc("claim_login_alert");
    if (error) throw new Error(error.message);
    const a = data as Alert | null;
    if (a) {
      const { data: profile } = await u.client.from("profiles").select("is_admin, full_name").eq("id", auth.user.id).maybeSingle<{ is_admin: boolean; full_name: string | null }>();
      const email = auth.user.email ?? a.email;
      const admin = profile?.is_admin || (email && email.toLowerCase() === process.env.ADMIN_EMAIL?.trim().toLowerCase());
      await sendAdminTelegram(`StoryMap: ${a.is_new ? "new user" : "sign-in"} — ${alertWho(email, profile?.full_name || a.name)}${admin ? " (Admin)" : ""}`);
    }
  } catch (err) {
    console.error("[login-notify]", err instanceof Error ? err.message : err);
  }
  return NextResponse.json({ ok: true });
}

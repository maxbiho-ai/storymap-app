import { NextResponse } from "next/server";
import { userClient } from "@/lib/server/creatorAccess";
import { isOwnAccount } from "@/lib/server/owner";
import { getSupabaseAdmin } from "@/lib/server/supabaseAdmin";
import { alertWho, sendAdminTelegram, telegramConfigured } from "@/lib/server/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

interface Due {
  due: boolean;
  done?: boolean;
  is_new?: boolean;
  sign_in_at?: string;
}

/**
 * POST /api/login-notify  (Authorization: Bearer <supabase access token>)
 * Tells the admin about the caller's sign-in on Telegram, if the Admin panel setting asks for it. The database decides
 * (login_alert_due) and the sign-in is marked as reported only after Telegram accepts the message. The body of the
 * request is never used. Never fails the sign-in. Answers { done, own }: done = the browser need not report it again.
 */
export async function POST(req: Request) {
  const u = userClient(req);
  if (!u) return NextResponse.json({ ok: false }, { status: 401 });
  const { data: auth, error: authErr } = await u.client.auth.getUser(u.token);
  if (authErr || !auth.user) return NextResponse.json({ ok: false }, { status: 401 });
  const user = auth.user;
  // An unreadable profile must not stop the alert
  const { data: profile } = await u.client.from("profiles").select("is_admin, full_name").eq("id", user.id).maybeSingle<{ is_admin: boolean; full_name: string | null }>();
  const own = isOwnAccount(user.email, profile?.is_admin === true);
  const answer = (done: boolean) => NextResponse.json({ ok: true, done, own });
  // Nothing to send with: leave the sign-in unreported
  if (!telegramConfigured()) return answer(false);

  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db.rpc("login_alert_due", { p_uid: user.id, p_own: own });
    if (error) throw new Error(error.message);
    const due = data as Due;
    if (!due.due) return answer(due.done === true);
    try {
      const name = profile?.full_name || (user.user_metadata?.full_name as string | undefined);
      await sendAdminTelegram(`StoryMap: ${due.is_new ? "new user" : "sign-in"} — ${alertWho(user.email, name)}${own ? " (Admin)" : ""}`, process.env.STATS_TELEGRAM_BOT_TOKEN ?? "");
    } catch (err) {
      await db.rpc("login_alert_failed", { p_uid: user.id });
      throw err;
    }
    const saved = await db.rpc("login_alert_sent", { p_uid: user.id, p_sign_in_at: due.sign_in_at });
    if (saved.error) console.error("[login-notify] sent, but not saved:", saved.error.message);
    return answer(true);
  } catch (err) {
    console.error("[login-notify]", err instanceof Error ? err.message : err);
    return answer(false);
  }
}

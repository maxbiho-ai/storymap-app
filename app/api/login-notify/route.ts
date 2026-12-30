import { NextResponse } from "next/server";
import { userClient } from "@/lib/server/creatorAccess";
import { emailConfigured, sendAdminEmail } from "@/lib/server/email";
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
 * Tells the admin about the caller's sign-in on Telegram, if the Admin panel setting asks for it, and emails them as well
 * when it is a new user's first sign-in. The database decides (login_alert_due) and the sign-in is marked as reported only
 * after Telegram accepts the message (the email, when Telegram is not set up). The body of the request is never used. Never fails the sign-in. Answers { done, own }: done = the browser need not report it again.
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
  if (!telegramConfigured() && !emailConfigured()) return answer(false);

  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db.rpc("login_alert_due", { p_uid: user.id, p_own: own });
    if (error) throw new Error(error.message);
    const due = data as Due;
    if (!due.due) return answer(due.done === true);
    const name = profile?.full_name || (user.user_metadata?.full_name as string | undefined);
    const who = alertWho(user.email, name);
    // Email for new users only: every sign-in would flood the inbox
    const welcome = () =>
      sendAdminEmail(`StoryMap: new user (${name?.replace(/\s+/g, " ").trim().slice(0, 80) || user.email})`, [
        "A new user signed up to StoryMap.",
        "",
        who,
        `Signed up with: ${user.app_metadata?.provider ?? "email"}`,
        `Account created: ${user.created_at}`,
      ]);
    try {
      if (telegramConfigured()) await sendAdminTelegram(`StoryMap: ${due.is_new ? "new user" : "sign-in"} — ${who}${own ? " (Admin)" : ""}`, process.env.STATS_TELEGRAM_BOT_TOKEN ?? "");
      else if (due.is_new) await welcome();
    } catch (err) {
      await db.rpc("login_alert_failed", { p_uid: user.id });
      throw err;
    }
    // After Telegram, so a retry never sends it twice. A failed email does not repeat the Telegram message
    if (telegramConfigured() && due.is_new) await welcome().catch((err) => console.error("[login-notify] email:", err instanceof Error ? err.message : err));
    const saved = await db.rpc("login_alert_sent", { p_uid: user.id, p_sign_in_at: due.sign_in_at });
    if (saved.error) console.error("[login-notify] sent, but not saved:", saved.error.message);
    return answer(true);
  } catch (err) {
    console.error("[login-notify]", err instanceof Error ? err.message : err);
    return answer(false);
  }
}

import { NextResponse } from "next/server";
import { userClient } from "@/lib/server/creatorAccess";
import { sendAdminTelegram, telegramConfigured } from "@/lib/server/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** POST /api/admin/telegram-test (admins only): sends one test message, to check the setup */
export async function POST(req: Request) {
  const u = userClient(req);
  if (!u) return fail("Sign in required", 401);
  const { data: auth, error: authErr } = await u.client.auth.getUser(u.token);
  if (authErr || !auth.user) return fail("Sign in required", 401);
  const { data: profile } = await u.client.from("profiles").select("is_admin").eq("id", auth.user.id).maybeSingle<{ is_admin: boolean }>();
  if (!profile?.is_admin) return fail("Admins only", 403);
  if (!telegramConfigured()) return fail("TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not set on the server", 503);
  try {
    await sendAdminTelegram("StoryMap: test message");
  } catch (err) {
    console.error("[telegram-test]", err instanceof Error ? err.message : err);
    return fail("Telegram did not accept the message. Check the token and chat id, and that you pressed Start in the bot chat", 502);
  }
  return NextResponse.json({ ok: true });
}

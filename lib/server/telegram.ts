import "server-only";

/**
 * Alert to the admin's Telegram chat.
 * Env: TELEGRAM_BOT_TOKEN (from @BotFather) + TELEGRAM_CHAT_ID.
 */
export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

/** "user@example.com · Jane Doe". The name is the user's own text: kept to one short line so it cannot fake other lines */
export function alertWho(email: string | null | undefined, name?: string | null): string {
  const clean = name?.replace(/\s+/g, " ").trim().slice(0, 80);
  return [email || "(no email)", clean].filter(Boolean).join(" · ");
}

export async function sendAdminTelegram(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  // The URL holds the token: never put it in an error message
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Telegram ${res.status}`);
}

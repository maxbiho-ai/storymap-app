import "server-only";

/**
 * Plain-text email to the admin through Resend.
 * Env: RESEND_API_KEY + ADMIN_EMAIL (RESEND_FROM optional).
 */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.ADMIN_EMAIL);
}

export async function sendAdminEmail(subject: string, lines: string[]): Promise<void> {
  if (!emailConfigured()) return;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    // Plain text: names come from users
    body: JSON.stringify({ from: process.env.RESEND_FROM || "StoryMap <onboarding@resend.dev>", to: [process.env.ADMIN_EMAIL], subject, text: lines.join("\n") }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}`);
}

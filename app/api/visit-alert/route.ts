import { getSupabaseAdmin } from "@/lib/server/supabaseAdmin";
import { sendAdminTelegram, telegramConfigured } from "@/lib/server/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BOTS = /bot|crawl|spider|slurp|facebookexternalhit|headlesschrome|lighthouse/i;
const done = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });

// Per server instance: enough to stop a reload loop or a simple script from flooding the chat
const hits = new Map<string, number[]>();
function allowed(key: string, limit: number): boolean {
  const now = Date.now();
  if (hits.size > 1000) hits.clear();
  const seen = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  if (seen.length >= limit) return false;
  hits.set(key, [...seen, now]);
  return true;
}

/** "City, Country" from the headers Netlify adds */
function place(req: Request): string {
  try {
    const raw = req.headers.get("x-nf-geo");
    if (raw) {
      const geo = JSON.parse(Buffer.from(raw, "base64").toString("utf8")) as { city?: string; country?: { name?: string } };
      const text = [geo.city, geo.country?.name].filter(Boolean).join(", ");
      if (text) return text.slice(0, 80);
    }
  } catch {
    /* unreadable: fall back to the country */
  }
  return req.headers.get("x-country")?.slice(0, 80) || "Unknown location";
}

/** POST /api/visit-alert  { path, own }: one Telegram line for a signed-out visitor, only at the "Every sign-in" level */
export async function POST(req: Request) {
  if (!telegramConfigured()) return done();
  const agent = req.headers.get("user-agent") ?? "";
  // only our own pages report visits
  const origin = req.headers.get("origin") ?? "";
  if (!agent || BOTS.test(agent) || !URL.canParse(origin) || new URL(origin).host !== req.headers.get("host")) return done();
  const ip = req.headers.get("x-nf-client-connection-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "?";
  if (!allowed(ip, 5) || !allowed("*", 30)) return done();

  const body = (await req.json().catch(() => null)) as { path?: unknown; own?: unknown } | null;
  const path = typeof body?.path === "string" && /^\/[\w\-/]{0,100}$/.test(body.path) ? body.path : "/";
  const device = /Mobi|Android|iPhone|iPad|iPod/i.test(agent) ? "Mobile" : "Desktop";

  try {
    const { data, error } = await getSupabaseAdmin().from("admin_settings").select("whatsapp_level, ignore_own_signins").maybeSingle();
    if (error || !data) throw new Error(error?.message ?? "no settings row");
    const settings = data as unknown as { whatsapp_level: string; ignore_own_signins: boolean };
    if (settings.whatsapp_level !== "all" || (body?.own === true && settings.ignore_own_signins)) return done();
    await sendAdminTelegram(`StoryMap: guest visit — ${path} · ${place(req)} · ${device}`);
  } catch (err) {
    console.error("[visit-alert]", err instanceof Error ? err.message : err);
  }
  return done();
}

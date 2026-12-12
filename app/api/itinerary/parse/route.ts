import { NextResponse } from "next/server";
import { getRequestUserId } from "@/lib/server/userAuth";
import { geminiConfigured } from "@/lib/server/gemini";
import { parseItinerary } from "@/modules/itinerary-planner/server/parseItinerary";
import { rateLimit } from "@/modules/itinerary-planner/server/rateLimit";
import { MAX_RAW_TEXT } from "@/modules/itinerary-planner/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (error: string, status: number, headers?: HeadersInit) => NextResponse.json({ error }, { status, headers });

/**
 * POST /api/itinerary/parse  (Authorization: Bearer <supabase access token>)
 * Body: { rawText: string (max 25,000), enrichPhotoSpots: boolean }
 * → ParsedItinerary. Coordinates are the model's estimate: the browser verifies them with Mapbox (modules/itinerary-planner/geocode.ts).
 */
export async function POST(req: Request) {
  const userId = await getRequestUserId(req);
  if (!userId) return fail("Sign in required", 401);
  if (!geminiConfigured()) return fail("The AI assistant is not configured on this server", 503);

  const body: unknown = await req.json().catch(() => null);
  const fields = typeof body === "object" && body !== null ? (body as { rawText?: unknown; enrichPhotoSpots?: unknown }) : {};
  const rawText = typeof fields.rawText === "string" ? fields.rawText.trim() : "";
  if (rawText.length < 10) return fail("Paste your itinerary first", 400);
  if (rawText.length > MAX_RAW_TEXT) return fail(`The text is too long (max ${MAX_RAW_TEXT.toLocaleString("en-US")} characters)`, 413);
  if (typeof fields.enrichPhotoSpots !== "boolean") return fail("enrichPhotoSpots must be true or false", 400);

  const wait = rateLimit(userId);
  if (wait) return fail(`Too many imports. Try again in ${Math.ceil(wait / 60)} min.`, 429, { "Retry-After": String(wait) });

  try {
    const itinerary = await parseItinerary(rawText, fields.enrichPhotoSpots);
    if (!itinerary.days.some((d) => d.stops.length)) return fail("No places were found in that text. Name the places you plan to visit.", 422);
    return NextResponse.json(itinerary);
  } catch (err) {
    console.error("[itinerary/parse]", err);
    const slow = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return fail(slow ? "The trip is too long to process in one go. Import a few days at a time." : "The AI assistant did not answer. Try again.", 502);
  }
}

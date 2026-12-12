"use client";

import { getSupabase } from "@/lib/supabase/client";
import type { ParseRequest, ParsedItinerary } from "./types";

/** Calls POST /api/itinerary/parse. Throws an Error with a readable message */
export async function requestParse(input: ParseRequest, signal: AbortSignal): Promise<ParsedItinerary> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch("/api/itinerary/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(input),
    signal,
  });
  const body = (await res.json().catch(() => null)) as (ParsedItinerary & { error?: string }) | null;
  if (!res.ok || !body || !Array.isArray(body.days)) throw new Error(body?.error ?? "The importer is unavailable right now");
  // JSON has no NaN: "no coordinate" arrives as null
  for (const day of body.days) {
    for (const s of day.stops) {
      s.approx_lat ??= Number.NaN;
      s.approx_lng ??= Number.NaN;
    }
  }
  return body;
}

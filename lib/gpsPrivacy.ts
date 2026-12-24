import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * How much of an uploader's photo GPS others see (profiles.gps_privacy, migration 016). The rounding itself happens in
 * the database, so the public API never returns the exact point; the app uses the level to label and hide controls.
 */
export type GpsPrivacy = "exact" | "approx" | "hidden";

export const GPS_OPTIONS: { value: GpsPrivacy; label: string; text: string }[] = [
  { value: "exact", label: "Exact location", text: "Everyone sees the precise GPS point, with Copy and Street View. Think twice for your home or other private places." },
  { value: "approx", label: "Approximate (about 1 km)", text: "Others get a point rounded to roughly 1 km. No Street View." },
  { value: "hidden", label: "Hidden (area only)", text: "Coordinates are not shown. The pin sits only in the general area, about 10 km." },
];

/** Uploaders who chose something other than exact. Empty before migration 016 */
export async function fetchGpsPrivacy(db: SupabaseClient): Promise<Map<string, GpsPrivacy>> {
  const { data, error } = await db.from("profiles").select("id, gps_privacy").neq("gps_privacy", "exact").limit(1000);
  return new Map(error ? [] : (data ?? []).map((r) => [r.id as string, r.gps_privacy as GpsPrivacy]));
}

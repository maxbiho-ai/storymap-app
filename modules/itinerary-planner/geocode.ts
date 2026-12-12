/** Checks the model's coordinates against Mapbox, then builds a planner Trip */
import { searchPlaces, type PlaceSuggestion } from "@/lib/geocode";
import { distKm } from "@/lib/pins";
import { addDays, uid, type Stop, type StopSpot, type Trip } from "@/lib/trip";
import { dbSafe } from "./sanitize";
import type { ParsedItinerary, ParsedStop } from "./types";

type Located = { latitude: number; longitude: number; confidence: StopSpot["geocodeConfidence"] };

/** < 50 km from the AI's estimate: accept. 50-100 km: accept, flagged. Farther or no result: keep the AI's point */
export function chooseLocation(stop: Pick<ParsedStop, "approx_lat" | "approx_lng">, found: Pick<PlaceSuggestion, "latitude" | "longitude">[]): Located | null {
  const { approx_lat: lat, approx_lng: lng } = stop;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return found.length ? { latitude: found[0].latitude, longitude: found[0].longitude, confidence: "medium" } : null;
  }
  let best: { p: (typeof found)[number]; km: number } | null = null;
  for (const p of found) {
    const km = distKm(lat, lng, p.latitude, p.longitude);
    if (!best || km < best.km) best = { p, km };
  }
  if (best && best.km <= 100) return { latitude: best.p.latitude, longitude: best.p.longitude, confidence: best.km < 50 ? "high" : "medium" };
  return { latitude: lat, longitude: lng, confidence: "llm_fallback" };
}

async function locate(stop: ParsedStop, signal: AbortSignal): Promise<Located | null> {
  const proximity = Number.isFinite(stop.approx_lat) ? { latitude: stop.approx_lat, longitude: stop.approx_lng } : null;
  let found: PlaceSuggestion[] = [];
  try {
    found = await searchPlaces(stop.local_or_english_query.slice(0, 200), { proximity, signal, limit: 5 });
  } catch (err) {
    if (signal.aborted) throw err;
    console.warn("[itinerary] geocoding failed", stop.local_or_english_query, err);
  }
  return chooseLocation(stop, found);
}

/** Geocodes every stop (4 at a time). Stops with no coordinates from either source are dropped and reported */
export async function buildTrip(
  itinerary: ParsedItinerary,
  opts: { title: string; startDate: string; sourceText: string; signal: AbortSignal; onProgress: (done: number, total: number) => void },
): Promise<{ trip: Trip; dropped: string[] }> {
  const all = itinerary.days.flatMap((d) => d.stops);
  const located = new Map<ParsedStop, Located | null>();
  let next = 0;
  opts.onProgress(0, all.length);
  const worker = async () => {
    while (next < all.length) {
      const s = all[next++];
      located.set(s, await locate(s, opts.signal));
      opts.onProgress(located.size, all.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, all.length) }, worker));

  const dropped: string[] = [];
  const days = itinerary.days.map((d, i) => ({
    date: addDays(opts.startDate, i),
    title: d.title,
    stops: d.stops.flatMap((p): Stop[] => {
      const at = located.get(p);
      if (!at) {
        dropped.push(p.name);
        return [];
      }
      return [
        {
          id: uid(),
          name: p.name,
          latitude: at.latitude,
          longitude: at.longitude,
          source: "ai",
          description: p.photo_tip || null,
          logistics: p.notes || null,
          spot: {
            category: p.category,
            isPhotoSpot: p.is_photo_spot,
            isAiBonus: p.is_ai_suggested_bonus,
            bestTime: p.best_time,
            geocodeConfidence: at.confidence,
            city: p.city,
            country: p.country,
          },
        },
      ];
    }),
  }));

  return {
    trip: {
      name: dbSafe(opts.title.trim() || itinerary.trip_title || "My photo trip", 120),
      startDate: opts.startDate,
      endDate: days[days.length - 1]?.date ?? opts.startDate,
      days,
      imported: { country: itinerary.destination_country, region: itinerary.primary_region, sourceText: dbSafe(opts.sourceText) },
    },
    dropped,
  };
}

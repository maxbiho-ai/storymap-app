/** Turns whatever JSON the model produced into a well-formed ParsedItinerary (pure: no network) */
import { BEST_TIMES, CATEGORIES, MAX_IMPORT_DAYS, MAX_IMPORT_STOPS, type ParsedDay, type ParsedItinerary, type ParsedStop } from "./types";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecord) : []);
/** Cuts to `max` and drops what Postgres refuses in JSON: NUL, and half of an emoji left by a cut */
export const dbSafe = (s: string, max = Infinity) =>
  s.replace(/\u0000/g, "").slice(0, max).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
const text = (v: unknown, max: number) => (typeof v === "string" ? dbSafe(v.replace(/\s+/g, " ").trim(), max) : "");
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => allowed.find((a) => a === v) ?? fallback;

/** NaN when the model gave no usable coordinate */
function coord(v: unknown, limit: number): number {
  return typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit ? v : Number.NaN;
}

function sanitizeStop(s: Record<string, unknown>): ParsedStop | null {
  const name = text(s.name, 120);
  if (!name) return null;
  let lat = coord(s.approx_lat, 90);
  let lng = coord(s.approx_lng, 180);
  // 0,0 is the model's way of saying "I don't know"
  if (lat === 0 && lng === 0) lat = lng = Number.NaN;
  const city = text(s.city, 80);
  const country = text(s.country, 80);
  return {
    order: 0,
    name,
    local_or_english_query: text(s.local_or_english_query, 200) || [name, city, country].filter(Boolean).join(", "),
    city,
    country,
    approx_lat: lat,
    approx_lng: lng,
    category: oneOf(s.category, CATEGORIES, "landmark"),
    is_photo_spot: s.is_photo_spot === true,
    is_ai_suggested_bonus: s.is_ai_suggested_bonus === true,
    best_time: oneOf(s.best_time, BEST_TIMES, "anytime"),
    photo_tip: text(s.photo_tip, 300),
    notes: text(s.notes, 300),
  };
}

export function sanitizeItinerary(raw: unknown, enrich: boolean): ParsedItinerary {
  const root = isRecord(raw) ? raw : {};
  const days: ParsedDay[] = [];
  let total = 0;
  const sorted = list(root.days).sort((a, b) => Number(a.day_number) - Number(b.day_number));
  for (const d of sorted) {
    if (days.length >= MAX_IMPORT_DAYS) break;
    const stops = list(d.stops)
      .sort((a, b) => Number(a.order) - Number(b.order))
      .map(sanitizeStop)
      .filter((s): s is ParsedStop => s !== null && (enrich || !s.is_ai_suggested_bonus))
      .slice(0, MAX_IMPORT_STOPS - total)
      .map((s, i) => ({ ...s, order: i + 1 }));
    total += stops.length;
    days.push({ day_number: days.length + 1, title: text(d.title, 120), summary: text(d.summary, 400), stops });
  }
  return {
    trip_title: text(root.trip_title, 120),
    destination_country: text(root.destination_country, 80),
    primary_region: text(root.primary_region, 120),
    days,
  };
}

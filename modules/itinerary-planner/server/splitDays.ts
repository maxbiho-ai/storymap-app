/** Cuts a long day-by-day itinerary into pieces that can be parsed in parallel (pure: no network) */

/** Days per model call: about 20 stops, well inside the 60 s limit */
export const CHUNK_DAYS = 4;

export interface SplitItinerary {
  /** What precedes day 1 (title, destination, general remarks): background for every chunk */
  context: string;
  chunks: string[];
}

const MAX_CONTEXT = 2_000;

/**
 * `starts` are the 1-based numbers of the lines where each day's section begins, as reported by the model.
 * null when there is nothing to gain: fewer than two chunks. Every line from the first day on is in exactly one chunk.
 */
export function splitByDays(lines: string[], starts: unknown, maxDays: number): SplitItinerary | null {
  if (!Array.isArray(starts)) return null;
  const valid = [...new Set(starts.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= lines.length))].sort((a, b) => a - b);
  if (Math.min(valid.length, maxDays) <= CHUNK_DAYS) return null;
  // Days past the limit are cut off, not glued to the last chunk
  const end = valid.length > maxDays ? valid[maxDays] - 1 : lines.length;
  const days = valid.slice(0, maxDays);
  const count = Math.ceil(days.length / CHUNK_DAYS);
  // Even pieces: 9 days are 3+3+3, not 4+4+1
  const first = (i: number) => days[Math.round((i * days.length) / count)] - 1;
  return {
    context: lines.slice(0, days[0] - 1).join("\n").slice(0, MAX_CONTEXT),
    chunks: Array.from({ length: count }, (_, i) => lines.slice(first(i), i + 1 < count ? first(i + 1) : end).join("\n")),
  };
}

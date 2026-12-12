import "server-only";

/**
 * In-memory sliding window per user. On serverless hosting every instance counts separately,
 * so this stops loops and double-clicks, not a determined abuser (that needs a shared store).
 */
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 8;
const hits = new Map<string, number[]>();

/** Seconds to wait, or 0 when the call is allowed (and counted) */
export function rateLimit(userId: string, now = Date.now()): number {
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(userId, recent);
    return Math.ceil((recent[0] + WINDOW_MS - now) / 1000);
  }
  recent.push(now);
  hits.set(userId, recent);
  return 0;
}

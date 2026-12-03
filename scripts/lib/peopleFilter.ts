/**
 * Shared folder / file filters for the local photo scripts (sync-local-gps, backfill-storymap-gps, import-trip).
 * Pure path logic, no I/O.
 */

/** Whole words / phrases that mark personal or group photos. Matched on tokens, so "west" never matches "we". */
const PEOPLE_PHRASES: string[][] = ["team", "group", "friends", "we", "rental car", "portrait", "portraits", "spa", "stuff", "selfie", "selfies"].map((p) => p.split(" "));

const tokens = (s: string): string[] =>
  s
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

function hasPhrase(toks: string[]): boolean {
  return PEOPLE_PHRASES.some((ph) => {
    for (let i = 0; i + ph.length <= toks.length; i++) if (ph.every((w, j) => toks[i + j] === w)) return true;
    return false;
  });
}

/** True if any folder (or the file name, without extension) of a relative path matches a people / group keyword */
export function isPeoplePath(relPath: string): boolean {
  const parts = relPath.split(/[\/]+/).filter(Boolean);
  return parts.some((p) => hasPhrase(tokens(p.replace(/\.[^.]+$/, ""))));
}

/** --trip-only: the first folder below the root must start with "Trip " (case-insensitive). Files directly in the root are out. */
export function isTripFolder(relDir: string): boolean {
  const first = relDir.split(/[\/]+/).filter(Boolean)[0];
  return !!first && /^trip\s/i.test(first.normalize("NFC"));
}

/** Directory test used while walking: relDir is relative to the scan root, forward or back slashes */
export function skipDir(relDir: string, tripOnly: boolean): boolean {
  if (tripOnly && relDir && !isTripFolder(relDir)) return true;
  return relDir !== "" && isPeoplePath(relDir);
}

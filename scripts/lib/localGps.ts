/**
 * Shared helpers for sync-local-gps.ts and backfill-storymap-gps.ts: argument parsing, a filtered read-only
 * archive walk, and GPS / capture-time reading through exiftool (JPG, RAW, HEIC and QuickTime / MP4 video).
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { exiftool } from "exiftool-vendored";
import { isPeoplePath, skipDir } from "./peopleFilter";

export const PHOTO_EXT = new Set([".jpg", ".jpeg", ".nef", ".nrw", ".dng", ".cr2", ".cr3", ".arw", ".raf", ".orf", ".rw2", ".heic", ".heif", ".tif", ".tiff", ".png"]);
export const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v", ".3gp"]);
export const isJpg = (ext: string) => ext === ".jpg" || ext === ".jpeg";

export interface LocalFile {
  abs: string;
  /** folder relative to the scan root, forward slashes ("" = root) */
  relDir: string;
  name: string;
  stem: string;
  ext: string;
}

export interface Gps {
  lat: number;
  lng: number;
}

export interface Meta {
  gps: Gps | null;
  /** Capture wall clock as pseudo-UTC ms (camera local time read as if it were UTC); null if unknown */
  wallMs: number | null;
}

export function parseFlags(argv: string[]): Map<string, string | true> {
  const flags = new Map<string, string | true>();
  for (const a of argv) {
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq > 0) flags.set(a.slice(2, eq), a.slice(eq + 1).replace(/^(["'])(.*)\1$/, "$2"));
    else flags.set(a.slice(2), true);
  }
  return flags;
}

export function fail(msg: string): never {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
}

/** Minimal .env loader (tsx does not read .env files) */
export async function loadEnv(): Promise<void> {
  for (const name of [".env.local", ".env"]) {
    let text: string;
    try {
      text = await fs.readFile(path.resolve(process.cwd(), name), "utf8");
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (!m || process.env[m[1]] !== undefined) continue;
      process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
    }
  }
}

export interface WalkStats {
  skippedDirs: number;
  skippedFiles: number;
}

/** Read-only recursive walk. Personal / group folders (and, with tripOnly, non-"Trip " top folders) are never entered. */
export async function walkLocal(root: string, tripOnly: boolean): Promise<{ files: LocalFile[]; stats: WalkStats }> {
  const files: LocalFile[] = [];
  const stats: WalkStats = { skippedDirs: 0, skippedFiles: 0 };
  async function rec(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (err) {
      console.warn(`  ! cannot read ${dir}: ${(err as Error).message}`);
      return;
    }
    const relDir = path.relative(root, dir).split(path.sep).join("/").normalize("NFC");
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (/^(\$recycle\.bin|system volume information)$/i.test(e.name)) continue;
        const childRel = (relDir ? `${relDir}/${e.name}` : e.name).normalize("NFC");
        if (skipDir(childRel, tripOnly)) {
          stats.skippedDirs++;
          continue;
        }
        await rec(abs);
      } else if (e.isFile()) {
        if (tripOnly && !relDir) continue; // loose files in the root belong to no trip
        const ext = path.extname(e.name).toLowerCase();
        if (!PHOTO_EXT.has(ext) && !VIDEO_EXT.has(ext)) continue;
        if (isPeoplePath(e.name)) {
          stats.skippedFiles++;
          continue;
        }
        files.push({ abs, relDir, name: e.name, stem: e.name.slice(0, e.name.length - ext.length), ext });
      }
    }
  }
  await rec(root);
  return { files, stats };
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function validGps(lat: number | null, lng: number | null): Gps | null {
  if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

/** ISO 6709 "+48.8584+002.2945+035.000/" (QuickTime GPSCoordinates / ©xyz) */
function parseIso6709(s: string): Gps | null {
  const m = /([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)/.exec(s);
  return m ? validGps(Number(m[1]), Number(m[2])) : null;
}

function wallOf(v: unknown): number | null {
  if (!v) return null;
  if (typeof v === "object") {
    const o = v as { year?: number; month?: number; day?: number; hour?: number; minute?: number; second?: number };
    if (o.year != null && o.month != null && o.day != null) return Date.UTC(o.year, o.month - 1, o.day, o.hour ?? 0, o.minute ?? 0, Math.floor(o.second ?? 0));
  }
  if (typeof v === "string") {
    const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(v);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  }
  return null;
}

const metaCache = new Map<string, Meta>();

/**
 * `et` lets a caller use its own ExifTool instance (longer timeouts, restartable). With `strict` a failed read
 * throws instead of looking like "no GPS, no time", so callers can retry rather than act on a bad read.
 */
export async function readMeta(f: LocalFile, et: Pick<typeof exiftool, "read"> = exiftool, strict = false): Promise<Meta> {
  const hit = metaCache.get(f.abs);
  if (hit) return hit;
  let out: Meta = { gps: null, wallMs: null };
  try {
    const t = (await et.read(f.abs)) as unknown as Record<string, unknown>;
    let gps = validGps(num(t.GPSLatitude), num(t.GPSLongitude));
    if (!gps && typeof t.GPSCoordinates === "string") gps = parseIso6709(t.GPSCoordinates);
    // videos: the local creation date (QuickTime Keys) beats the UTC CreateDate
    const wall = wallOf(t.DateTimeOriginal) ?? wallOf(t.CreationDate) ?? wallOf(t.ContentCreateDate) ?? wallOf(t.CreateDate) ?? wallOf(t.MediaCreateDate);
    out = { gps, wallMs: wall };
  } catch (err) {
    if (strict) throw err;
    /* unreadable file: no GPS, no time */
  }
  metaCache.set(f.abs, out);
  return out;
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

export const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export async function closeExiftool(): Promise<void> {
  await exiftool.end();
}

export { exiftool };

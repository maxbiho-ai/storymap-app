/**
 * StoryMap archive importer: bulk-import the edited camera photos of a Lightroom trip folder.
 *
 *   npm run import:trip -- --dir "D:\Photki\איסלנד" --dry-run
 *   npm run import:trip -- --dir "D:\Photki\איסלנד" --ai --limit=20
 *
 * Places (migration 012 required for real imports):
 *   - location_name is always a clean English place ("Keukenhof Gardens, Lisse, Netherlands"), never the raw folder text;
 *     the folder path itself goes to the admin-only source_folder column.
 *   - GPS (EXIF, neighbours' EXIF, Mapbox) must lie in the expected country (country polygons). Corrupted EXIF GPS from
 *     older cameras is discarded; the photo then gets a valid neighbour's GPS or Gemini's landmark geocode
 *     (gps_source = 'ai_geocoded'). The dry run stays offline: it shows locally cleaned names and Mapbox places.
 *
 * SAFETY: the archive is only ever READ (readdir / stat / read). Nothing is written, moved,
 * renamed or deleted on disk. All output goes to Supabase Storage + the photos table.
 *
 * Flags
 *   --dir <path>          trip folder to scan recursively (required)
 *   --dry-run             print what would happen (matches, keys, GPS tier, place); upload nothing
 *   --force               re-upload even if the source file is unchanged
 *   --limit=<n>           process only the first n matched photos
 *   --ai                  Gemini title + tags (no story), ~4s pacing, retry with backoff on 429
 *   --max-mb=<n>          size target for the stored main file (default 1.5, 0 = off: 3840px q92 4:4:4)
 *   --allow-faces         import photos with recognizable human faces too (skipped by default)
 *   --max-ai-calls=<n>    stop cleanly after n Gemini calls in this run (default 200, 0 = no cap); re-run to resume
 *   --after=<source_key>  with --prune-faces: only check pins whose source_key sorts after this one (resume)
 *   --prune-faces         audit pins already imported from --dir for recognizable faces; with --dry-run only lists them,
 *                         otherwise deletes the flagged pins (row + image + thumbnail)
 *   --timelapse-hero      import the middle frame of each timelapse / sequence folder (#timelapse); folders are skipped otherwise
 *   --include-flights     import Flight / Ben Gurion folders at the arrival airport + #flight #aerial
 *   --country=<name>      country when it can't be read from the folder names (e.g. "Norway")
 *   --email=<address>     owner account (default maxbiho@gmail.com)
 *   --owner-id=<uuid>     owner by id instead of email
 */
import { createHash, randomUUID } from "node:crypto";
import { promises as fs, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import exifr from "exifr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { aiEnrich, sanitizeTags, timeBasedTags } from "@/lib/server/ai";
import { geminiJson } from "@/lib/server/gemini";
import { r2DeleteAll, r2Put, r2PublicUrl } from "@/lib/server/r2";
import { resolveTakenAt } from "@/lib/time";
import {
  COUNTRIES,
  resolveCountry,
  folderQueries,
  placeLabel,
  geocodeWithGuard,
  type Geo,
  detectTimelapse,
  timelapseHero,
  placeFromFolders,
  scanArchive,
  walk,
  type Candidate,
  type Country,
  type ScanFile,
  countryFromTripName,
} from "./lib/archive";
import { canonicalCountry } from "@/lib/countries";
import { isPeoplePath } from "./lib/peopleFilter";
import { aiPlaces, inCountry, loadCountryPolygons, looksClean, stripFolderClutter, type PlaceAnswer } from "./lib/places";

// ---------------------------------------------------------------------------
// CLI + env
// ---------------------------------------------------------------------------

interface Args {
  dir: string;
  dryRun: boolean;
  force: boolean;
  limit: number;
  ai: boolean;
  maxMb: number;
  includeFlights: boolean;
  allowFaces: boolean;
  timelapseHero: boolean;
  pruneFaces: boolean;
  maxAiCalls: number;
  after: string | null;
  country: string | null;
  email: string;
  ownerId: string | null;
}

function parseArgs(argv: string[]): Args {
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq > 0) flags.set(a.slice(2, eq), a.slice(eq + 1));
    else if (argv[i + 1] && !argv[i + 1].startsWith("--") && !BOOL_FLAGS.has(a.slice(2))) flags.set(a.slice(2), argv[++i]);
    else flags.set(a.slice(2), true);
  }
  const str = (k: string) => (typeof flags.get(k) === "string" ? (flags.get(k) as string) : null);
  const dir = str("dir");
  if (!dir) fail('Missing --dir. Example: npm run import:trip -- --dir "D:\\Photki\\Iceland" --dry-run');
  const limit = Number(str("limit") ?? 0);
  const maxMb = str("max-mb") == null ? 1.5 : Number(str("max-mb"));
  if (!Number.isFinite(limit) || limit < 0) fail("--limit must be a positive number");
  if (!Number.isFinite(Number(str("max-ai-calls") ?? 200)) || Number(str("max-ai-calls") ?? 200) < 0) fail("--max-ai-calls must be a number (0 = no cap)");
  if (!Number.isFinite(maxMb) || maxMb < 0) fail("--max-mb must be a number (0 = off)");
  return {
    dir: dir!,
    dryRun: flags.has("dry-run"),
    force: flags.has("force"),
    limit,
    ai: flags.has("ai"),
    maxMb,
    includeFlights: flags.has("include-flights"),
    allowFaces: flags.has("allow-faces"),
    timelapseHero: flags.has("timelapse-hero"),
    pruneFaces: flags.has("prune-faces"),
    maxAiCalls: str("max-ai-calls") == null ? 200 : Number(str("max-ai-calls")),
    after: str("after"),
    country: str("country"),
    email: str("email") ?? "maxbiho@gmail.com",
    ownerId: str("owner-id"),
  };
}
const BOOL_FLAGS = new Set(["dry-run", "force", "ai", "include-flights", "allow-faces", "timelapse-hero", "prune-faces"]);

function fail(msg: string): never {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
}

/** Minimal .env loader (tsx does not read .env files) */
function loadEnv(): void {
  for (const name of [".env.local", ".env"]) {
    let text: string;
    try {
      text = readFileSync(path.resolve(process.cwd(), name), "utf8");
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// EXIF
// ---------------------------------------------------------------------------

interface Exif {
  lat: number | null;
  lng: number | null;
  wall: string | null; // camera wall clock "YYYY-MM-DDTHH:MM:SS"
  offset: string | null;
  make: string | null;
  model: string | null;
  lens: string | null;
  focal: number | null;
  aperture: number | null;
  shutter: string | null;
  iso: number | null;
}

const EMPTY_EXIF: Exif = { lat: null, lng: null, wall: null, offset: null, make: null, model: null, lens: null, focal: null, aperture: null, shutter: null, iso: null };

const exifCache = new Map<string, Exif>();

function wallClock(d: unknown): string | null {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
const cleanStr = (v: unknown) => (typeof v === "string" && v.replace(/\0/g, "").trim() ? v.replace(/\0/g, "").trim() : null);
const finite = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
function shutterText(s: number | null): string | null {
  if (!s || s <= 0) return null;
  return s >= 1 ? `${Number(s.toFixed(1))}s` : `1/${Math.round(1 / s)}`;
}

async function readExif(file: ScanFile): Promise<Exif> {
  const hit = exifCache.get(file.abs);
  if (hit) return hit;
  let out = EMPTY_EXIF;
  try {
    const d = await exifr.parse(file.abs, {
      gps: true,
      tiff: true,
      exif: true,
      ifd1: false,
      xmp: false,
      icc: false,
      iptc: false,
      pick: ["latitude", "longitude", "DateTimeOriginal", "CreateDate", "OffsetTimeOriginal", "Make", "Model", "LensModel", "FocalLength", "FNumber", "ExposureTime", "ISO"],
    });
    if (d) {
      const lat = finite(d.latitude);
      const lng = finite(d.longitude);
      const offset = cleanStr(d.OffsetTimeOriginal);
      out = {
        lat: lat != null && lng != null && !(lat === 0 && lng === 0) ? lat : null,
        lng: lat != null && lng != null && !(lat === 0 && lng === 0) ? lng : null,
        wall: wallClock(d.DateTimeOriginal) ?? wallClock(d.CreateDate),
        offset: offset && /^[+-]\d{2}:\d{2}$/.test(offset) ? offset : null,
        make: cleanStr(d.Make),
        model: cleanStr(d.Model),
        lens: cleanStr(d.LensModel),
        focal: finite(d.FocalLength),
        aperture: finite(d.FNumber),
        shutter: shutterText(finite(d.ExposureTime)),
        iso: finite(d.ISO) == null ? null : Math.round(d.ISO),
      };
    }
  } catch {
    /* unreadable EXIF: treated as empty */
  }
  exifCache.set(file.abs, out);
  return out;
}

/** The export first, then older versions / originals / raws fill whatever it lacks */
async function mergedExif(c: Candidate): Promise<Exif> {
  const order = [c.file, ...[...c.siblings].sort((a, b) => b.mtimeMs - a.mtimeMs)];
  const merged: Exif = { ...EMPTY_EXIF };
  for (const f of order) {
    const e = await readExif(f);
    for (const k of Object.keys(merged) as (keyof Exif)[]) {
      if (merged[k] == null && e[k] != null) (merged as unknown as Record<string, unknown>)[k] = e[k];
    }
    if (merged.lat != null && merged.wall && merged.model) break;
  }
  // a GPS pair must come from one file
  return merged;
}

const wallMs = (w: string) => Date.parse(`${w}Z`);

// ---------------------------------------------------------------------------
// Mapbox geocoding (cached)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Location: 3 tiers
// ---------------------------------------------------------------------------

/**
 * exif = own GPS; phone / folder_exif_match = GPS of the closest photo in the same folder; folder = Mapbox on folder names;
 * ai_geocoded = Gemini landmark geocode after the EXIF GPS was found outside the expected country (corrupted). Saved as gps_source.
 */
type Tier = "exif" | "phone" | "folder_exif_match" | "folder" | "ai_geocoded";
interface Located {
  lat: number;
  lng: number;
  tier: Tier;
  /** Raw place label from the folders (cleaned into location_name by publicName) */
  name: string | null;
  /** Folder place label (title fallback) */
  label: string | null;
  /** Canonical country the photo must be in (null = unknown) */
  country: string | null;
  note: string;
}

// ---------------------------------------------------------------------------
// Gemini place answers per folder (real imports only): clean English name, country, landmark coordinates
// ---------------------------------------------------------------------------

let aiPlacesOn = false;
let tripRoot = "";
const folderAi = new Map<string, Promise<PlaceAnswer | null>>();

function askAi(c: Candidate, res: Resolution | null, raw: string | null): Promise<PlaceAnswer | null> {
  if (!aiPlacesOn) return Promise.resolve(null);
  let p = folderAi.get(c.file.relDir);
  if (!p) {
    const folders = [tripRoot, c.file.relDir].filter(Boolean).join("/");
    p = aiPlaces([{ key: "p", raw: raw || folders, folders, country: canonicalCountry(res?.country.name) ?? res?.country.name ?? null }], {
      batchSize: 1,
      timeoutMs: CLI_AI_TIMEOUT_MS,
      beforeCall: async () => {
        countAiCall();
        await paceAi();
      },
      log: (m) => {
        if (!/Gemini places:/.test(m)) console.log(m);
      },
    }).then((m) => m.get("p") ?? null);
    folderAi.set(c.file.relDir, p);
  }
  return p;
}

/**
 * The public location_name: never the raw folder text. "day2 - Keukenhof - פארק הפרחים, טיול לאמסטרדם" →
 * "Keukenhof Gardens, Lisse, Netherlands". Plain folder clutter is stripped locally; anything with non-Latin words, an
 * unknown country or folder joins goes to Gemini (real imports). The dry run shows the locally stripped name.
 */
async function publicName(c: Candidate, res: Resolution | null, raw: string | null): Promise<string | null> {
  const country = canonicalCountry(res?.country.name);
  if (!raw) return country;
  const det = stripFolderClutter(raw);
  if (!det.needsAi && det.name && looksClean(det.name) && country && det.name.endsWith(country)) return det.name;
  const ai = await askAi(c, res, raw);
  if (ai?.name) return ai.name;
  const name = det.name && looksClean(det.name) ? det.name : null;
  return [name, country && !name?.endsWith(country) ? country : null].filter(Boolean).join(", ") || null;
}

const folderExifByDir = new Map<string, { file: ScanFile; exif: Exif; phone: boolean }[]>();
const folderGeo = new Map<string, { geo: Geo | null; q: string; fallback: boolean }>();
interface Resolution {
  country: Country;
  city: string | null;
  /** Index of the matching folder inside the photo's relDir (-1 = trip name / path above, or --country) */
  relIdx: number;
}
const relDepth = (relDir: string) => (relDir ? relDir.split("/").length : 0);
const PHONE_NAME = /^\d{8}[_-]\d{6}/;
const GPS_SOURCE_EXT = new Set([".jpg", ".jpeg", ".nef", ".nrw", ".dng", ".cr2", ".cr3", ".arw", ".raf", ".orf", ".rw2", ".heic", ".tif", ".tiff"]);

/** Every GPS-enabled photo of one folder, whatever the camera (Nikon Z7 II DSC_*, phones, raws) */
async function gpsPhotosInDir(dir: string, byDir: Map<string, ScanFile[]>) {
  let cached = folderExifByDir.get(dir);
  if (!cached) {
    cached = [];
    for (const f of byDir.get(dir) ?? []) {
      const e = await readExif(f);
      if (e.lat != null && e.lng != null) cached.push({ file: f, exif: e, phone: PHONE_NAME.test(f.stem) });
    }
    folderExifByDir.set(dir, cached);
  }
  return cached;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

async function locate(c: Candidate, exif: Exif, filesByDir: Map<string, ScanFile[]>, rootAbs: string, res: Resolution | null): Promise<Located | null> {
  const country = res?.country ?? null;
  const place = placeFromFolders(c.file.relDir);
  const label = place.label && place.kind !== "flight" ? place.label : null;
  const nameFor = (spot: string | null) => placeLabel(spot, country, res && res.relIdx < relDepth(c.file.relDir) - 1 ? res.city : null);

  // The country the GPS must fall in: the folders' country, or (ad-hoc trip names like "טיול לאמסטרדם") Gemini's
  const expected = canonicalCountry(country?.name) ?? (await askAi(c, res, nameFor(label)))?.country ?? null;
  // Older cameras (Nikon D7100, Canon S3 IS) wrote corrupted GPS: Keukenhof in Wyoming. Flight shots may be anywhere.
  const valid = (lat: number, lng: number) => c.flight || !expected || inCountry(expected, lat, lng);
  let rejected: string | null = null;

  // Tier 1: GPS in the JPG itself (or its original / raw), if it lies in the expected country
  if (exif.lat != null && exif.lng != null) {
    if (valid(exif.lat, exif.lng)) return { lat: exif.lat, lng: exif.lng, tier: "exif", name: nameFor(label), label, country: expected, note: "EXIF GPS" };
    rejected = `EXIF GPS ${exif.lat.toFixed(4)}, ${exif.lng.toFixed(4)} is outside ${expected}: discarded`;
  }

  // Tier 2 (priority 1 fallback): GPS from the same folder. A Nikon Z6 II file (THL_*) has none, but the Z7 II
  // files (DSC_*) next to it do: take the one whose capture time is closest. No timestamp (or none to compare)
  // → the folder's median GPS. Neighbours with corrupted GPS are left out.
  const pool = (await gpsPhotosInDir(c.file.relDir, filesByDir)).filter((p) => valid(p.exif.lat!, p.exif.lng!));
  const pre = rejected ? `${rejected}; ` : "";
  if (pool.length) {
    const t = exif.wall ? wallMs(exif.wall) : null;
    const timed = t == null ? [] : pool.filter((p) => p.exif.wall).map((p) => ({ p, dt: Math.abs(wallMs(p.exif.wall!) - t) })).sort((a, b) => a.dt - b.dt);
    if (timed.length) {
      const { p, dt } = timed[0];
      return { lat: p.exif.lat!, lng: p.exif.lng!, tier: p.phone ? "phone" : "folder_exif_match", name: nameFor(label), label, country: expected, note: `${pre}${p.phone ? "phone" : "folder EXIF"} ${p.file.name} (${Math.round(dt / 60000)} min)` };
    }
    return { lat: median(pool.map((p) => p.exif.lat!)), lng: median(pool.map((p) => p.exif.lng!)), tier: "folder_exif_match", name: nameFor(label), label, country: expected, note: `${pre}folder median of ${pool.length} GPS photos (no timestamp)` };
  }

  // Tier 3a: corrupted or missing GPS → Gemini landmark geocode of the folder's place (real imports; the dry run shows
  // Mapbox). Gemini reads Hebrew / Russian folder words and trip names that the Mapbox text search cannot.
  if (place.kind !== "flight") {
    const ai = await askAi(c, res, nameFor(label));
    if (ai?.lat != null && ai.lng != null && valid(ai.lat, ai.lng)) {
      return { lat: ai.lat, lng: ai.lng, tier: "ai_geocoded", name: ai.name, label, country: expected ?? ai.country, note: `${pre}Gemini "${ai.name}"` };
    }
  }

  // Tier 3: folder names → Mapbox (country-filtered, outlier-guarded), one lookup per subfolder
  if (!country || !res) return null;
  const token = process.env.MAPBOX_TOKEN || process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
  if (!token) fail("No Mapbox token: set NEXT_PUBLIC_MAPBOX_TOKEN in .env.local");
  const cacheKey = `${rootAbs}|${place.from}|${place.kind}`;
  let hit = folderGeo.get(cacheKey);
  if (!hit) {
    let queries: string[];
    if (place.kind === "flight") queries = [`${country.airport}, ${country.name}`];
    else queries = folderQueries(c.file.relDir ? c.file.relDir.split("/") : [], { country, city: res.city, relIdx: res.relIdx });
    const g = await geocodeWithGuard(queries, { country, city: res.city }, token!);
    hit = { geo: g?.geo ?? null, q: g?.used ?? "", fallback: g?.fallback ?? false };
    folderGeo.set(cacheKey, hit);
  }
  const { geo, q: used, fallback } = hit;
  if (!geo) return null;
  // Mapbox without an ISO filter (ad-hoc trip "countries") once put Keukenhof in Wyoming: never save a pin outside the country
  if (!valid(geo.lat, geo.lng)) {
    hit.geo = null;
    return null;
  }
  const nm = place.kind === "flight" ? `${country.airport}` : fallback ? placeLabel(label, country, res.city) ?? used : used;
  return { lat: geo.lat, lng: geo.lng, tier: "folder", name: nm, label, country: expected, note: `${pre}Mapbox "${used}"${fallback ? " (outlier/none → city/country fallback)" : ""}` };
}

// ---------------------------------------------------------------------------
// Image pipeline
// ---------------------------------------------------------------------------

interface Encoded {
  main: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  quality: number;
  edge: number;
}

/** 2560px for pre-2020 photos, 3840px for 2020+ (and when the date is unknown) */
function edgeFor(wall: string | null): number {
  const y = wall ? Number(wall.slice(0, 4)) : NaN;
  return Number.isFinite(y) && y < 2020 ? 2560 : 3840;
}

async function encode(buf: Buffer, wall: string | null, maxMb: number): Promise<Encoded> {
  const base = sharp(buf, { failOn: "error" }).rotate();
  const thumb = await base.clone().resize({ width: 480, height: 480, fit: "inside", withoutEnlargement: true }).withIccProfile("srgb").jpeg({ quality: 80, mozjpeg: true }).toBuffer();

  const encodeAt = (edge: number, quality: number) =>
    base
      .clone()
      .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true, kernel: "lanczos3" })
      .withIccProfile("srgb") // sRGB, and no EXIF/GPS in the public file
      .jpeg({ quality, mozjpeg: true, chromaSubsampling: "4:4:4", progressive: true })
      .toBuffer({ resolveWithObject: true });

  let edge = edgeFor(wall);
  if (maxMb <= 0) {
    const { data, info } = await encodeAt(3840, 92);
    return { main: data, thumb, width: info.width, height: info.height, quality: 92, edge: 3840 };
  }
  const limit = maxMb * 1024 * 1024;
  let last: { data: Buffer; info: sharp.OutputInfo; quality: number } | null = null;
  for (let shrink = 0; shrink < 5; shrink++) {
    for (const quality of [85, 80, 75]) {
      const r = await encodeAt(edge, quality);
      last = { ...r, quality };
      if (r.data.byteLength <= limit) return { main: r.data, thumb, width: r.info.width, height: r.info.height, quality, edge };
    }
    edge = Math.round(edge * 0.88); // still too big at q75: a slightly smaller canvas
  }
  return { main: last!.data, thumb, width: last!.info.width, height: last!.info.height, quality: last!.quality, edge };
}

// ---------------------------------------------------------------------------
// Gemini: title + tags only, paced, retried on 429
// ---------------------------------------------------------------------------

/** Fast model for batch work: no heavy-model rate limits or timeouts */
const CLI_GEMINI_MODEL = "gemini-2.5-flash";
let aiCalls = 0;
let aiCap = 200;
class AiCapReached extends Error {}
let PROJECT_MODEL: string | undefined; // set in main(): what the app itself uses (may be unset = its default)
let modelSwitched = false;
/** Google retires models for new keys (HTTP 404): fall back once to the project's own model */
function fallbackModel(msg: string): boolean {
  if (modelSwitched || !/HTTP 404/.test(msg)) return false;
  modelSwitched = true;
  if (PROJECT_MODEL) process.env.GEMINI_MODEL = PROJECT_MODEL;
  else delete process.env.GEMINI_MODEL;
  console.warn(`    ${CLI_GEMINI_MODEL} is not available for this API key: falling back to ${PROJECT_MODEL ?? "the app default model"}`);
  return true;
}
/** Counts every Gemini request (retries included); throws once the --max-ai-calls cap is used up */
function countAiCall(): void {
  if (aiCap > 0 && aiCalls >= aiCap) throw new AiCapReached(`AI call cap (${aiCap}) reached`);
  aiCalls++;
}

const AI_PACE_MS = 4000;
let lastAiAt = 0;

async function paceAi(): Promise<void> {
  const wait = lastAiAt + AI_PACE_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastAiAt = Date.now();
}
const isRateLimit = (msg: string) => /429|RESOURCE_EXHAUSTED|rate/i.test(msg);
/** Timeouts / aborted or dropped connections: retried once */
const isTransient = (err: unknown) => {
  const e = err as { name?: string; message?: string; cause?: { code?: string } };
  return /TimeoutError|AbortError/.test(e?.name ?? "") || /aborted|timeout|timed out|fetch failed|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket/i.test(`${e?.message ?? ""} ${e?.cause?.code ?? ""}`);
};
/** CLI Gemini calls may take longer than the web routes' 8s */
const CLI_AI_TIMEOUT_MS = 30_000;

/** Lightweight vision check (no --ai): true / false, or null if Gemini could not answer */
async function faceCheck(thumb: Buffer): Promise<boolean | null> {
  let retriedTransient = false;
  for (let attempt = 0; attempt < 6; attempt++) {
    countAiCall();
    await paceAi();
    try {
      const r = await geminiJson<{ intentional_people_photo?: boolean }>(
        [
          { inline_data: { mime_type: "image/jpeg", data: thumb.toString("base64") } },
          { text: "intentional_people_photo: true if people are the deliberate subject (selfie, posed portrait, group / friends shot, close-up of a face); false for landscapes, wildlife, architecture and street scenes where people are only incidental passersby (e.g. a woman walking down a street, tiny distant figures)." },
        ],
        { type: "OBJECT", properties: { intentional_people_photo: { type: "BOOLEAN" } }, required: ["intentional_people_photo"] },
        CLI_AI_TIMEOUT_MS,
        CLI_AI_TIMEOUT_MS,
      );
      return typeof r.intentional_people_photo === "boolean" ? r.intentional_people_photo : null;
    } catch (err) {
      const msg = String((err as Error).message ?? err);
      if (isRateLimit(msg) && attempt < 5) {
        const backoff = Math.min(60_000, AI_PACE_MS * 2 ** (attempt + 1));
        console.log(`    Gemini rate limit, retrying in ${Math.round(backoff / 1000)}s…`);
        await sleep(backoff);
        continue;
      }
      if (fallbackModel(msg)) continue;
      if (!retriedTransient && isTransient(err)) {
        retriedTransient = true;
        console.log(`    Gemini timeout/network error (${msg.slice(0, 60)}), retrying once…`);
        await sleep(AI_PACE_MS);
        continue;
      }
      console.warn(`    Face check failed (${msg.slice(0, 120)})`);
      return null;
    }
  }
  return null;
}

async function aiTitleTags(thumb: Buffer, takenAt: string | null, lat: number, lng: number, locationName: string | null, extra: string[], detectFaces: boolean) {
  const wait = lastAiAt + AI_PACE_MS - Date.now();
  if (wait > 0) await sleep(wait);
  let retriedTransient = false;
  for (let attempt = 0; attempt < 6; attempt++) {
    countAiCall();
    lastAiAt = Date.now();
    try {
      const r = await aiEnrich({ imageB64: thumb.toString("base64"), takenAt, lat, lng, locationName, title: null, story: null, detectFaces }, extra, CLI_AI_TIMEOUT_MS, { rethrow: true, capMs: CLI_AI_TIMEOUT_MS });
      return { title: r.titleGenerated ? r.title : null, tags: r.tags, ai: r.tagged, hasFaces: r.hasFaces };
    } catch (err) {
      const msg = String((err as Error).message ?? err);
      if (/429|RESOURCE_EXHAUSTED|rate/i.test(msg) && attempt < 5) {
        const backoff = Math.min(60_000, AI_PACE_MS * 2 ** (attempt + 1));
        console.log(`    Gemini rate limit, retrying in ${Math.round(backoff / 1000)}s…`);
        await sleep(backoff);
        continue;
      }
      if (fallbackModel(msg)) continue;
      if (!retriedTransient && isTransient(err)) {
        retriedTransient = true;
        console.log(`    Gemini timeout/network error (${msg.slice(0, 60)}), retrying once…`);
        await sleep(AI_PACE_MS);
        continue;
      }
      console.warn(`    Gemini failed (${msg.slice(0, 120)}): using time-based tags`);
      break;
    }
  }
  return { title: null as string | null, tags: timeBasedTags({ takenAt, lat, lng }, extra).tags, ai: false, hasFaces: null as boolean | null };
}

// ---------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------

// Image files live in Cloudflare R2: <owner>/<id>_<fingerprint>.jpg (+ _thumb.jpg)

interface ExistingRow {
  id: string;
  storage_path: string;
}

async function findOwner(db: SupabaseClient, args: Args): Promise<string> {
  if (args.ownerId) return args.ownerId;
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`Could not look up ${args.email}: ${error.message}`);
    const u = data.users.find((x) => x.email?.toLowerCase() === args.email.toLowerCase());
    if (u) return u.id;
    if (data.users.length < 200) break;
  }
  return fail(`No StoryMap account with the email ${args.email} (sign in once in the app first).`);
}

async function loadExisting(db: SupabaseClient, owner: string): Promise<Map<string, ExistingRow>> {
  const map = new Map<string, ExistingRow>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("photos").select("id, storage_path, source_key").eq("user_id", owner).not("source_key", "is", null).range(from, from + 999);
    if (error) {
      if (/source_key/.test(error.message)) fail("The photos.source_key column is missing: run supabase/migrations/008_archive_source_key.sql in the Supabase SQL Editor first.");
      fail(`Could not read existing photos: ${error.message}`);
    }
    for (const r of data ?? []) map.set(r.source_key as string, { id: r.id as string, storage_path: r.storage_path as string });
    if ((data?.length ?? 0) < 1000) break;
  }
  return map;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

type Action = "new" | "update" | "unchanged" | "new?" | "skip";
interface Row {
  cand: Candidate;
  action: Action;
  tier: string;
  place: string;
  note: string;
}

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Audit (and delete) already-imported pins of a trip folder that show recognizable faces */
async function pruneFaces(args: Args, tripName: string): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) fail("--prune-faces needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  if (!process.env.GEMINI_API_KEY) fail("--prune-faces needs GEMINI_API_KEY in .env.local");
  const db = createClient(url!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  const owner = await findOwner(db, args);

  // source_key = "<trip-folder>/..." (lowercase, NFC); escape LIKE wildcards in the folder name
  const prefix = `${tripName.normalize("NFC").toLowerCase()}/`;
  const pattern = prefix.replace(/[\\%_]/g, (c) => `\\${c}`) + "%";
  type Pin = { id: string; source_key: string; title: string | null; location_name: string | null; storage_path: string; thumb_url: string | null; photo_url: string };
  const pins: Pin[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("photos")
      .select("id, source_key, title, location_name, storage_path, thumb_url, photo_url")
      .eq("user_id", owner)
      .like("source_key", pattern)
      .gt("source_key", args.after ?? "")
      .order("source_key")
      .range(from, from + 999);
    if (error) {
      if (/source_key/.test(error.message)) fail("The photos.source_key column is missing: run supabase/migrations/008_archive_source_key.sql first.");
      fail(`Could not read photos: ${error.message}`);
    }
    pins.push(...((data ?? []) as Pin[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  console.log(`StoryMap face audit ${args.dryRun ? "(DRY RUN, nothing is deleted)" : "(DELETES flagged pins)"}`);
  console.log(`  ${pins.length} imported pins with source_key "${prefix}…" for this account\n`);

  const flagged: Pin[] = [];
  const unchecked: Pin[] = [];
  let n = 0;
  let capHit = false;
  let lastChecked: string | null = null;
  for (const p of pins) {
    n++;
    const img = p.thumb_url ?? p.photo_url;
    let faces: boolean | null = null;
    for (let tryNo = 0; tryNo < 2 && faces === null; tryNo++) {
      try {
        const res = await fetch(img, { signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        faces = await faceCheck(Buffer.from(await res.arrayBuffer()));
        break;
      } catch (err) {
        if (err instanceof AiCapReached) {
          capHit = true;
          break;
        }
        console.warn(`    could not load ${img}: ${(err as Error).message}${tryNo === 0 ? " (retrying once)" : ""}`);
      }
    }
    if (capHit) {
      n--;
      break;
    }
    lastChecked = p.source_key;
    if (faces === true) flagged.push(p);
    else if (faces === null) unchecked.push(p);
    console.log(`[${n}/${pins.length}] ${p.source_key}: ${faces === true ? "FACES" : faces === null ? "unchecked" : "ok"}`);
  }

  if (capHit) {
    console.log(`\n⏸ Stopped: reached --max-ai-calls=${aiCap} (${aiCalls} Gemini calls) after checking ${n} of ${pins.length} pins.`);
    console.log(`  Resume with: --after="${lastChecked ?? args.after ?? ""}"`);
  }
  console.log(`\nFlagged as having recognizable human faces: ${flagged.length}`);
  flagged.forEach((p, i) => console.log(`  ${i + 1}. id=${p.id}\n     source_key=${p.source_key}\n     title=${p.title ?? "-"}  location=${p.location_name ?? "-"}`));
  if (unchecked.length) {
    console.log(`\nCould not be checked (not touched, re-run to retry): ${unchecked.length}`);
    unchecked.forEach((p) => console.log(`  - ${p.source_key}`));
  }
  if (args.dryRun || !flagged.length) {
    console.log(args.dryRun ? "\nDry run: nothing was deleted." : "\nNothing to remove.");
    return;
  }

  let removed = 0;
  for (const p of flagged) {
    // row first (likes/comments cascade), then the files
    const { error } = await db.from("photos").delete().eq("id", p.id).eq("user_id", owner);
    if (error) {
      console.error(`  ✖ ${p.source_key}: ${error.message}`);
      continue;
    }
    await r2DeleteAll([p.storage_path, p.storage_path.replace(/\.jpg$/i, "_thumb.jpg")]).catch((fe: Error) =>
      console.warn(`  ! ${p.source_key}: row deleted, files could not be removed (${fe.message})`),
    );
    removed++;
  }
  console.log(`\nRemoved ${removed} of ${flagged.length} pins (rows + image + thumbnail files).`);
  if (removed < flagged.length) process.exitCode = 1;
}

async function main() {
  loadEnv();
  PROJECT_MODEL = process.env.GEMINI_MODEL;
  process.env.GEMINI_MODEL = CLI_GEMINI_MODEL; // CLI only: the web app keeps its own model
  const args = parseArgs(process.argv.slice(2));
  aiCap = args.maxAiCalls;
  const root = path.resolve(args.dir);
  const st = await fs.stat(root).catch(() => null);
  if (!st?.isDirectory()) fail(`Not a folder: ${root}`);
  const tripName = path.basename(root);
  tripRoot = tripName.normalize("NFC");
  loadCountryPolygons();
  if (args.pruneFaces) return pruneFaces(args, tripName);

  console.log(`StoryMap archive import ${args.dryRun ? "(DRY RUN, nothing is uploaded)" : ""}`);
  console.log(`  folder : ${root}  (read-only: no file on disk is modified, moved or deleted)`);
  console.log(`  options: ai=${args.ai} max-mb=${args.maxMb || "off"} force=${args.force} flights=${args.includeFlights}${args.limit ? ` limit=${args.limit}` : ""}\n`);

  const allFiles = await walk(root);
  // personal / group folders and files (team, group, friends, we, selfie, ...) are dropped before any EXIF read or upload
  const files = allFiles.filter((f) => !isPeoplePath(f.relDir ? `${f.relDir}/${f.name}` : f.name));
  if (files.length < allFiles.length) console.log(`  skipped ${allFiles.length - files.length} files in personal / group folders or named like selfies, portraits, team, friends…`);
  const scan = scanArchive(files, tripName, args.includeFlights);
  // Every photo-like file per folder: the pool the GPS fallback draws from
  const filesByDir = new Map<string, ScanFile[]>();
  for (const f of files) {
    if (!GPS_SOURCE_EXT.has(f.ext)) continue;
    const l = filesByDir.get(f.relDir) ?? [];
    l.push(f);
    filesByDir.set(f.relDir, l);
  }
  // Timelapse / panorama sequence folders: skipped, or just their middle frame
  const tl = await detectTimelapse(files, tripName);
  let list = scan.candidates.filter((c) => !tl.has(c.file.relDir));
  const tlPhotos = scan.candidates.length - list.length;
  if (args.timelapseHero) {
    for (const t of tl.values()) {
      const hero = timelapseHero(t, tripName);
      if (!hero.flight || args.includeFlights) list.push(hero);
    }
    list.sort((a, b) => a.key.localeCompare(b.key));
  }
  if (args.limit) list = list.slice(0, args.limit);
  console.log(`  scanned ${files.length} files → ${scan.candidates.length} edited photos (skipped: ${scan.skipped.phone} phone, ${scan.skipped.unedited} unedited, ${scan.skipped.superseded} older versions)`);
  if (tl.size) {
    console.log(`  timelapse / sequence folders: ${tl.size} ${args.timelapseHero ? "(middle frame of each imported with #timelapse)" : "skipped (use --timelapse-hero to import one frame each)"}`);
    for (const t of tl.values()) console.log(`    - ${t.relDir || tripName}: ${t.frames.length} frames, ${t.why}`);
  }
  if (!list.length) {
    console.log("\nNothing to import.");
    return;
  }

  // country from the --dir path and each photo's folders
  const fullParts = root.split(path.sep).filter(Boolean);
  const forced = args.country ? COUNTRIES.find((c) => c.name.toLowerCase() === args.country!.toLowerCase()) ?? { name: args.country, iso: "", airport: `international airport`, he: [] } : null;
  // Priority 2: the country in the root trip folder name ("Trip 49 - ... - South Korea") backs up the subfolders
  const rootCountry = countryFromTripName(tripName);
  const resolveOf = (c: Candidate): Resolution | null => {
    if (forced) return { country: forced, city: null, relIdx: -1 };
    const rel = c.file.relDir ? c.file.relDir.split("/") : [];
    const r = resolveCountry([...fullParts, ...rel]); // deepest folder wins, then up to the trip root
    if (r) return { country: r.country, city: r.city, relIdx: r.idx - fullParts.length };
    return rootCountry ? { country: rootCountry, city: null, relIdx: -1 } : null;
  };

  // Supabase (needed for upsert; in a dry run only to tell new from update)
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let db: SupabaseClient | null = null;
  let owner: string | null = null;
  let existing = new Map<string, ExistingRow>();
  if (url && serviceKey) {
    db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    owner = await findOwner(db, args);
    existing = await loadExisting(db, owner);
    if (!args.dryRun) {
      const { error } = await db.from("photos").select("source_folder, country, gps_source").limit(1);
      if (error) fail("The photos.source_folder / country / gps_source columns are missing: run supabase/migrations/012_photo_source_folder.sql in the Supabase SQL Editor first.");
    }
  } else if (!args.dryRun) {
    fail("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (Supabase → Project Settings → API → service_role).");
  } else {
    console.log("  (no SUPABASE_SERVICE_ROLE_KEY: the dry run can't tell new photos from updates)");
  }
  if (!args.dryRun && !args.allowFaces && !process.env.GEMINI_API_KEY) fail("The face check needs GEMINI_API_KEY in .env.local (or pass --allow-faces to import without it).");
  if (args.dryRun && !args.allowFaces) console.log("  (face check runs on real imports only; a dry run does not call Gemini)");
  if (args.ai && !process.env.GEMINI_API_KEY) console.warn("  ! --ai given but GEMINI_API_KEY is not set: titles will come from folder names, tags from the solar phase");

  const rows: Row[] = [];
  const stats = { new: 0, update: 0, unchanged: 0, skipped: 0, failed: 0, bytes: 0, faces: 0, faceUnknown: 0 };
  const faceFiles: string[] = [];
  const faceUnknownFiles: string[] = [];
  const tierCount: Record<string, number> = { exif: 0, phone: 0, folder_exif_match: 0, folder: 0, ai_geocoded: 0 };
  // Gemini cleans place names / geocodes corrupted GPS on real imports only (the dry run stays offline)
  aiPlacesOn = !args.dryRun && Boolean(process.env.GEMINI_API_KEY);
  const photographer = process.env.EXTERNAL_DEFAULT_PHOTOGRAPHER || "Max Bihovskiy";

  let i = 0;
  let capHit = false;
  for (const cand of list) {
    i++;
    const tag = `[${i}/${list.length}]`;
    const display = `${cand.file.relDir ? `${cand.file.relDir}/` : ""}${cand.file.name}`;
    try {
      const res = resolveOf(cand);
      const country = res?.country ?? null;
      const exif = await mergedExif(cand);
      const loc = await locate(cand, exif, filesByDir, root, res);
      const ex = existing.get(cand.key);

      if (!loc) {
        stats.skipped++;
        rows.push({ cand, action: "skip", tier: "-", place: "", note: country ? "no GPS and no folder place found" : "no GPS and no country in the folder names (use --country)" });
        console.log(`${tag} ${display}: skipped, ${rows.at(-1)!.note}`);
        continue;
      }
      tierCount[loc.tier]++;
      const placeName = await publicName(cand, res, loc.name);
      const sourceFolder = [tripRoot, cand.file.relDir].filter(Boolean).join("/");

      const buf = await fs.readFile(cand.file.abs); // read-only
      const fp = createHash("sha1").update(buf).digest("hex").slice(0, 10);
      const unchanged = ex && !args.force && ex.storage_path.includes(`_${fp}.jpg`);
      const action: Action = ex ? (unchanged ? "unchanged" : "update") : db ? "new" : "new?";
      const row: Row = { cand, action, tier: loc.tier, place: placeName ?? "", note: loc.note };
      rows.push(row);

      if (action === "unchanged") {
        stats.unchanged++;
        console.log(`${tag} ${display}: unchanged`);
        continue;
      }
      if (args.dryRun) {
        if (action === "update") stats.update++;
        else stats.new++;
        continue;
      }

      // ---- real import ----
      const enc = await encode(buf, exif.wall, args.maxMb);
      const taken = resolveTakenAt(exif.wall, exif.offset, loc.lat, loc.lng);
      const baseTags = [country?.name, cand.flight ? "flight" : null, cand.flight ? "aerial" : null, cand.timelapse ? "timelapse" : null]
        .filter((x): x is string => Boolean(x))
        .map((x) => x.toLowerCase().replace(/\s+/g, ""));
      let title: string | null = null;
      let tags: string[] = [];
      if (!ex) {
        // Title / tags / face check BEFORE anything is uploaded
        let faces: boolean | null = false;
        if (args.ai) {
          const r = await aiTitleTags(enc.thumb, taken.taken_at, loc.lat, loc.lng, placeName, baseTags, !args.allowFaces);
          title = r.title;
          tags = r.tags;
          if (!args.allowFaces) faces = r.hasFaces;
        } else {
          tags = timeBasedTags({ takenAt: taken.taken_at, lat: loc.lat, lng: loc.lng }, baseTags).tags;
          if (!args.allowFaces) faces = await faceCheck(enc.thumb);
        }
        if (faces === true) {
          stats.faces++;
          faceFiles.push(display);
          console.log(`${tag} ${display}: Skipped (human face detected)`);
          continue;
        }
        if (faces === null) {
          stats.faceUnknown++;
          faceUnknownFiles.push(display);
          console.log(`${tag} ${display}: Skipped (face check unavailable, will retry next run)`);
          continue;
        }
        title = title ?? loc.label; // no AI title: the folder's place name
        tags = sanitizeTags([...tags, ...baseTags.filter((t2) => t2 === "flight" || t2 === "aerial" || t2 === "timelapse")], 15);
      }
      stats.bytes += enc.main.byteLength;
      const id = ex?.id ?? randomUUID();
      const mainPath = `${owner}/${id}_${fp}.jpg`;
      const thumbPath = `${owner}/${id}_${fp}_thumb.jpg`;
      // Cloudflare R2 (same keys as before)
      const removeNew = () => r2DeleteAll([mainPath, thumbPath]).catch(() => 0);
      try {
        await Promise.all([r2Put(mainPath, enc.main), r2Put(thumbPath, enc.thumb)]);
      } catch (e) {
        await removeNew();
        throw new Error(`Storage upload failed: ${e instanceof Error ? e.message : String(e)}`);
      }
      const photoUrl = r2PublicUrl(mainPath);
      const thumbUrl = r2PublicUrl(thumbPath);
      const mb = (enc.main.byteLength / 1048576).toFixed(2);

      if (ex) {
        // Re-edit: swap the image files only. Likes, comments, title, tags and any manual location stay.
        const patch: Record<string, unknown> = { storage_provider: "r2", storage_keys: [mainPath, thumbPath], storage_path: mainPath, photo_url: photoUrl, thumb_url: thumbUrl, width: enc.width, height: enc.height, source_folder: sourceFolder };
        if (exif.make) patch.camera_make = exif.make;
        if (exif.model) patch.camera_model = exif.model;
        if (exif.lens) patch.lens = exif.lens;
        const { error } = await db!.from("photos").update(patch).eq("id", ex.id).eq("user_id", owner!);
        if (error) {
          await removeNew();
          throw new Error(`Database update failed: ${error.message}`);
        }
        // old files, after the row points at the new ones (same key on --force: already overwritten)
        if (ex.storage_path !== mainPath) await r2DeleteAll([ex.storage_path, ex.storage_path.replace(/\.jpg$/i, "_thumb.jpg")]).catch(() => 0);
        stats.update++;
        console.log(`${tag} ${display}: updated in place (${mb} MB, ${enc.width}x${enc.height}, q${enc.quality})`);
        continue;
      }

      const { error } = await db!.from("photos").insert({
        id,
        user_id: owner,
        photographer_name: photographer,
        source_key: cand.key,
        storage_provider: "r2",
        storage_keys: [mainPath, thumbPath],
        storage_path: mainPath,
        photo_url: photoUrl,
        thumb_url: thumbUrl,
        width: enc.width,
        height: enc.height,
        camera_make: exif.make,
        camera_model: exif.model,
        lens: exif.lens,
        focal_length: exif.focal,
        aperture: exif.aperture,
        shutter_speed: exif.shutter,
        iso: exif.iso,
        latitude: loc.lat,
        longitude: loc.lng,
        is_manual_location: false,
        location_name: placeName,
        source_folder: sourceFolder,
        country: loc.country,
        gps_source: loc.tier,
        taken_at: taken.taken_at,
        taken_tz: taken.taken_tz,
        title,
        description: null,
        story: "", // archive imports carry no story
        tags,
        is_private: false,
      });
      if (error) {
        await removeNew();
        throw new Error(`Database insert failed: ${error.message}`);
      }
      stats.new++;
      console.log(`${tag} ${display}: imported "${title ?? ""}" (${mb} MB, ${enc.width}x${enc.height}, q${enc.quality}, ${loc.tier})`);
    } catch (err) {
      if (err instanceof AiCapReached) {
        capHit = true;
        console.log(`${tag} ${display}: not processed, AI call cap reached`);
        break;
      }
      stats.failed++;
      console.error(`${tag} ${display}: FAILED ${(err as Error).message}`);
    }
  }

  // ---- report ----
  if (args.dryRun) {
    console.log("\n#   action     tier    file → canonical key");
    rows.forEach((r, n) => {
      const f = `${r.cand.file.relDir ? `${r.cand.file.relDir}/` : ""}${r.cand.file.name}`;
      console.log(`${String(n + 1).padEnd(3)} ${r.action.padEnd(10)} ${r.tier.padEnd(17)} ${short(f, 60)} → ${short(r.cand.key, 70)}`);
      console.log(`${" ".repeat(23)}${r.action === "skip" ? `✖ ${r.note}` : `📍 ${short(r.place, 50)}  (${r.note})`}`);
    });
  }
  const flightsSkipped = args.includeFlights ? [] : scan.flights;
  if (flightsSkipped.length) {
    const byDir = new Map<string, number>();
    flightsSkipped.forEach((f) => byDir.set(f.file.relDir || tripName, (byDir.get(f.file.relDir || tripName) ?? 0) + 1));
    console.log("\nFlight folders skipped (pass --include-flights to import them at the arrival airport):");
    byDir.forEach((n, d) => console.log(`  - ${d}: ${n} photo${n === 1 ? "" : "s"}`));
  }
  if (faceFiles.length) {
    console.log("\nSkipped (human face detected):");
    faceFiles.forEach((f) => console.log(`  - ${f}`));
  }
  if (faceUnknownFiles.length) {
    console.log("\nNot imported, face check unavailable (re-run to retry):");
    faceUnknownFiles.forEach((f) => console.log(`  - ${f}`));
  }
  console.log(`\nTimelapse / sequence folders ${args.timelapseHero ? "reduced to one frame" : "skipped"}: ${tl.size}${tlPhotos ? ` (${tlPhotos} edited photos inside)` : ""}. Photos with faces skipped: ${stats.faces}.`);
  if (capHit) {
    console.log(`\n⏸ Stopped: reached --max-ai-calls=${aiCap} (${aiCalls} Gemini calls) after ${i - 1} of ${list.length} photos. Nothing is half-uploaded; run the same command again to resume (finished photos show as unchanged and cost no AI calls).`);
  }
  console.log(
    `\nDone: ${stats.new} ${args.dryRun ? "to import" : "imported"}, ${stats.update} ${args.dryRun ? "to update" : "updated"}, ${stats.unchanged} unchanged, ${stats.skipped} without a location, ${stats.failed} failed.` +
      `  GPS tiers: EXIF ${tierCount.exif}, phone ${tierCount.phone}, folder-EXIF match ${tierCount.folder_exif_match}, folder name ${tierCount.folder}, AI geocoded (corrupted EXIF) ${tierCount.ai_geocoded}.` +
      (stats.bytes ? `  Uploaded ${(stats.bytes / 1048576).toFixed(1)} MB.` : ""),
  );
  if (stats.failed) process.exitCode = 1;
}

main().catch((err) => fail(String(err?.stack ?? err)));

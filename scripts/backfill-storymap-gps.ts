/**
 * Backfill GPS of photos that are already in StoryMap, without re-uploading anything to Cloudflare R2.
 * Run `npm run sync:gps -- --write` first so the local JPGs carry the inherited coordinates, then:
 *
 *   npm run backfill:gps -- --dir="D:\Photki" --trip-only             # dry run (default)
 *   npm run backfill:gps -- --dir="D:\Photki" --trip-only --commit    # UPDATEs the metadata columns
 *
 * Flags
 *   --dir=<path>    archive root, the folder that contains the "Trip …" folders (required)
 *   --trip-only     only scan immediate subfolders named "Trip …"
 *   --email=<addr>  owner account (default maxbiho@gmail.com)
 *   --commit        write to Supabase (default is a dry run; --dry-run is accepted too)
 *
 * Rows considered (owner's, not a manual location): latitude or longitude is null, or the coordinates are not from a
 * photo (gps_source "folder" = Mapbox folder geocode, "ai_geocoded" = Gemini landmark). Each row is matched to a
 * local JPG by its source_key (trip/subfolder/name without -Edit suffixes) or, failing that, by original file name
 * within the SAME top-level trip folder; the file whose DateTimeOriginal is closest to taken_at wins. If that file
 * now has valid EXIF GPS, only these columns change: latitude, longitude, country, gps_source ("exif"), taken_tz and,
 * when the old one is empty or cluttered, location_name. Images, titles, tags, likes and comments are never touched.
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { canonicalCountry } from "@/lib/countries";
import { timezoneAt, wallTimeToUtc } from "@/lib/time";
import { canonicalStem } from "./lib/archive";
import { closeExiftool, fail, isJpg, loadEnv, mapLimit, parseFlags, readMeta, walkLocal, type Gps, type LocalFile } from "./lib/localGps";
import { isPeoplePath } from "./lib/peopleFilter";
import { countryAt, isDirtyLocationName, loadCountryPolygons, looksClean, stripFolderClutter } from "./lib/places";

const MAX_GAP_MS = 36 * 3600 * 1000;

interface Row {
  id: string;
  source_key: string | null;
  taken_at: string | null;
  latitude: number | null;
  longitude: number | null;
  location_name: string | null;
  country: string | null;
  gps_source: string | null;
  is_manual_location: boolean | null;
}

interface Local {
  file: LocalFile;
  key: string;
  tripRoot: string;
  gps: Gps;
  wallMs: number | null;
}

const norm = (s: string) => s.normalize("NFC").toLowerCase();
const topFolder = (k: string) => norm(k.split("/")[0] ?? "");

async function findOwner(db: SupabaseClient, email: string): Promise<string> {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`Could not look up ${email}: ${error.message}`);
    const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    if (u) return u.id;
    if (data.users.length < 200) break;
  }
  return fail(`No StoryMap account with the email ${email}.`);
}

async function fetchRows(db: SupabaseClient, owner: string): Promise<Row[]> {
  const cols = "id, source_key, taken_at, latitude, longitude, location_name, country, gps_source, is_manual_location";
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("photos")
      .select(cols)
      .eq("user_id", owner)
      .or("latitude.is.null,longitude.is.null,gps_source.in.(folder,ai_geocoded)")
      .order("id")
      .range(from, from + 999);
    if (error) {
      if (/gps_source|country|source_key/.test(error.message)) fail("Columns source_key / country / gps_source are missing: run supabase/migrations/008 and 012 in the Supabase SQL Editor first.");
      fail(`Could not read photos: ${error.message}`);
    }
    rows.push(...((data ?? []) as Row[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  return rows.filter((r) => !r.is_manual_location);
}

/** taken_at (UTC instant) of a local file once the new coordinates give its timezone */
function localInstant(l: Local): number | null {
  if (l.wallMs == null) return null;
  const wall = new Date(l.wallMs).toISOString().slice(0, 19);
  const tz = timezoneAt(l.gps.lat, l.gps.lng);
  const d = tz ? wallTimeToUtc(wall, tz) : null;
  return d ? d.getTime() : l.wallMs;
}

function closest(cands: Local[], takenAt: number | null): { l: Local; gap: number | null } | null {
  if (!cands.length) return null;
  if (takenAt == null) return cands.length === 1 ? { l: cands[0], gap: null } : null;
  let best: { l: Local; gap: number } | null = null;
  for (const l of cands) {
    const t = localInstant(l);
    if (t == null) continue;
    const gap = Math.abs(t - takenAt);
    if (!best || gap < best.gap) best = { l, gap };
  }
  return best && best.gap <= MAX_GAP_MS ? best : cands.length === 1 && best == null ? { l: cands[0], gap: null } : null;
}

function nameFor(row: Row, country: string | null): string | null {
  const old = row.location_name?.trim() || null;
  if (old && !isDirtyLocationName(old) && looksClean(old)) return null; // already fine
  const folders = (row.source_key ?? "").split("/").slice(1, -1);
  for (let i = folders.length - 1; i >= 0; i--) {
    const c = stripFolderClutter(folders[i]);
    if (c.name && !c.needsAi && looksClean(c.name)) return country && !c.name.endsWith(country) ? `${c.name}, ${country}` : c.name;
  }
  return old ? null : country; // dirty names are left for `npm run fix:historical`
}

async function main() {
  await loadEnv();
  const flags = parseFlags(process.argv.slice(2));
  const dirArg = typeof flags.get("dir") === "string" ? (flags.get("dir") as string) : null;
  if (!dirArg) fail('Missing --dir. Example: npm run backfill:gps -- --dir="D:\\Photki" --trip-only');
  const commit = flags.has("commit");
  if (commit && flags.has("dry-run")) fail("Pass either --dry-run or --commit, not both.");
  const tripOnly = flags.has("trip-only");
  const email = typeof flags.get("email") === "string" ? (flags.get("email") as string) : "maxbiho@gmail.com";
  const root = path.resolve(dirArg);
  if (!(await fs.stat(root).catch(() => null))?.isDirectory()) fail(`Not a folder: ${root}`);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) fail("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.");
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  loadCountryPolygons();

  console.log(`StoryMap GPS backfill ${commit ? "(COMMIT: updates Supabase)" : "(DRY RUN: nothing is written; add --commit)"}`);
  console.log(`  folder: ${root}${tripOnly ? "  [--trip-only]" : ""}   account: ${email}\n`);

  const owner = await findOwner(db, email);
  const rows = (await fetchRows(db, owner)).filter((r) => !(r.source_key && isPeoplePath(r.source_key)));
  console.log(`  ${rows.length} photos without a photo-derived location`);
  if (!rows.length) return;

  const { files, stats } = await walkLocal(root, tripOnly);
  const jpgs = files.filter((f) => isJpg(f.ext));
  console.log(`  ${jpgs.length} local JPGs (skipped ${stats.skippedDirs} personal / non-trip folders, ${stats.skippedFiles} personal files); reading EXIF…`);
  const metas = await mapLimit(jpgs, 6, (f) => readMeta(f));

  const byKey = new Map<string, Local[]>();
  const byTripAndName = new Map<string, Local[]>();
  jpgs.forEach((f, i) => {
    const g = metas[i].gps;
    if (!g) return;
    const canon = canonicalStem(f.stem);
    const fullKey = norm([f.relDir, canon].filter(Boolean).join("/"));
    const tripRoot = topFolder(fullKey);
    const l: Local = { file: f, key: fullKey, tripRoot, gps: g, wallMs: metas[i].wallMs };
    (byKey.get(l.key) ?? byKey.set(l.key, []).get(l.key)!).push(l);
    const tnk = `${tripRoot}::${norm(canon)}`;
    (byTripAndName.get(tnk) ?? byTripAndName.set(tnk, []).get(tnk)!).push(l);
  });
  console.log(`  ${[...byKey.values()].reduce((n, l) => n + l.length, 0)} of them carry GPS\n`);

  let matched = 0;
  let noMatch = 0;
  let noGps = 0;
  let updated = 0;
  let failed = 0;
  const patches: { row: Row; patch: Record<string, unknown>; file: LocalFile; how: string }[] = [];

  for (const row of rows) {
    if (!row.source_key) {
      noMatch++;
      continue;
    }
    const takenAt = row.taken_at ? Date.parse(row.taken_at) : null;
    const key = norm(row.source_key);
    const tripRoot = topFolder(key);
    let hit = closest(byKey.get(key) ?? [], takenAt);
    let how = "source_key";
    if (!hit) {
      const stem = key.split("/").pop()!;
      hit = takenAt == null ? null : closest(byTripAndName.get(`${tripRoot}::${stem}`) ?? [], takenAt);
      how = "trip + file name + time";
    }
    if (!hit) {
      const localFile = jpgs.find((f) => norm([f.relDir, canonicalStem(f.stem)].filter(Boolean).join("/")) === key);
      if (localFile) {
        noGps++;
        console.log(`  [NO GPS] ${localFile.relDir}/${localFile.name}`);
      } else {
        noMatch++;
      }
      continue;
    }
    const { l } = hit;
    const detectedCountry = canonicalCountry(countryAt(l.gps.lat, l.gps.lng));
    const existingCountry = canonicalCountry(row.country);
    if (how !== "source_key" && existingCountry && detectedCountry && existingCountry !== detectedCountry) {
      noMatch++;
      continue;
    }
    if (row.latitude === l.gps.lat && row.longitude === l.gps.lng) continue;
    matched++;
    const country = detectedCountry ?? row.country;
    const patch: Record<string, unknown> = { latitude: l.gps.lat, longitude: l.gps.lng, gps_source: "exif" };
    if (country) patch.country = country;
    const tz = timezoneAt(l.gps.lat, l.gps.lng);
    if (tz) patch.taken_tz = tz;
    const nm = nameFor(row, country);
    if (nm) patch.location_name = nm;
    patches.push({ row, patch, file: l.file, how });
    console.log(`  ${row.source_key} → ${l.gps.lat.toFixed(5)}, ${l.gps.lng.toFixed(5)}  ${country ?? "?"}${nm ? `  "${nm}"` : ""}  [${how}; ${l.file.name}]`);
  }

  if (commit) {
    await mapLimit(patches, 8, async ({ row, patch }) => {
      const { error } = await db.from("photos").update(patch).eq("id", row.id).eq("user_id", owner);
      if (error) {
        failed++;
        console.error(`  ✖ ${row.source_key}: ${error.message}`);
      } else updated++;
    });
  }

  console.log(
    `\n${rows.length} candidate rows: ${matched} matched to a local JPG with GPS, ${noGps} matched a file that still has no GPS, ${noMatch} had no local match.` +
      `\n${commit ? `Updated ${updated}${failed ? `, failed ${failed}` : ""}.` : `Would update ${patches.length}. Re-run with --commit to apply.`}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeExiftool());
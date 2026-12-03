/**
 * Local GPS inheritance: gives JPGs that have no GPS the coordinates of their shoot folder, and (with --write)
 * stores them in the file's EXIF. Needs no Supabase and no network.
 *
 *   npm run sync:gps -- --dir="D:\Photki" --trip-only            # dry run (default)
 *   npm run sync:gps -- --dir="D:\Photki" --trip-only --write    # writes GPS tags into the JPGs
 *
 * Flags
 *   --dir=<path>   archive root (required)
 *   --trip-only    only the immediate subfolders named "Trip …" (case-insensitive); loose files in the root are ignored
 *   --write        write GPSLatitude / GPSLongitude (+Ref) into the JPG; original file timestamps are preserved (-P)
 *
 * Personal / group folders at any depth (team, group, friends, we, rental car, portrait(s), spa, stuff, selfie(s);
 * whole words only, so "west" is kept) and files with such names are never read or touched.
 *
 * Donor pool = every GPS-tagged file in the SAME folder: JPG, RAW, HEIC, smartphone photos and .mp4/.mov videos.
 *   Tier 1  nearest capture time within ±4 h (14400 s) → its coordinates
 *   Tier 2  no donor within ±4 h, but the folder's GPS files cluster within 15 km → their median
 * Valid existing GPS is never overwritten, except when it lies in a different country than the trip's folder names
 * say (a leftover from a previous trip) and the folder has an in-country donor. Country-centre coordinates are
 * never written.
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import { canonicalCountry } from "@/lib/countries";
import { countryFromTripName, isFlightPath, resolveCountry } from "./lib/archive";
import { haversineKm, inCountry, loadCountryPolygons } from "./lib/places";
import { closeExiftool, exiftool, fail, isJpg, mapLimit, median, parseFlags, readMeta, walkLocal, type Gps, type LocalFile, type Meta } from "./lib/localGps";

const MAX_DT_MS = 14400 * 1000;
const CLUSTER_KM = 15;

interface Donor {
  file: LocalFile;
  meta: Meta & { gps: Gps };
}

interface Plan {
  file: LocalFile;
  gps: Gps;
  tier: "nearest-time" | "folder-median" | "country-override";
  note: string;
}

const fmt = (g: Gps) => `${g.lat.toFixed(5)}, ${g.lng.toFixed(5)}`;

function expectedCountry(rootName: string, relDir: string, rootParts: string[]): string | null {
  const r = resolveCountry([...rootParts, ...(relDir ? relDir.split("/") : [])]);
  const c = r?.country ?? countryFromTripName(rootName);
  return canonicalCountry(c?.name);
}

function nearest(donors: Donor[], wall: number): { d: Donor; dt: number } | null {
  let best: { d: Donor; dt: number } | null = null;
  for (const d of donors) {
    if (d.meta.wallMs == null) continue;
    const dt = Math.abs(d.meta.wallMs - wall);
    if (!best || dt < best.dt) best = { d, dt };
  }
  return best;
}

/** Median of the donors within 15 km of the donors' own median; only if at least 80 % of them are */
function clusterMedian(donors: Donor[]): { gps: Gps; n: number } | null {
  if (!donors.length) return null;
  const mid = { lat: median(donors.map((d) => d.meta.gps.lat)), lng: median(donors.map((d) => d.meta.gps.lng)) };
  const kept = donors.filter((d) => haversineKm(mid.lat, mid.lng, d.meta.gps.lat, d.meta.gps.lng) < CLUSTER_KM);
  if (kept.length < Math.ceil(donors.length * 0.8)) return null;
  return { gps: { lat: median(kept.map((d) => d.meta.gps.lat)), lng: median(kept.map((d) => d.meta.gps.lng)) }, n: kept.length };
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const dirArg = typeof flags.get("dir") === "string" ? (flags.get("dir") as string) : null;
  if (!dirArg) fail('Missing --dir. Example: npm run sync:gps -- --dir="D:\\Photki" --trip-only');
  const tripOnly = flags.has("trip-only");
  const write = flags.has("write");
  const root = path.resolve(dirArg);
  if (!(await fs.stat(root).catch(() => null))?.isDirectory()) fail(`Not a folder: ${root}`);
  loadCountryPolygons();

  console.log(`Local GPS sync ${write ? "(WRITE: GPS tags go into the JPGs)" : "(DRY RUN: nothing is written; add --write)"}`);
  console.log(`  folder: ${root}${tripOnly ? "  [--trip-only]" : ""}\n`);

  const { files, stats } = await walkLocal(root, tripOnly);
  console.log(`  ${files.length} photo / video files (skipped ${stats.skippedDirs} personal / non-trip folders, ${stats.skippedFiles} personal files)`);

  const byDir = new Map<string, LocalFile[]>();
  for (const f of files) {
    const l = byDir.get(f.relDir) ?? [];
    l.push(f);
    byDir.set(f.relDir, l);
  }

  const rootName = path.basename(root);
  const rootParts = root.split(path.sep).filter(Boolean);
  const plans: Plan[] = [];
  const unresolved: string[] = [];
  let withGps = 0;
  let missing = 0;

  interface Ctx {
    relDir: string;
    list: LocalFile[];
    metas: Meta[];
    expected: string | null;
    goodDonors: Donor[];
  }
  const ctxs: Ctx[] = [];
  for (const [relDir, list] of byDir) {
    const metas = await mapLimit(list, 4, (f) => readMeta(f));
    const donors: Donor[] = [];
    list.forEach((f, i) => {
      const g = metas[i].gps;
      if (g) donors.push({ file: f, meta: { ...metas[i], gps: g } });
    });
    const expected = isFlightPath(relDir, rootName) ? null : expectedCountry(rootName, relDir, rootParts);
    // stale out-of-country coordinates never enter the donor pool
    const goodDonors = donors.filter((d) => !expected || inCountry(expected, d.meta.gps.lat, d.meta.gps.lng));
    ctxs.push({ relDir, list, metas, expected, goodDonors });
  }

  // Pass 1: country-override across ALL folders, so every stale coordinate is replaced before inheritance
  const corrected = new Map<LocalFile, Donor>();
  for (const { list, metas, expected, goodDonors } of ctxs) {
    list.forEach((f, i) => {
      if (!isJpg(f.ext)) return;
      const m = metas[i];
      if (!m.gps) return;
      withGps++;
      if (!expected || inCountry(expected, m.gps.lat, m.gps.lng)) return;
      const pool = goodDonors.filter((d) => d.file !== f);
      const hit = m.wallMs != null ? nearest(pool, m.wallMs) : null;
      const c = clusterMedian(pool);
      let plan: Plan | null = null;
      if (hit && hit.dt <= MAX_DT_MS) plan = { file: f, gps: hit.d.meta.gps, tier: "country-override", note: `EXIF ${fmt(m.gps)} is outside ${expected}; ${hit.d.file.name} (${Math.round(hit.dt / 60000)} min)` };
      else if (c) plan = { file: f, gps: c.gps, tier: "country-override", note: `EXIF ${fmt(m.gps)} is outside ${expected}; median of ${c.n} files` };
      if (plan) {
        plans.push(plan);
        corrected.set(f, { file: f, meta: { ...m, gps: plan.gps } });
      }
    });
  }

  // Pass 2: nearest-time / folder-median using only validated in-country donors (plus pass-1 corrected files)
  for (const { relDir, list, metas, goodDonors } of ctxs) {
    const validated = [...goodDonors, ...list.filter((f) => corrected.has(f)).map((f) => corrected.get(f)!)];
    list.forEach((f, i) => {
      if (!isJpg(f.ext)) return;
      const m = metas[i];
      if (m.gps) return;
      missing++;
      const others = validated.filter((d) => d.file !== f);
      const hit = m.wallMs != null ? nearest(others, m.wallMs) : null;
      if (hit && hit.dt <= MAX_DT_MS) {
        plans.push({ file: f, gps: hit.d.meta.gps, tier: "nearest-time", note: `${hit.d.file.name} (${Math.round(hit.dt / 60000)} min)` });
        return;
      }
      const c = clusterMedian(others);
      if (c) plans.push({ file: f, gps: c.gps, tier: "folder-median", note: `median of ${c.n} GPS files within ${CLUSTER_KM} km` });
      else unresolved.push(`${relDir ? `${relDir}/` : ""}${f.name}`);
    });
  }

  for (const p of plans) {
    const rel = `${p.file.relDir ? `${p.file.relDir}/` : ""}${p.file.name}`;
    console.log(`  ${p.tier.padEnd(16)} ${rel} → ${fmt(p.gps)}  (${p.note})`);
  }

  let written = 0;
  let failed = 0;
  if (write && plans.length) {
    console.log(`\nWriting ${plans.length} files…`);
    let done = 0;
    await mapLimit(plans, 4, async (p) => {
      try {
        await exiftool.write(
          p.file.abs,
          {
            GPSLatitude: p.gps.lat,
            GPSLongitude: p.gps.lng,
            GPSLatitudeRef: p.gps.lat >= 0 ? "N" : "S",
            GPSLongitudeRef: p.gps.lng >= 0 ? "E" : "W",
          },
          // -P keeps FileModifyDate; no *_original backups next to the photos; DateTimeOriginal is never touched
          { writeArgs: ["-P", "-overwrite_original"] },
        );
        written++;
      } catch (err) {
        failed++;
        console.error(`  ✖ ${p.file.abs}: ${(err as Error).message}`);
      }
      if (++done % 100 === 0) console.log(`  …${done}/${plans.length}`);
    });
  }

  const by = (t: Plan["tier"]) => plans.filter((p) => p.tier === t).length;
  console.log(
    `\nJPGs with GPS: ${withGps}, without: ${missing}. ` +
      `${write ? "Written" : "Would write"}: ${write ? written : plans.length} (nearest-time ${by("nearest-time")}, folder-median ${by("folder-median")}, country-override ${by("country-override")})` +
      `${failed ? `, failed ${failed}` : ""}. No donor found for ${unresolved.length}.`,
  );
  for (const u of unresolved.slice(0, 30)) console.log(`   no GPS donor: ${u}`);
  if (unresolved.length > 30) console.log(`   …and ${unresolved.length - 30} more`);
  if (!write && plans.length) console.log("\nDry run only. Re-run with --write to apply.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeExiftool());

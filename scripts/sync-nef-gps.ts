/**
 * Writes GPS into Nikon .NEF (RAW) files that have none, using the GPS already carried by the archive's JPGs / NEFs.
 * Needs no Supabase and no network. Built for small, resumable batches on a slow disk.
 *
 *   npm run sync:nef -- --dir="D:\Photki" --trip-only --match="Trip 16"            # dry run (default)
 *   npm run sync:nef -- --dir="D:\Photki" --trip-only --match="Trip 16" --write    # writes GPS into the NEFs (+ .xmp)
 *
 * Flags
 *   --dir=<path>        archive root (required)
 *   --trip-only         only the immediate subfolders named "Trip …"; personal / group folders and files are never touched
 *   --match=a,b         only NEFs whose folder path contains one of these (case-insensitive) fragments, e.g. "Trip 16 -".
 *                       Donors still come from the WHOLE top-level trip folder of every match; other trips are not even read.
 *   --list=<file>       like --match, one fragment per line (blank lines and # comments ignored); combinable with --match
 *   --limit=N           handle at most N NEFs that still lack GPS (small batches; run again to continue)
 *   --retry-failed      only retry the NEFs listed in the failed-file of the previous --write run
 *   --failed-file=<f>   where failed paths are stored (default: nef-gps-failed.txt in the current folder)
 *   --write             actually write (default and --dry-run: print only)
 *   --dry-run           accepted for clarity; it is already the default
 *
 * Resume-friendly: NEFs that already carry GPS (e.g. from an earlier run) are skipped automatically, so simply re-run.
 *
 * Donors = every .JPG / .JPEG / .NEF with valid GPS inside the SAME top-level trip folder (never across trips).
 *   Priority 1  same folder, same canonical stem (DSC_1234.NEF ← DSC_1234.JPG / DSC_1234-Edit.JPG) and
 *               DateTimeOriginal within ±120 s
 *   Priority 2  nearest DateTimeOriginal within ±4 h, same folder first, then anywhere in the same trip folder
 * A companion .xmp sidecar (DSC_1234.xmp, any case) gets the same GPS so Lightroom Classic stays in sync.
 * Existing valid GPS is never overwritten. File times are preserved (-P), no *_original backups.
 *
 * ExifTool runs with a 2-minute task timeout; on a timeout the process pool is restarted and the file retried once.
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import { ExifTool } from "exiftool-vendored";
import { closeExiftool, fail, isJpg, mapLimit, parseFlags, readMeta, walkLocal, type Gps, type LocalFile, type Meta } from "./lib/localGps";

const STEM_TOL_MS = 120 * 1000;
const MAX_DT_MS = 14400 * 1000;
const TASK_TIMEOUT_MS = 120 * 1000;
const CONCURRENCY = 2; // mechanical HDD: more parallel readers only add seeks

interface Donor {
  file: LocalFile;
  meta: Meta & { gps: Gps };
}

interface Plan {
  file: LocalFile;
  gps: Gps;
  tier: "stem+time" | "nearest-same-folder" | "nearest-trip";
  note: string;
  xmp: string | null;
}

const fmt = (g: Gps) => `${g.lat.toFixed(5)}, ${g.lng.toFixed(5)}`;
const isNef = (ext: string) => ext === ".nef";
const tripRoot = (relDir: string) => relDir.split("/")[0] ?? "";
const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/\\/g, "/");

/** DSC_1234-Edit-2 / DSC_1234-2 / DSC_1234 (2) → dsc_1234 */
const canonStem = (stem: string) => stem.toLowerCase().replace(/(\s*-\s*edit(-\d+)?|-\d{1,2}|\s*\(\d+\))$/i, "").trim();

function nearest(donors: Donor[], wall: number): { d: Donor; dt: number } | null {
  let best: { d: Donor; dt: number } | null = null;
  for (const d of donors) {
    if (d.meta.wallMs == null) continue;
    const dt = Math.abs(d.meta.wallMs - wall);
    if (!best || dt < best.dt) best = { d, dt };
  }
  return best;
}

async function findXmp(f: LocalFile): Promise<string | null> {
  const dir = path.dirname(f.abs);
  try {
    const want = `${f.stem}.xmp`.toLowerCase();
    const hit = (await fs.readdir(dir)).find((n) => n.toLowerCase() === want);
    return hit ? path.join(dir, hit) : null;
  } catch {
    return null;
  }
}

/** One restartable ExifTool: a timeout kills the whole pool (a stuck worker would time out every later file) and starts a fresh one. */
class Et {
  inst = Et.make();
  private gen = 0;
  restarts = 0;
  private static make() {
    return new ExifTool({ taskTimeoutMillis: TASK_TIMEOUT_MS, maxProcs: CONCURRENCY });
  }
  /** runs fn; on any error restarts the pool (once per generation) and retries exactly once */
  async run<T>(fn: (et: ExifTool) => Promise<T>): Promise<T> {
    const gen = this.gen;
    try {
      return await fn(this.inst);
    } catch {
      this.restart(gen);
      return await fn(this.inst);
    }
  }
  private restart(seen: number) {
    if (seen !== this.gen) return; // someone else already restarted after the same incident
    this.gen++;
    this.restarts++;
    const old = this.inst;
    this.inst = Et.make();
    old.end(false).catch(() => undefined);
  }
  async close() {
    await this.inst.end().catch(() => undefined);
  }
}

async function main() {
  const flags = parseFlags(process.argv.slice(2));
  const str = (k: string) => (typeof flags.get(k) === "string" ? (flags.get(k) as string) : null);
  const dirArg = str("dir");
  if (!dirArg) fail('Missing --dir. Example: npm run sync:nef -- --dir="D:\\Photki" --trip-only --match="Trip 16"');
  const tripOnly = flags.has("trip-only");
  const write = flags.has("write") && !flags.has("dry-run");
  const retryFailed = flags.has("retry-failed");
  const limit = str("limit") ? Number(str("limit")) : Infinity;
  if (!(limit > 0)) fail("--limit must be a positive number");
  const failedFile = path.resolve(str("failed-file") ?? "nef-gps-failed.txt");
  const root = path.resolve(dirArg);
  if (!(await fs.stat(root).catch(() => null))?.isDirectory()) fail(`Not a folder: ${root}`);

  const patterns = (str("match") ?? "").split(",").map((s) => norm(s.trim())).filter(Boolean);
  const listArg = str("list");
  if (listArg) {
    const text = await fs.readFile(path.resolve(listArg), "utf8").catch(() => fail(`Cannot read --list file: ${listArg}`));
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim();
      if (t && !t.startsWith("#")) patterns.push(norm(t));
    }
  }
  let retrySet: Set<string> | null = null;
  if (retryFailed) {
    const text = await fs.readFile(failedFile, "utf8").catch(() => fail(`--retry-failed: no failed-file at ${failedFile}`));
    retrySet = new Set(text.split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter(Boolean));
    if (!retrySet.size) fail(`--retry-failed: ${failedFile} is empty, nothing to retry`);
  }

  console.log(`NEF GPS sync ${write ? "(WRITE: GPS tags go into the NEFs and their .xmp sidecars)" : "(DRY RUN: nothing is written; add --write)"}`);
  console.log(`  folder: ${root}${tripOnly ? "  [--trip-only]" : ""}`);
  if (patterns.length) console.log(`  match: ${patterns.join(" | ")}`);
  if (retrySet) console.log(`  retrying ${retrySet.size} files from ${failedFile}`);
  if (Number.isFinite(limit)) console.log(`  limit: ${limit} NEFs`);
  console.log("");

  const { files: all, stats } = await walkLocal(root, tripOnly);
  const photos = all.filter((f) => isJpg(f.ext) || isNef(f.ext));
  const rel = (f: LocalFile) => `${f.relDir ? `${f.relDir}/` : ""}${f.name}`;
  const wanted = (f: LocalFile) =>
    isNef(f.ext) && (!patterns.length || patterns.some((p) => norm(f.relDir).includes(p))) && (!retrySet || retrySet.has(f.abs.toLowerCase()));

  // only the trips that contain a wanted NEF are read at all; they supply the donors in full
  const trips = new Set(photos.filter(wanted).map((f) => tripRoot(f.relDir)));
  const files = photos.filter((f) => trips.has(tripRoot(f.relDir)));
  const nefsInTrips = files.filter((f) => isNef(f.ext));
  console.log(`  archive: ${photos.length} JPG / NEF (skipped ${stats.skippedDirs} personal / non-trip folders, ${stats.skippedFiles} personal files)`);
  console.log(`  selected: ${trips.size} trip folder(s), ${files.length} JPG / NEF to read, ${photos.filter(wanted).length} target NEF`);
  for (const t of [...trips].slice(0, 12)) console.log(`    · ${t}`);
  if (trips.size > 12) console.log(`    · …and ${trips.size - 12} more`);
  if (!trips.size) {
    console.log("\nNothing selected: no NEF matches the filters.");
    return;
  }

  const et = new Et();
  try {
    // read EXIF (retry once through a restarted pool; unreadable files are reported, never guessed at)
    const unreadable = new Set<LocalFile>();
    const metaOf = new Map<LocalFile, Meta>();
    let readDone = 0;
    await mapLimit(files, CONCURRENCY, async (f) => {
      try {
        metaOf.set(f, await et.run((x) => readMeta(f, x, true)));
      } catch (err) {
        unreadable.add(f);
        console.error(`  ✖ cannot read ${f.abs}: ${(err as Error).message}`);
      }
      if (++readDone % 500 === 0) console.log(`  …read ${readDone}/${files.length}`);
    });

    const byFolder = new Map<string, Donor[]>();
    const byTrip = new Map<string, Donor[]>();
    for (const f of files) {
      const m = metaOf.get(f);
      if (!m?.gps) continue;
      const d: Donor = { file: f, meta: { ...m, gps: m.gps } };
      (byFolder.get(f.relDir) ?? byFolder.set(f.relDir, []).get(f.relDir)!).push(d);
      const tr = tripRoot(f.relDir);
      (byTrip.get(tr) ?? byTrip.set(tr, []).get(tr)!).push(d);
    }

    const plans: Plan[] = [];
    const unresolved: LocalFile[] = [];
    const failedPaths: string[] = [];
    let skippedHadGps = 0;
    let targets = 0;
    let beyondLimit = 0;

    for (const f of nefsInTrips) {
      if (!wanted(f)) continue;
      targets++;
      const m = metaOf.get(f);
      if (!m) {
        failedPaths.push(f.abs); // unreadable NEF: never write blind
        continue;
      }
      if (m.gps) {
        skippedHadGps++;
        continue;
      }
      if (plans.length + unresolved.length >= limit) {
        beyondLimit++;
        continue;
      }
      const folder = (byFolder.get(f.relDir) ?? []).filter((d) => d.file !== f);
      const trip = (byTrip.get(tripRoot(f.relDir)) ?? []).filter((d) => d.file !== f);
      const xmp = await findXmp(f);
      const stem = canonStem(f.stem);
      let plan: Plan | null = null;

      // Priority 1: same folder, same canonical stem, matching capture time
      if (m.wallMs != null) {
        let best: { d: Donor; dt: number } | null = null;
        for (const d of folder) {
          if (canonStem(d.file.stem) !== stem || d.meta.wallMs == null) continue;
          const dt = Math.abs(d.meta.wallMs - m.wallMs);
          if (dt <= STEM_TOL_MS && (!best || dt < best.dt)) best = { d, dt };
        }
        if (best) plan = { file: f, gps: best.d.meta.gps, tier: "stem+time", note: `${best.d.file.name} (${Math.round(best.dt / 1000)} s)`, xmp };
      }
      // Priority 2: nearest capture time, same folder first, then the rest of the same trip
      if (!plan && m.wallMs != null) {
        const a = nearest(folder, m.wallMs);
        if (a && a.dt <= MAX_DT_MS) plan = { file: f, gps: a.d.meta.gps, tier: "nearest-same-folder", note: `${a.d.file.name} (${Math.round(a.dt / 60000)} min)`, xmp };
        else {
          const b = nearest(trip, m.wallMs);
          if (b && b.dt <= MAX_DT_MS) plan = { file: f, gps: b.d.meta.gps, tier: "nearest-trip", note: `${rel(b.d.file)} (${Math.round(b.dt / 60000)} min)`, xmp };
        }
      }
      if (plan) plans.push(plan);
      else unresolved.push(f);
    }

    const by = (t: Plan["tier"]) => plans.filter((p) => p.tier === t).length;
    const sample = plans.length <= 20 ? plans : [...plans.slice(0, 10), ...plans.slice(Math.floor(plans.length / 2), Math.floor(plans.length / 2) + 5), ...plans.slice(-5)];
    console.log("\nSample matches:");
    for (const p of sample) console.log(`  ${p.tier.padEnd(19)} ${rel(p.file)} → ${fmt(p.gps)}  (${p.note})${p.xmp ? "  [+xmp]" : ""}`);

    let written = 0;
    let xmpWritten = 0;
    let xmpFailed = 0;
    const writeArgs = ["-P", "-overwrite_original"];
    if (write && plans.length) {
      console.log(`\nWriting ${plans.length} NEF files…`);
      let done = 0;
      await mapLimit(plans, CONCURRENCY, async (p) => {
        try {
          await et.run((x) =>
            x.write(
              p.file.abs,
              { GPSLatitude: p.gps.lat, GPSLongitude: p.gps.lng, GPSLatitudeRef: p.gps.lat >= 0 ? "N" : "S", GPSLongitudeRef: p.gps.lng >= 0 ? "E" : "W" },
              { writeArgs },
            ),
          );
          written++;
        } catch (err) {
          failedPaths.push(p.file.abs);
          console.error(`  ✖ ${p.file.abs}: ${(err as Error).message}`);
          return; // leave the sidecar alone when the NEF could not be written
        }
        if (p.xmp) {
          try {
            await et.run((x) => x.write(p.xmp!, { GPSLatitude: p.gps.lat, GPSLongitude: p.gps.lng }, { writeArgs }));
            xmpWritten++;
          } catch (err) {
            xmpFailed++;
            console.error(`  ✖ sidecar ${p.xmp}: ${(err as Error).message}`);
          }
        }
        if (++done % 50 === 0) console.log(`  …${done}/${plans.length}`);
      });
      if (failedPaths.length) await fs.writeFile(failedFile, failedPaths.join("\n") + "\n", "utf8");
      else if (retryFailed) await fs.rm(failedFile, { force: true });
    }

    console.log("\n──────── Summary ────────");
    console.log(`Target NEF files:            ${targets}`);
    console.log(`Skipped (already had GPS):   ${skippedHadGps}`);
    console.log(`${write ? "Written:                    " : "Would write:                "} ${write ? written : plans.length}   (stem+time ${by("stem+time")}, nearest-same-folder ${by("nearest-same-folder")}, nearest-trip ${by("nearest-trip")})`);
    console.log(`.xmp sidecars ${write ? "written:        " : "would update:   "} ${write ? xmpWritten : plans.filter((p) => p.xmp).length}${xmpFailed ? `  (sidecar failures: ${xmpFailed})` : ""}`);
    console.log(`No donor found:              ${unresolved.length}`);
    console.log(`Failed:                      ${failedPaths.length}${unreadable.size ? `  (${unreadable.size} files unreadable)` : ""}`);
    if (beyondLimit) console.log(`Left for the next run (--limit): ${beyondLimit}`);
    if (et.restarts) console.log(`ExifTool restarts after timeouts: ${et.restarts}`);
    for (const u of unresolved.slice(0, 30)) console.log(`   no GPS donor: ${rel(u)}`);
    if (unresolved.length > 30) console.log(`   …and ${unresolved.length - 30} more`);
    if (failedPaths.length) console.log(write ? `\nFailed paths saved to ${failedFile}; retry with --retry-failed.` : `\n(${failedPaths.length} NEFs could not be read in this dry run.)`);
    if (!write && plans.length) console.log("\nDry run only. Re-run with --write to apply.");
  } finally {
    await et.close();
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeExiftool());

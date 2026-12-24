import { countByCountry, loadPins, type Pin } from "@/lib/pins";
import { matchesGear, LIGHT_LABEL, type GearFilters, type LightKey } from "@/lib/gear";
import { isFlightPhoto, resolveCountry } from "@/lib/countryGeo";
import type { GeoArea } from "@/types/photo";

/**
 * 📖 StoryBook: which photos a book holds. Everything is serializable to the URL so a book can be shared:
 *   ?book=busan&bp=3                       free-text book, opened on page 3
 *   ?book=&bt=waterfall&bc=Canada          a tag inside one country
 *   ?book=&bw=Max&bl=sunset,blue&bp=2      built from the active map filters
 *
 * The book reads the same RLS-guarded pin layer as the map (public photos + the viewer's own), so a
 * shared link never shows a private photo to anyone who could not already see it on the map.
 */
export interface BookSpec {
  /** Free text: every word must match a location name, title or tag (the map search's own rule) */
  q: string;
  /** #tags: all must match */
  tags?: string[];
  /** @photographer */
  who?: string | null;
  /** Geocoded search area */
  area?: GeoArea | null;
  /** Country pill / spot (exact location name) */
  country?: string | null;
  spot?: string | null;
  /** Light / long exposure / lens */
  light?: LightKey[];
  lx?: boolean;
  lens?: string | null;
}

const LIGHT_KEYS: LightKey[] = ["blue", "sunrise", "sunset", "night"];

export const isEmptySpec = (s: BookSpec) =>
  !s.q.trim() && !s.tags?.length && !s.who && !s.area && !s.country && !s.spot && !s.light?.length && !s.lx && !s.lens;

const titleCase = (t: string) => t.replace(/(^|[\s-])(\p{L})/gu, (_, a: string, c: string) => a + c.toUpperCase());
/** Theme words that read wrong as plurals ("Architectures") */
const UNCOUNTABLE = /(architecture|nature|wildlife|scenery|art|snow|fog|water|foliage|greenery|street ?food|food|history|heritage)$/i;
const plural = (t: string) =>
  /(s|x|ch|sh)$/i.test(t) || UNCOUNTABLE.test(t) ? t : /[^aeiou]y$/i.test(t) ? `${t.slice(0, -1)}ies` : `${t}s`;

export function bookTitle(s: BookSpec): string {
  const tagPart = s.tags?.length ? s.tags.map((t) => plural(titleCase(t.replace(/_/g, " ")))).join(" & ") : "";
  const parts = [
    s.q.trim() && titleCase(s.q.trim()),
    tagPart,
    s.spot,
    s.country && !s.spot ? s.country : "",
    s.area?.name.split(",")[0],
    s.light?.length && s.light.map((l) => LIGHT_LABEL[l]).join(" & "),
    s.lx && "Long Exposures",
    s.lens,
    s.who && `by ${s.who}`,
  ].filter(Boolean) as string[];
  return parts.length ? parts.join(" · ") : "Every Story";
}

// ---------------------------------------------------------------- selection

/** The book's pages: the map's own query (RLS) plus the local filters, oldest capture first */
export async function loadBookPins(spec: BookSpec): Promise<Pin[]> {
  const rows = await loadPins({ query: spec.q, tags: spec.tags ?? [], photographer: spec.who ?? null, area: spec.area ?? null });
  const gear: GearFilters = { light: spec.light ?? [], longExposure: Boolean(spec.lx), lens: spec.lens ?? null };
  const useGear = gear.light.length || gear.longExposure || gear.lens;
  return rows
    .map((p) => {
      const country = resolveCountry(p);
      return country === p.country ? p : { ...p, country };
    })
    .filter((p) => (!spec.country || p.country === spec.country) && (!spec.spot || p.location_name?.trim() === spec.spot) && (!useGear || matchesGear(p, gear)))
    .sort((a, b) => (a.ts ?? Infinity) - (b.ts ?? Infinity) || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------- URL state

const BOOK_KEYS = ["book", "bt", "bw", "ba", "bc", "bs", "bl", "blx", "bln", "bp"];

/** ba = "<name>|<kind>|w,s,e,n" */
function encodeArea(a: GeoArea): string {
  return `${a.name}|${a.kind}|${a.bbox.map((n) => +n.toFixed(4)).join(",")}`;
}
function decodeArea(v: string | null): GeoArea | null {
  if (!v) return null;
  const [name, kind, box] = v.split("|");
  const bbox = (box ?? "").split(",").map(Number);
  if (!name || bbox.length !== 4 || bbox.some((n) => !Number.isFinite(n))) return null;
  const [w, s, e, n] = bbox;
  return { id: `book:${name}`, name: name.slice(0, 120), kind: kind || "place", bbox: [w, s, e, n], center: [(w + e) / 2, (s + n) / 2] };
}

export function specFromParams(p: URLSearchParams): { spec: BookSpec; page: number } | null {
  if (!p.has("book")) return null;
  const list = (k: string) => (p.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return {
    spec: {
      q: (p.get("book") ?? "").slice(0, 120),
      tags: list("bt").slice(0, 8),
      who: p.get("bw")?.slice(0, 80) || null,
      area: decodeArea(p.get("ba")),
      country: p.get("bc")?.slice(0, 80) || null,
      spot: p.get("bs")?.slice(0, 160) || null,
      light: list("bl").filter((x): x is LightKey => (LIGHT_KEYS as string[]).includes(x)),
      lx: p.get("blx") === "1",
      lens: p.get("bln")?.slice(0, 120) || null,
    },
    page: Math.max(0, (Number.parseInt(p.get("bp") ?? "1", 10) || 1) - 1),
  };
}

/** Writes (or, with spec = null, removes) the book params, keeping every other param */
export function writeBookParams(url: URL, spec: BookSpec | null, page = 0): URL {
  const next = new URL(url);
  BOOK_KEYS.forEach((k) => next.searchParams.delete(k));
  if (!spec) return next;
  const set = (k: string, v: string | null | undefined | false) => v && next.searchParams.set(k, v);
  next.searchParams.set("book", spec.q);
  set("bt", spec.tags?.join(","));
  set("bw", spec.who);
  set("ba", spec.area && encodeArea(spec.area));
  set("bc", spec.country);
  set("bs", spec.spot);
  set("bl", spec.light?.join(","));
  set("blx", spec.lx && "1");
  set("bln", spec.lens);
  if (page > 0) next.searchParams.set("bp", String(page + 1));
  return next;
}

// ---------------------------------------------------------------- suggestions

export interface BookSuggestion {
  label: string;
  spec: BookSpec;
  count: number;
  kind: "country" | "place" | "theme" | "combo";
}

/** Tags that describe the light or the gear rather than a subject: not book themes */
const NON_THEME = new Set(["sunrise", "sunset", "night", "day", "daytime", "nighttime", "morning", "evening", "afternoon", "twilight", "golden_hour_light","bluehour", "blue_hour", "goldenhour", "golden_hour", "dawn", "dusk", "longexposure", "long_exposure", "drone", "aerial", "landscape", "portrait", "travel", "photography", "airplane", "flight"]);

function top<T>(items: T[], key: (t: T) => string | null | undefined, n: number): [string, number][] {
  const m = new Map<string, number>();
  for (const it of items) {
    const k = key(it)?.trim();
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
}

/** Ready-made books from the data itself: top places, countries, themes and "theme · country" pairs */
export function bookSuggestions(all: Pin[], max = 12): BookSuggestion[] {
  if (!all.length) return [];
  // Flight shots don't nominate suggestions, but every count matches what the opened book (and the map) holds
  const ground = all.filter((p) => !isFlightPhoto(p.tags));
  const perCountry = countByCountry(all);
  const countries = top(ground, (p) => p.country, 4).map(([c, n]): [string, number] => [c, perCountry.get(c) ?? n]);
  // Places: the city part of "Gwangan Bridge, Busan, South Korea" is the second-to-last segment
  const places = top(ground, (p) => {
    const segs = (p.location_name ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return segs.length >= 2 ? segs[segs.length - 2] : null;
  }, 6).filter(([name]) => !countries.some(([c]) => c === name));
  const themes = top(ground.flatMap((p) => p.tags.filter((t) => !NON_THEME.has(t.toLowerCase())).map((t) => ({ t }))), (x) => x.t, 6);

  const out: BookSuggestion[] = [];
  const seen = new Set<string>();
  const push = (s: BookSuggestion) => {
    const k = s.label.toLowerCase();
    if (seen.has(k) || s.count < 2) return;
    seen.add(k);
    out.push(s);
  };
  // Theme within a country ("Waterfalls · Canada"): the most characteristic pair per top theme
  const combos: BookSuggestion[] = [];
  for (const [tag] of themes.slice(0, 4)) {
    const [best] = top(ground.filter((p) => p.tags.includes(tag)), (p) => p.country, 1);
    const inBook = best ? all.filter((p) => p.country === best[0] && p.tags.includes(tag)).length : 0;
    if (best && best[1] >= 3) combos.push({ label: `${plural(titleCase(tag.replace(/_/g, " ")))} · ${best[0]}`, spec: { q: "", tags: [tag], country: best[0] }, count: inBook, kind: "combo" });
  }
  for (let i = 0; i < 6; i++) {
    if (places[i]) push({ label: places[i][0], spec: { q: places[i][0] }, count: previewCount(all, places[i][0]), kind: "place" });
    if (themes[i]) push({ label: plural(titleCase(themes[i][0].replace(/_/g, " "))), spec: { q: "", tags: [themes[i][0]] }, count: all.filter((p) => p.tags.includes(themes[i][0])).length, kind: "theme" });
    if (countries[i]) push({ label: countries[i][0], spec: { q: "", country: countries[i][0] }, count: countries[i][1], kind: "country" });
    if (combos[i]) push(combos[i]);
  }
  return out.slice(0, max);
}

/** Rough local preview of a free-text book (the map search rule: every word in location, title or a tag) */
export function previewCount(all: Pin[], q: string): number {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return all.length;
  return all.filter((p) => {
    const hay = [p.location_name, p.title, p.country, ...p.tags].map((x) => (x ?? "").toLowerCase()).join(" | ");
    return words.every((w) => {
      const stem = w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w;
      return hay.includes(w) || hay.includes(stem);
    });
  }).length;
}

/**
 * Spot links from gallery.mscape.net: /?lat=<lat>&lng=<lng>&zoom=<z>&photo=<id or filename>.
 * Pure helpers: parsing the address and choosing which pin the link means.
 */
import { distKm } from "@/lib/pins";

export interface SpotLink {
  lat: number;
  lng: number;
  zoom: number;
  /** A StoryMap photo id, or a camera file name such as DSC_2366 */
  photo: string | null;
}

/** How far a pin may be from the linked point and still be "the photo" */
export const MATCH_RADIUS_KM = 0.05;
export const DEFAULT_SPOT_ZOOM = 16;

export function parseSpotLink(search: string): SpotLink | null {
  const q = new URLSearchParams(search);
  const num = (k: string) => {
    const v = q.get(k)?.trim();
    return v ? Number(v) : NaN;
  };
  const lat = num("lat");
  const lng = num("lng");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const z = num("zoom");
  return {
    lat,
    lng,
    zoom: Number.isFinite(z) ? Math.min(20, Math.max(1, z)) : DEFAULT_SPOT_ZOOM,
    photo: q.get("photo")?.trim().slice(0, 120) || null,
  };
}

/** "trip/sub/DSC_2366-Edit-2.jpg" and "dsc_2366" are the same shot (the archive importer strips the same suffixes) */
export function fileStem(name: string): string {
  return (name.split(/[\\/]/).pop() ?? "")
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/, "")
    .replace(/(-edit|-\d)+$/, "");
}

export interface SpotCandidate {
  id: string;
  latitude: number;
  longitude: number;
  source_key?: string | null;
  storage_path?: string | null;
}

/** The pin the link names: by id, else by file name, else the nearest one. Only pins within 50 m count, except an exact id. */
export function pickPhoto(candidates: SpotCandidate[], link: SpotLink): SpotCandidate | null {
  const wanted = link.photo?.toLowerCase() ?? "";
  const byId = candidates.find((c) => c.id.toLowerCase() === wanted);
  if (byId) return byId;
  const near = candidates
    .map((c) => ({ c, km: distKm(link.lat, link.lng, c.latitude, c.longitude) }))
    .filter((x) => x.km <= MATCH_RADIUS_KM)
    .sort((a, b) => a.km - b.km);
  const stem = wanted ? fileStem(wanted) : "";
  const byName = stem ? near.find(({ c }) => [c.source_key, c.storage_path].some((n) => n && fileStem(n) === stem)) : undefined;
  return (byName ?? near[0])?.c ?? null;
}

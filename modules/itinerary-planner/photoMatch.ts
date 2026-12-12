/** Links the user's own geotagged photos to planned stops (within 250 m). Computed on read, so it never goes stale */
import { distKm } from "@/lib/pins";

export const MATCH_RADIUS_KM = 0.25;

export interface LatLngPoint {
  latitude: number;
  longitude: number;
}

export interface GeoPhoto extends LatLngPoint {
  id: string;
}

/** stop id → ids of the photos taken at it (each photo counts for its nearest stop only) */
export function matchPhotos(stops: (LatLngPoint & { id: string })[], photos: GeoPhoto[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const p of photos) {
    let nearest: string | null = null;
    let best = MATCH_RADIUS_KM;
    for (const s of stops) {
      const km = distKm(p.latitude, p.longitude, s.latitude, s.longitude);
      if (km <= best) {
        best = km;
        nearest = s.id;
      }
    }
    if (nearest) (out[nearest] ??= []).push(p.id);
  }
  return out;
}

/** A PostgREST `or` filter covering a ~300 m box around every stop (the exact radius is applied afterwards) */
export function boxFilter(stops: LatLngPoint[]): string {
  return stops
    .map((s) => {
      const dLat = 0.0027;
      const dLng = dLat / Math.max(0.05, Math.cos((s.latitude * Math.PI) / 180));
      return `and(latitude.gte.${(s.latitude - dLat).toFixed(5)},latitude.lte.${(s.latitude + dLat).toFixed(5)},longitude.gte.${(s.longitude - dLng).toFixed(5)},longitude.lte.${(s.longitude + dLng).toFixed(5)})`;
    })
    .join(",");
}

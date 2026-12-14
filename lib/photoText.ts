/** Human text about a photo: alt, headings, EXIF and sun lines. Pure, shared by the server pages and the map. */
import type { Photo } from "@/types/photo";
import { countryFromLocation } from "@/lib/countries";
import { compassPoint, sunDirection } from "@/lib/sunMoon";
import { formatTakenAt, timezoneAt } from "@/lib/time";
import { getSolarPhase, solarPhaseLabel } from "@/lib/timeOfDay";

type Named = { title?: string | null; location_name?: string | null };

/** Alt text: what the picture shows plus where, without repeating a place the title already names */
export function photoAlt(p: Named): string {
  const title = p.title?.trim();
  const place = p.location_name?.trim();
  if (!title) return place ? `Travel photograph taken at ${place}` : "Travel photograph";
  if (!place || title.toLowerCase().includes(place.split(",")[0].trim().toLowerCase())) return title;
  return `${title}, ${place}`;
}

export const photoHeading = (p: Named) => p.title?.trim() || p.location_name?.trim() || "Travel photograph";

export const photoCountry = (p: Pick<Photo, "country" | "location_name">) => p.country || countryFromLocation(p.location_name);

export function cameraLine(p: Pick<Photo, "camera_make" | "camera_model">): string {
  return [p.camera_make, p.camera_model]
    .filter(Boolean)
    .join(" ")
    // "NIKON CORPORATION NIKON Z 7_2" → "NIKON Z 7_2"
    .replace(/^(\w+)( CORPORATION| Corporation)? \1 /i, "$1 ");
}

/** "0.016666666666666666" → "1/60 s"; values already written as text pass through */
function shutterText(s: string | null): string | null {
  if (!s || !/^\d*\.\d+$/.test(s.trim())) return s;
  const n = Number(s);
  return n > 0 && n < 0.5 ? `1/${Math.round(1 / n)} s` : `${Math.round(n * 10) / 10} s`;
}

export function exposureLine(p: Pick<Photo, "focal_length" | "aperture" | "shutter_speed" | "iso">): string {
  return [
    p.focal_length && `${Number(p.focal_length)}mm`,
    p.aperture && `f/${Number(p.aperture)}`,
    shutterText(p.shutter_speed),
    p.iso && `ISO ${p.iso}`,
  ].filter(Boolean).join("  ·  ");
}

/** Capture time in the location's own clock, and where the sun stood then (null without a timestamp) */
export function captureInfo(p: Pick<Photo, "taken_at" | "taken_tz" | "latitude" | "longitude">) {
  const phase = getSolarPhase(p.taken_at, p.latitude, p.longitude);
  if (!phase || !p.taken_at) return null;
  const sun = sunDirection(new Date(p.taken_at), p.latitude, p.longitude);
  const altitude = Math.round(sun.altitude);
  return {
    when: formatTakenAt(p.taken_at, p.taken_tz ?? timezoneAt(p.latitude, p.longitude)),
    phase: solarPhaseLabel(phase),
    sun: `${Math.abs(altitude)}° ${altitude < 0 ? "below" : "above"} the horizon, azimuth ${Math.round(sun.azimuth)}° (${compassPoint(sun.azimuth)})`,
  };
}

/** The photographer's words; otherwise one factual sentence from the EXIF data */
export function photoStory(p: Photo): string {
  const own = (p.story || p.description)?.trim();
  if (own) return own;
  const info = captureInfo(p);
  const camera = cameraLine(p);
  return [
    `${photoHeading(p)}, photographed${p.location_name ? ` at ${p.location_name}` : ""}`,
    info?.when ? ` on ${info.when}` : "",
    info ? ` (${info.phase.toLowerCase()} light)` : "",
    camera ? ` with a ${camera}` : "",
    ".",
  ].join("");
}

/** Cut at a word boundary for meta descriptions */
export function clip(s: string, max = 160): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

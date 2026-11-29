"use client";

import type { ReactNode } from "react";
import { formatTakenAt } from "@/lib/time";
import { getSolarPhase, solarPhaseLabel } from "@/lib/timeOfDay";
import type { Pin } from "@/lib/pins";
import type { Photo } from "@/types/photo";

/**
 * The StoryBook's faces. `pin` comes from the RLS-guarded pin layer (public photos + the viewer's
 * own); `full` is the same row with EXIF / description, loaded on demand through the same RLS. A row
 * marked private that does not belong to the viewer is never rendered (defence in depth).
 */

export const imageOf = (p: Pick<Pin, "photo_url"> & { image_urls?: string[] | null }) => (p.image_urls?.length ? p.image_urls[0] : p.photo_url);

export const isHidden = (full: Photo | undefined, viewerId: string | null) => Boolean(full?.is_private && full.user_id !== viewerId);

function cameraLine(p: Photo): string {
  return [p.camera_make, p.camera_model]
    .filter(Boolean)
    .join(" ")
    .replace(/^(\w+)( CORPORATION| Corporation)? \1 /i, "$1 ");
}

function exposureLine(p: Photo): string {
  return [p.focal_length && `${Number(p.focal_length)}mm`, p.aperture && `f/${Number(p.aperture)}`, p.shutter_speed, p.iso && `ISO ${p.iso}`]
    .filter(Boolean)
    .join(" · ");
}

/** Left column: title, spot, story, when, light, gear, tags (the live map sits below it, outside) */
export function StoryInfo({ pin, full, n, total, viewerId }: { pin: Pin; full?: Photo; n: number; total: number; viewerId: string | null }) {
  if (isHidden(full, viewerId)) return <p className="text-sm text-neutral-500">🔒 This photo is private.</p>;
  const spotName = pin.location_name?.split(",")[0]?.trim();
  const title = full?.title?.trim() || pin.title?.trim() || spotName || "Untitled";
  const when = formatTakenAt(pin.taken_at, pin.taken_tz);
  const solar = getSolarPhase(pin.taken_at, pin.latitude, pin.longitude);
  const text = (full?.story ?? full?.description ?? "").trim();
  const camera = full ? cameraLine(full) : "";
  const exposure = full ? exposureLine(full) : "";
  const tags = pin.tags.slice(0, 10);
  const row = (k: string, v: ReactNode) => (
    <>
      <dt className="text-neutral-500">{k}</dt>
      <dd className="min-w-0 break-words">{v}</dd>
    </>
  );
  return (
    <div className="flex flex-col gap-3 text-neutral-200">
      <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-300/90">
        Page {n} of {total}
      </p>
      <div>
        <h3 className="text-lg font-bold leading-snug text-white xl:text-xl" dir="auto">{title}</h3>
        {pin.location_name && (
          <p className="mt-1 text-[13px] leading-snug text-neutral-400" dir="auto">📍 {pin.location_name}</p>
        )}
      </div>

      {(solar || full?.is_private) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {solar && <span className="rounded-full bg-amber-300/15 px-2 py-0.5 font-semibold text-amber-200">{solarPhaseLabel(solar)}</span>}
          {full?.is_private && <span className="rounded-full bg-white/5 px-2 py-0.5 text-neutral-400">🔒 Private · only you</span>}
        </div>
      )}

      {text && <p className="whitespace-pre-line text-[13px] leading-relaxed text-neutral-300" dir="auto">{text}</p>}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {when &&
          row(
            "When",
            <>
              {when}
              {pin.taken_tz && <span className="text-neutral-500"> · local ({pin.taken_tz.split("/").pop()?.replace(/_/g, " ")})</span>}
            </>,
          )}
        {row("Where", <span dir="auto">{pin.location_name ?? pin.country ?? "Unknown location"}</span>)}
        {camera && row("Camera", camera)}
        {full?.lens && row("Lens", <span className="text-neutral-300">{full.lens}</span>)}
        {exposure && row("Exposure", <span className="tabular-nums text-neutral-400">{exposure}</span>)}
        {full?.photographer_name && row("Photo", full.photographer_name)}
      </dl>

      {tags.length > 0 && <p className="text-xs leading-relaxed text-amber-300/80">{tags.map((t) => `#${t}`).join(" ")}</p>}
    </div>
  );
}

/** Right pane: the photograph as large as the pane allows, never cropped */
export function PhotoPane({ pin, full, viewerId }: { pin: Pin; full?: Photo; viewerId: string | null }) {
  if (isHidden(full, viewerId)) {
    return <div className="grid h-full place-items-center bg-[#0d0c0a] text-sm text-neutral-500">🔒 This photo is private.</div>;
  }
  const alt = pin.title?.trim() || pin.location_name || "Photo";
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b0a08]">
      {pin.thumb_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={pin.thumb_url} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-20 blur-3xl" draggable={false} />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imageOf(pin)} alt={alt} className="relative h-full w-full object-contain" draggable={false} />
    </div>
  );
}

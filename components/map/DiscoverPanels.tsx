"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMap } from "react-map-gl";
import { getSupabase } from "@/lib/supabase/client";
import { PUBLIC_PHOTO_COLUMNS } from "@/lib/photoColumns";
import { useMapStore } from "@/store/mapStore";
import { useTripStore } from "@/store/tripStore";
import { useIsDesktop } from "@/hooks/useIsDesktop";
import { useFloatingPanel } from "@/components/panels/useFloatingPanel";
import { haversineKm, radiusBox } from "@/lib/walk";
import { getSolarPhase, solarPhaseLabel } from "@/lib/timeOfDay";
import { uid } from "@/lib/trip";
import type { Photo } from "@/types/photo";
import { MAP_ID } from "./constants";
import { photoAlt } from "@/lib/photoText";

const NEW_LIMIT = 30;
/** Only what the filmstrip shows: the full row loads when a card is opened */
const NEW_COLUMNS = "id, latitude, longitude, location_name, title, thumb_url, photo_url, taken_at, created_at";
const NEW_TIMEOUT_MS = 10_000;
type ListPhoto = Pick<Photo, "id" | "latitude" | "longitude" | "location_name" | "title" | "thumb_url" | "photo_url" | "taken_at" | "created_at">;
const RADII = [2, 10, 50] as const;
const ZOOM_FOR_RADIUS: Record<number, number> = { 2: 13, 10: 11, 50: 8.5 };

const PHASE_STYLE = {
  sunrise: "bg-orange-300/20 text-orange-200",
  day: "bg-yellow-200/15 text-yellow-100",
  sunset: "bg-rose-400/20 text-rose-200",
  night: "bg-indigo-400/25 text-indigo-200",
} as const;

/** "Today", "Yesterday", "2d ago", "3w ago", then a plain date */
function relativeDate(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (!Number.isFinite(days) || days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function PhaseBadge({ photo }: { photo: Pick<Photo, "taken_at" | "latitude" | "longitude"> }) {
  const sp = getSolarPhase(photo.taken_at, photo.latitude, photo.longitude);
  if (!sp) return null;
  return <span className={`inline-block max-w-full truncate rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${PHASE_STYLE[sp.phase]}`}>{solarPhaseLabel(sp)}</span>;
}

const distLabel = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);

/** Shared shell: bottom sheet on mobile, right-hand panel on desktop */
function Shell({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
  const panel = useFloatingPanel("discover");
  return (
    <aside
      {...panel.panelProps}
      aria-label={title}
      className="absolute inset-x-2 bottom-[calc(7.25rem+env(safe-area-inset-bottom))] z-30 flex max-h-[48dvh] flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-950/95 text-neutral-100 shadow-2xl backdrop-blur md:inset-x-auto md:bottom-auto md:right-4 md:top-24 md:max-h-[calc(100dvh-8rem)] md:w-[380px]"
    >
      {panel.grips}
      <div {...panel.headerProps} className="flex items-start justify-between gap-2 border-b border-white/10 px-4 py-3 md:cursor-move">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          {subtitle && <p className="truncate text-[11px] text-neutral-400">{subtitle}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label={`Close ${title}`} className="flex h-8 w-8 items-center justify-center text-xl leading-none text-neutral-400 hover:text-white">×</button>
      </div>
      {children}
    </aside>
  );
}

const NEW_PHOTOS_KEY = "storymap_new_photos_open";
let discoverStarted = false;

const saveNewPhotosOpen = (open: boolean) => {
  try {
    localStorage.setItem(NEW_PHOTOS_KEY, String(open));
  } catch {
    /* storage blocked: the preference just isn't remembered */
  }
};

/**
 * Browser only, once: "New Photos" opens by default unless the visitor closed it last time ("false"), then saves the
 * visitor's choice. Switching to Around Me leaves the saved choice alone; opening / closing New Photos itself updates it.
 */
function startDiscoverPrefs(): void {
  if (discoverStarted || typeof window === "undefined") return;
  discoverStarted = true;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(NEW_PHOTOS_KEY);
  } catch {
    /* storage blocked: default to open */
  }
  // A deep link (?route=, ?view=routes) has its own panel: don't cover it on arrival
  const deepLink = ["route", "view", "panel"].some((k) => new URLSearchParams(window.location.search).has(k));
  if (saved !== "false" && !deepLink && useMapStore.getState().discover === null) useMapStore.getState().setDiscover("new");
  useMapStore.subscribe((s, prev) => {
    if (s.discover === prev.discover) return;
    if (s.discover === "new") saveNewPhotosOpen(true);
    else if (prev.discover === "new" && s.discover === null) saveNewPhotosOpen(false);
  });
}

export default function DiscoverPanels() {
  const discover = useMapStore((s) => s.discover);
  const setDiscover = useMapStore((s) => s.setDiscover);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    startDiscoverPrefs();
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  return (
    <>
      {discover === "new" && <NewPhotos onClose={() => setDiscover(null)} />}
      {discover === "around" && <AroundMe onClose={() => setDiscover(null)} toast={showToast} />}
      {toast && (
        <div role="status" aria-live="polite" className="pointer-events-none absolute inset-x-3 bottom-[calc(10.5rem+env(safe-area-inset-bottom))] z-50 mx-auto w-fit max-w-[92vw] rounded-xl bg-neutral-900/95 px-4 py-2.5 text-center text-xs font-medium text-white shadow-2xl ring-1 ring-white/15 md:bottom-24">
          {toast}
        </div>
      )}
    </>
  );
}

/** Opens a photo's card and flies the camera to its exact coordinates */
function useOpenPhoto(onOpened?: () => void) {
  const { [MAP_ID]: map } = useMap();
  const select = useMapStore((s) => s.select);
  return useCallback(
    (p: Pick<Photo, "id" | "latitude" | "longitude">) => {
      select(p.id);
      map?.flyTo({ center: [p.longitude, p.latitude], zoom: 13, duration: 1400, essential: true });
      onOpened?.();
    },
    [map, select, onOpened],
  );
}

/* ------------------------------ New Photos ------------------------------ */

function NewPhotos({ onClose }: { onClose: () => void }) {
  const isDesktop = useIsDesktop();
  const deleted = useMapStore((s) => s.deleted);
  const selectedId = useMapStore((s) => s.selectedId);
  const [photos, setPhotos] = useState<ListPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // On mobile the PhotoCard is a bottom sheet: step out of its way
  const open = useOpenPhoto(isDesktop ? undefined : onClose);

  useEffect(() => {
    let alive = true;
    const abort = new AbortController();
    const fail = () => {
      if (!alive) return;
      alive = false;
      clearTimeout(timer);
      abort.abort();
      setLoading(false);
      setError("Couldn't load the latest photos. Check your connection and try again.");
    };
    // A plain timer, not only the abort signal: the request can also stall before fetch (supabase waits for the session)
    const timer = setTimeout(fail, NEW_TIMEOUT_MS);
    setLoading(true);
    setError(null);
    getSupabase()
      .from("photos")
      .select(NEW_COLUMNS)
      .eq("is_private", false)
      .order("created_at", { ascending: false })
      .limit(NEW_LIMIT)
      .abortSignal(abort.signal)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) return fail();
        clearTimeout(timer);
        setLoading(false);
        setPhotos((data ?? []) as unknown as ListPhoto[]);
      }, fail);
    return () => {
      alive = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [attempt]);

  const visible = useMemo(() => photos.filter((p) => !deleted[p.id]), [photos, deleted]);

  return (
    <Shell title="🆕 New Photos" subtitle={`Latest ${NEW_LIMIT} added to the map`} onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {loading && <p className="px-3 py-6 text-center text-xs text-neutral-400">Loading the latest photos…</p>}
        {error && (
          <div role="alert" className="flex flex-col items-center gap-2 rounded-lg bg-red-950/60 px-3 py-3 text-center text-xs text-red-200">
            <p>{error}</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="min-h-9 rounded-lg bg-white/15 px-4 font-semibold text-white hover:bg-white/25">Try again</button>
          </div>
        )}
        {!loading && !error && !visible.length && <p className="px-3 py-6 text-center text-xs text-neutral-500">No photos yet.</p>}
        <ul className="flex gap-2 md:flex-col md:gap-1">
          {visible.map((p) => (
            <li key={p.id} className="w-36 shrink-0 md:w-auto">
              <button data-track="photo_open"
                type="button"
                onClick={() => open(p)}
                className={`flex w-full flex-col gap-1.5 rounded-xl p-1.5 text-start hover:bg-white/5 md:flex-row md:items-center md:gap-3 ${selectedId === p.id ? "bg-white/10" : ""}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.thumb_url ?? p.photo_url} alt={photoAlt(p)} loading="lazy" decoding="async" className="h-24 w-full rounded-lg bg-neutral-800 object-cover md:h-16 md:w-16 md:shrink-0" />
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block truncate text-xs font-medium" dir="auto">{p.location_name ?? p.title ?? "Untitled"}</span>
                  <span className="flex flex-wrap items-center gap-1 text-[11px] text-neutral-400">
                    <span>{relativeDate(p.created_at)}</span>
                    <PhaseBadge photo={p} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Shell>
  );
}

/* ------------------------------- Around Me ------------------------------ */

function AroundMe({ onClose, toast }: { onClose: () => void; toast: (m: string) => void }) {
  const { [MAP_ID]: map } = useMap();
  const isDesktop = useIsDesktop();
  const userLoc = useMapStore((s) => s.userLoc);
  const setUserLoc = useMapStore((s) => s.setUserLoc);
  const radiusKm = useMapStore((s) => s.aroundRadiusKm);
  const setRadius = useMapStore((s) => s.setAroundRadius);
  const deleted = useMapStore((s) => s.deleted);
  const selectedId = useMapStore((s) => s.selectedId);
  const addStop = useTripStore((s) => s.addStop);
  const [locating, setLocating] = useState(false);
  const [candidates, setCandidates] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = useOpenPhoto(isDesktop ? undefined : onClose);

  const locate = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast("Location isn't available on this device or browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setUserLoc({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      },
      (err) => {
        setLocating(false);
        toast(
          err.code === err.PERMISSION_DENIED
            ? "Location permission was denied. Allow location access in your browser settings to use Around Me."
            : err.code === err.TIMEOUT
              ? "Finding your location timed out. Please try again."
              : "Your location isn't available right now.",
        );
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }, [setUserLoc, toast]);

  // Locate once when the panel opens (the browser asks for permission here)
  useEffect(() => {
    if (!useMapStore.getState().userLoc) locate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fly to the user whenever the position or the radius changes
  const lat = userLoc?.latitude;
  const lng = userLoc?.longitude;
  useEffect(() => {
    if (!map || lat === undefined || lng === undefined) return;
    map.flyTo({ center: [lng, lat], zoom: ZOOM_FOR_RADIUS[radiusKm] ?? 11, duration: 1600, essential: true });
  }, [map, lat, lng, radiusKm]);

  // Public photos inside the circle's bounding box; Haversine below does the exact cut
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    let alive = true;
    setLoading(true);
    setError(null);
    const { south, north, west, east } = radiusBox(lat, lng, radiusKm);
    let q = getSupabase().from("photos").select(PUBLIC_PHOTO_COLUMNS).eq("is_private", false).gte("latitude", south).lte("latitude", north).limit(1000);
    q = west >= -180 && east <= 180 ? q.gte("longitude", west).lte("longitude", east) : q;
    q.then(({ data, error }) => {
      if (!alive) return;
      setLoading(false);
      if (error) return setError(error.message);
      setCandidates((data ?? []) as unknown as Photo[]);
    });
    return () => {
      alive = false;
    };
  }, [lat, lng, radiusKm]);

  const nearby = useMemo(() => {
    if (lat === undefined || lng === undefined) return [];
    return candidates
      .filter((p) => !deleted[p.id])
      .map((photo) => ({ photo, km: haversineKm(lat, lng, photo.latitude, photo.longitude) }))
      .filter((x) => x.km <= radiusKm)
      .sort((a, b) => a.km - b.km);
  }, [candidates, deleted, lat, lng, radiusKm]);

  const directions = (p: Photo) =>
    `https://www.google.com/maps/dir/?api=1&destination=${p.latitude.toFixed(6)},${p.longitude.toFixed(6)}${
      lat !== undefined && lng !== undefined ? `&origin=${lat.toFixed(6)},${lng.toFixed(6)}` : ""
    }&travelmode=driving`;

  const addToTrip = (p: Photo) => {
    addStop(0, {
      id: uid(),
      name: p.location_name ?? p.title ?? "Photo spot",
      latitude: p.latitude,
      longitude: p.longitude,
      source: "storymap",
      thumb: p.thumb_url ?? p.photo_url,
      note: "Added from Around Me",
    });
    toast(`Added “${p.location_name ?? p.title ?? "Photo spot"}” to your Trip Planner (Day 1).`);
  };

  return (
    <Shell title="📍 Around Me" subtitle={userLoc ? `${nearby.length} photo${nearby.length === 1 ? "" : "s"} within ${radiusKm} km` : "Share your location to see nearby spots"} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-2 text-xs">
        <div role="radiogroup" aria-label="Search radius" className="flex rounded-xl bg-white/5 p-0.5">
          {RADII.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={radiusKm === r}
              onClick={() => setRadius(r)}
              className={`min-h-8 rounded-lg px-3 font-semibold transition ${radiusKm === r ? "bg-amber-300 text-neutral-900" : "text-neutral-300 hover:bg-white/10"}`}
            >
              {r} km
            </button>
          ))}
        </div>
        <button type="button" onClick={locate} disabled={locating} className="ml-auto min-h-8 rounded-lg bg-blue-500/20 px-3 font-semibold text-blue-200 hover:bg-blue-500/30 disabled:opacity-60">
          {locating ? "Locating…" : userLoc ? "↻ Update" : "Use my location"}
        </button>
        {(loading || locating) && <span className="h-3 w-3 animate-spin rounded-full border-2 border-neutral-600 border-t-neutral-200" aria-label="Loading" />}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {error && <p className="rounded-lg bg-red-950/60 px-3 py-2 text-xs text-red-200">{error}</p>}
        {!userLoc && !locating && <p className="px-3 py-6 text-center text-xs text-neutral-500">Tap “Use my location” to find photo spots around you.</p>}
        {userLoc && !loading && !error && !nearby.length && <p className="px-3 py-6 text-center text-xs text-neutral-500">No photos within {radiusKm} km. Try a bigger radius.</p>}
        <ul className="space-y-1">
          {nearby.map(({ photo: p, km }) => (
            <li key={p.id} className={`rounded-xl p-1.5 ${selectedId === p.id ? "bg-white/10" : "hover:bg-white/5"}`}>
              <button data-track="photo_open" type="button" onClick={() => open(p)} className="flex w-full items-center gap-2.5 text-start">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.thumb_url ?? p.photo_url} alt={photoAlt(p)} loading="lazy" className="h-12 w-12 shrink-0 rounded-lg bg-neutral-800 object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium" dir="auto">{p.location_name ?? p.title ?? "Untitled"}</span>
                  <span className="flex flex-wrap items-center gap-1 text-[11px] text-neutral-400">
                    <span className="font-semibold text-blue-300">{distLabel(km)} away</span>
                    <PhaseBadge photo={p} />
                  </span>
                </span>
              </button>
              <div className="mt-1.5 flex gap-1.5 ps-14">
                <a data-track="external_link" href={directions(p)} target="_blank" rel="noopener noreferrer" className="flex min-h-8 items-center rounded-lg bg-white/10 px-2.5 text-[11px] font-semibold hover:bg-white/20">
                  🧭 Directions
                </a>
                <button type="button" onClick={() => addToTrip(p)} className="min-h-8 rounded-lg bg-white/10 px-2.5 text-[11px] font-semibold hover:bg-white/20">
                  + Trip Planner
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Shell>
  );
}

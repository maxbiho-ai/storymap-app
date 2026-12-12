"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import type { Trip } from "@/lib/trip";
import { useMapStore } from "@/store/mapStore";
import { boxFilter, matchPhotos, type GeoPhoto } from "./photoMatch";
import { useImportStore } from "./store";

const PAGE = 1000;
const STOPS_PER_QUERY = 25;

async function fetchNear(userId: string, stops: { latitude: number; longitude: number }[]): Promise<GeoPhoto[]> {
  const found = new Map<string, GeoPhoto>();
  for (let i = 0; i < stops.length; i += STOPS_PER_QUERY) {
    const filter = boxFilter(stops.slice(i, i + STOPS_PER_QUERY));
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await getSupabase()
        .from("photos")
        .select("id, latitude, longitude")
        .eq("user_id", userId)
        .or(filter)
        .order("id")
        .range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const p of (data ?? []) as GeoPhoto[]) found.set(p.id, p);
      if ((data?.length ?? 0) < PAGE) break;
    }
  }
  return [...found.values()];
}

/** stop id → the signed-in user's photos taken within 250 m of it */
export function usePhotoMatches(trip: Trip | null): Record<string, string[]> {
  const userId = useMapStore((s) => s.currentUserId);
  const deleted = useMapStore((s) => s.deleted);
  const version = useImportStore((s) => s.photoVersion);
  const stops = useMemo(() => trip?.days.flatMap((d) => d.stops) ?? [], [trip]);
  // Re-query only when a stop's position changes, not on every rename
  const key = stops.map((s) => `${s.id}:${s.latitude.toFixed(4)},${s.longitude.toFixed(4)}`).join(";");
  const [photos, setPhotos] = useState<GeoPhoto[]>([]);

  useEffect(() => {
    if (!userId || !stops.length) return setPhotos([]);
    let alive = true;
    fetchNear(userId, stops)
      .then((p) => alive && setPhotos(p))
      .catch((err) => console.warn("[itinerary] photo matching failed", err));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, key, version]);

  return useMemo(() => matchPhotos(stops, photos.filter((p) => !deleted[p.id])), [stops, photos, deleted]);
}

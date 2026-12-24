"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { fetchGpsPrivacy, type GpsPrivacy } from "@/lib/gpsPrivacy";

let cache: Promise<Map<string, GpsPrivacy>> | null = null;
export const forgetGpsPrivacy = () => {
  cache = null;
};

/** The GPS privacy level of a photo's uploader */
export function useGpsPrivacy(userId: string | null | undefined): GpsPrivacy {
  const [level, setLevel] = useState<GpsPrivacy>("exact");
  useEffect(() => {
    let alive = true;
    cache ??= fetchGpsPrivacy(getSupabase());
    void cache.then((m) => alive && setLevel((userId && m.get(userId)) || "exact"));
    return () => {
      alive = false;
    };
  }, [userId]);
  return level;
}

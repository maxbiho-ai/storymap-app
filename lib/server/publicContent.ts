import "server-only";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { PUBLIC_PHOTO_COLUMNS } from "@/lib/photoColumns";
import { normalizeRoute, type CuratedRoute } from "@/lib/readyRoutes";
import type { Photo } from "@/types/photo";
import { fetchGpsPrivacy, type GpsPrivacy } from "@/lib/gpsPrivacy";

/**
 * What search engines may see: read with the anon key, so RLS applies exactly as for a signed-out visitor
 * (never the service role here). Query errors throw: a database hiccup must not turn a page into a 404.
 */
function anon() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are missing");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const getPublicPhoto = cache(async (id: string): Promise<Photo | null> => {
  if (!UUID.test(id)) return null;
  const { data, error } = await anon().from("photos").select(PUBLIC_PHOTO_COLUMNS).eq("id", id).eq("is_private", false).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as unknown as Photo | null) ?? null;
});

/** The uploader's GPS privacy level ("exact" before migration 016) */
export async function getGpsPrivacy(userId: string): Promise<GpsPrivacy> {
  return (await fetchGpsPrivacy(anon())).get(userId) ?? "exact";
}

export type PhotoLink = Pick<Photo, "id" | "title" | "location_name" | "thumb_url" | "photo_url">;

/** Other public photos from the same spot */
export async function getPhotosAt(location: string, excludeId: string): Promise<PhotoLink[]> {
  const { data, error } = await anon()
    .from("photos")
    .select("id, title, location_name, thumb_url, photo_url")
    .eq("is_private", false)
    .eq("location_name", location)
    .neq("id", excludeId)
    .order("taken_at", { ascending: false })
    .limit(8);
  if (error) throw new Error(error.message);
  return (data ?? []) as PhotoLink[];
}

/** Which of these ids have a public photo page */
export async function getPublicPhotoIds(ids: string[]): Promise<Set<string>> {
  const valid = ids.filter((id) => UUID.test(id));
  if (!valid.length) return new Set();
  const { data, error } = await anon().from("photos").select("id").eq("is_private", false).in("id", valid);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r) => r.id as string));
}

export const getPublishedRoute = cache(async (slug: string): Promise<CuratedRoute | null> => {
  const { data, error } = await anon().from("curated_routes").select("*").eq("slug", slug).eq("published", true).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? normalizeRoute(data as CuratedRoute) : null;
});

export async function listPublicPhotos() {
  const out: { id: string; created_at: string; photo_url: string }[] = [];
  // PostgREST caps a response at 1000 rows
  for (let from = 0; ; from += 1000) {
    const { data, error } = await anon().from("photos").select("id, created_at, photo_url").eq("is_private", false).order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as typeof out));
    if ((data?.length ?? 0) < 1000) return out;
  }
}

export async function listPublishedRoutes() {
  const { data, error } = await anon().from("curated_routes").select("slug, updated_at, created_at, cover_url").eq("published", true).order("sort_order");
  if (error) throw new Error(error.message);
  return (data ?? []) as { slug: string; updated_at: string | null; created_at: string; cover_url: string | null }[];
}

import { getSupabase } from "@/lib/supabase/client";
import { MATCH_RADIUS_KM, pickPhoto, type SpotCandidate, type SpotLink } from "@/lib/deepLink";

const COLUMNS = "id, latitude, longitude, source_key, storage_path";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The photo a spot link points at, among the rows this visitor may read (row level security applies) */
export async function findSpotPhoto(link: SpotLink): Promise<SpotCandidate | null> {
  const db = getSupabase();
  // A box around the point; pickPhoto then applies the real 50 m radius. Longitude degrees shrink towards the poles.
  const dLat = MATCH_RADIUS_KM / 111;
  const dLng = dLat / Math.max(0.05, Math.cos((link.lat * Math.PI) / 180));
  const [near, byId] = await Promise.all([
    db.from("photos").select(COLUMNS)
      .gte("latitude", link.lat - dLat).lte("latitude", link.lat + dLat)
      .gte("longitude", link.lng - dLng).lte("longitude", link.lng + dLng)
      .limit(500),
    link.photo && UUID.test(link.photo) ? db.from("photos").select(COLUMNS).eq("id", link.photo).limit(1) : null,
  ]);
  return pickPhoto([...((byId?.data ?? []) as SpotCandidate[]), ...((near.data ?? []) as SpotCandidate[])], link);
}

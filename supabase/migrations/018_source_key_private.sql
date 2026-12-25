-- StoryMap 018: photos.source_key holds the full local folder path (trip names, Hebrew included): no longer public.
-- Run in Supabase Dashboard -> SQL Editor AFTER 017 AND AFTER the new code is live: the old app selects source_key and
-- every photo query it makes would fail with "permission denied". Safe to re-run. Changes no data.
--
-- anon / authenticated may read every photos column except source_folder and source_key. Owners and admins still see the
-- folder through photo_source_folders() (migration 013). The service role (import / fix scripts, API routes) is unaffected.
--    NOTE: a column added to photos later must be added to this GRANT list, or clients can't read it.

REVOKE SELECT ON photos FROM anon, authenticated;
REVOKE SELECT (source_key, source_folder) ON photos FROM anon, authenticated;
GRANT SELECT (
  id, user_id, title, description, storage_path, photo_url, thumb_url, latitude, longitude, is_manual_location,
  location_name, taken_at, taken_tz, camera_make, camera_model, lens, focal_length, aperture, shutter_speed, iso,
  width, height, tags, is_private, photographer_name, created_at, story, image_urls, storage_provider, storage_keys,
  source, external_id, access_info, permit_info, country, gps_source, file_stem
) ON photos TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

-- StoryMap 021: signed-in users may no longer change the file paths on their photos rows.
-- Run in Supabase Dashboard -> SQL Editor (needs 001-018). Safe to re-run. Changes no data.
--
-- Table-wide UPDATE is replaced by a column list. Left out on purpose: id, user_id, storage_path, storage_keys,
-- storage_provider, photo_url, thumb_url, image_urls, source, external_id, source_key, source_folder.
-- The service role (API routes, import scripts) and SECURITY DEFINER triggers are not affected.
--    NOTE: a column the app should let users edit must be added to this GRANT list.

REVOKE UPDATE ON public.photos FROM PUBLIC, anon, authenticated;
GRANT UPDATE (
  title, description, story, tags, is_private, photographer_name,
  latitude, longitude, is_manual_location, location_name, country, taken_at, taken_tz,
  access_info, permit_info
) ON public.photos TO authenticated;

NOTIFY pgrst, 'reload schema';

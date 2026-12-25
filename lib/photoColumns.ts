/**
 * Every photos column a browser client may read. Use this instead of select("*") / .select(): source_folder and source_key
 * (the archive importer's local folder paths) are readable only by the owner / admins through the photo_source_folders
 * RPC (migrations 013 and 018), so a select("*") with the public key fails with "permission denied".
 * Keep in sync with the GRANT list in supabase/migrations/018_source_key_private.sql.
 */
export const PUBLIC_PHOTO_COLUMNS =
  "id, user_id, title, description, storage_path, photo_url, thumb_url, latitude, longitude, is_manual_location, location_name, " +
  "taken_at, taken_tz, camera_make, camera_model, lens, focal_length, aperture, shutter_speed, iso, width, height, tags, is_private, " +
  "photographer_name, created_at, story, image_urls, storage_provider, storage_keys, source, external_id, access_info, permit_info, " +
  "country, gps_source";

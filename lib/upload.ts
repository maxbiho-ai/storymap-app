import { getSupabase } from "@/lib/supabase/client";
import { PUBLIC_PHOTO_COLUMNS } from "@/lib/photoColumns";
import type { ExtractedExif, Photo, PhotoInsert } from "@/types/photo";
import type { CompressedImage } from "@/lib/compress";
import { discardR2, putToR2, signPhotoUpload } from "@/lib/r2Upload";

/** Final, resolved values for one photo (location, time, translated text...) */
export interface UploadFields {
  latitude: number;
  longitude: number;
  is_manual_location: boolean;
  taken_at: string | null;
  taken_tz: string | null;
  title: string | null;
  description: string | null;
  location_name: string | null;
  photographer_name: string | null;
  tags: string[];
  is_private: boolean;
  access_info?: string | null;
  permit_info?: string | null;
}

/**
 * Steps (c)+(d): upload to Storage, then insert the DB row.
 * If the insert fails, the files are removed so nothing is left orphaned.
 */
export async function uploadPhoto(
  userId: string,
  compressed: CompressedImage,
  exif: ExtractedExif,
  fields: UploadFields,
): Promise<Photo> {
  const supabase = getSupabase();

  // Cloudflare R2: the server hands out upload addresses inside <user_id>/ (creators only), the browser PUTs the files
  const { main, thumb } = await signPhotoUpload();
  const keys = [main.key, thumb.key];
  try {
    await Promise.all([putToR2(main, compressed.file), putToR2(thumb, compressed.thumb)]);
  } catch (e) {
    await discardR2(keys);
    throw new Error(`Storage upload failed: ${e instanceof Error ? e.message : String(e)}`);
  }

  const row: PhotoInsert = {
    user_id: userId,
    storage_provider: "r2",
    storage_path: main.key,
    storage_keys: keys,
    photo_url: main.url,
    thumb_url: thumb.url,
    width: compressed.width,
    height: compressed.height,
    camera_make: exif.camera_make,
    camera_model: exif.camera_model,
    lens: exif.lens,
    focal_length: exif.focal_length,
    aperture: exif.aperture,
    shutter_speed: exif.shutter_speed,
    iso: exif.iso,
    ...fields,
  };

  const { data, error } = await supabase.from("photos").insert(row).select(PUBLIC_PHOTO_COLUMNS).single();
  if (error) {
    await discardR2(keys);
    throw new Error(`Saving to the database failed: ${error.message}`);
  }
  return data as unknown as Photo;
}

-- StoryMap: image files moved from Supabase Storage (bucket `photos`) to Cloudflare R2, with the SAME object keys.
-- photos and curated_routes were rewritten by the migration script. planned_trips is not readable by the service role,
-- so its saved trips (stop thumbnails and reference photos inside `plan`) are rewritten here: the URL prefix only changes.
-- Run once in the Supabase SQL Editor. Safe to re-run (it only touches rows that still contain the old prefix).

-- 1. How many saved trips still point at Supabase Storage?
SELECT count(*) AS trips_to_fix
FROM planned_trips
WHERE plan::text LIKE '%https://egbejvtabujgdfdazdsu.supabase.co/storage/v1/object/public/photos/%';

-- 2. Rewrite them
UPDATE planned_trips
SET plan = replace(
  plan::text,
  'https://egbejvtabujgdfdazdsu.supabase.co/storage/v1/object/public/photos/',
  'https://pub-3cdad1c3986049dda8262819bf66c062.r2.dev/'
)::jsonb
WHERE plan::text LIKE '%https://egbejvtabujgdfdazdsu.supabase.co/storage/v1/object/public/photos/%';

-- 3. Any other column anywhere still pointing at the old bucket? (expect 0 rows)
SELECT 'profiles' AS t, count(*) FROM profiles WHERE avatar_url LIKE '%/storage/v1/object/public/photos/%'
UNION ALL
SELECT 'planned_trips', count(*) FROM planned_trips WHERE plan::text LIKE '%/storage/v1/object/public/photos/%';

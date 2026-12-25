-- StoryMap 017: a public camera file name, so photo links no longer need photos.source_key (the full folder path).
-- Run in Supabase Dashboard -> SQL Editor BEFORE deploying the code that selects file_stem. Safe to re-run.
-- Only adds a column: the currently deployed app keeps working.
--
--   file_stem   "trip 7 - .../12 - haifoss/dsc_2366" → "dsc_2366". NULL unless the last part looks like a camera
--               file name, so hand-named files never become public.

ALTER TABLE photos
  ADD COLUMN IF NOT EXISTS file_stem TEXT GENERATED ALWAYS AS (
    substring(substring(source_key from '[^/]*$') from '^[a-z]{1,4}[-_]?[0-9]+(?:[-_][a-z0-9]+)*(?: copy)?$')
  ) STORED;

GRANT SELECT (file_stem) ON photos TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

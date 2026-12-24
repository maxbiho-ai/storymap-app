-- StoryMap 016: per-user GPS privacy ('exact' | 'approx' | 'hidden')
-- Run in Supabase Dashboard -> SQL Editor. Safe to re-run. Changes no coordinates by itself (everyone starts 'exact').
--
-- For 'approx' (2 decimals, ~1 km) and 'hidden' (1 decimal, ~10 km) the ROUNDED point is what photos.latitude /
-- longitude hold, so the public API can't return more than the app shows. The exact point moves to photo_private_gps
-- (readable by its owner and admins only) and comes back when the user switches to 'exact' again.

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS gps_privacy TEXT NOT NULL DEFAULT 'exact' CHECK (gps_privacy IN ('exact', 'approx', 'hidden'));

CREATE TABLE IF NOT EXISTS photo_private_gps (
  -- Deferred: the BEFORE INSERT trigger on photos writes here before the photo row exists
  photo_id  UUID PRIMARY KEY REFERENCES photos(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  latitude  DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL
);
ALTER TABLE photo_private_gps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners and admins read exact GPS" ON photo_private_gps;
CREATE POLICY "Owners and admins read exact GPS" ON photo_private_gps FOR SELECT TO authenticated
  USING (public.app_is_admin() OR EXISTS (SELECT 1 FROM photos p WHERE p.id = photo_id AND p.user_id = auth.uid()));
GRANT SELECT ON photo_private_gps TO authenticated;

CREATE OR REPLACE FUNCTION public.round_photo_gps()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pref TEXT; digits INTEGER;
BEGIN
  IF current_setting('app.gps_reapply', TRUE) = '1' THEN RETURN NEW; END IF;
  -- An update that keeps the point must not overwrite the stored exact one with the rounded one
  IF TG_OP = 'UPDATE' AND NEW.latitude IS NOT DISTINCT FROM OLD.latitude AND NEW.longitude IS NOT DISTINCT FROM OLD.longitude THEN
    RETURN NEW;
  END IF;
  SELECT gps_privacy INTO pref FROM profiles WHERE id = NEW.user_id;
  IF pref IS NULL OR pref = 'exact' THEN
    DELETE FROM photo_private_gps WHERE photo_id = NEW.id;
    RETURN NEW;
  END IF;
  digits := CASE pref WHEN 'approx' THEN 2 ELSE 1 END;
  INSERT INTO photo_private_gps (photo_id, latitude, longitude) VALUES (NEW.id, NEW.latitude, NEW.longitude)
    ON CONFLICT (photo_id) DO UPDATE SET latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude;
  NEW.latitude := round(NEW.latitude::numeric, digits);
  NEW.longitude := round(NEW.longitude::numeric, digits);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_round_photo_gps ON photos;
CREATE TRIGGER trg_round_photo_gps
  BEFORE INSERT OR UPDATE OF latitude, longitude ON photos
  FOR EACH ROW EXECUTE FUNCTION public.round_photo_gps();

-- Changing the setting re-applies it to every photo the user already has
CREATE OR REPLACE FUNCTION public.apply_gps_privacy()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE digits INTEGER;
BEGIN
  IF NEW.gps_privacy IS NOT DISTINCT FROM OLD.gps_privacy THEN RETURN NEW; END IF;
  PERFORM set_config('app.gps_reapply', '1', TRUE);
  UPDATE photos p SET latitude = g.latitude, longitude = g.longitude
    FROM photo_private_gps g WHERE g.photo_id = p.id AND p.user_id = NEW.id;
  IF NEW.gps_privacy = 'exact' THEN
    DELETE FROM photo_private_gps g USING photos p WHERE g.photo_id = p.id AND p.user_id = NEW.id;
  ELSE
    digits := CASE NEW.gps_privacy WHEN 'approx' THEN 2 ELSE 1 END;
    INSERT INTO photo_private_gps (photo_id, latitude, longitude)
      SELECT id, latitude, longitude FROM photos WHERE user_id = NEW.id
      ON CONFLICT (photo_id) DO UPDATE SET latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude;
    UPDATE photos SET latitude = round(latitude::numeric, digits), longitude = round(longitude::numeric, digits)
      WHERE user_id = NEW.id;
  END IF;
  PERFORM set_config('app.gps_reapply', '', TRUE);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_apply_gps_privacy ON profiles;
CREATE TRIGGER trg_apply_gps_privacy
  AFTER UPDATE OF gps_privacy ON profiles
  FOR EACH ROW EXECUTE FUNCTION public.apply_gps_privacy();

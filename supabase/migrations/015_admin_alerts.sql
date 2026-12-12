-- StoryMap 015: Telegram alerts for the admin (sign-ins and access requests), controlled from the Admin panel
-- Run in Supabase Dashboard -> SQL Editor. Safe to re-run.

-- One row of settings. whatsapp_level (the name predates the switch to Telegram): 'all' = every sign-in + access requests, 'new' = first sign-in of a new user +
-- access requests, 'requests' = access requests only, 'off' = nothing
CREATE TABLE IF NOT EXISTS admin_settings (
  id             BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  whatsapp_level TEXT NOT NULL DEFAULT 'all' CHECK (whatsapp_level IN ('all', 'new', 'requests', 'off'))
);
INSERT INTO admin_settings (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING;

ALTER TABLE admin_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read settings" ON admin_settings;
CREATE POLICY "Admins read settings" ON admin_settings FOR SELECT TO authenticated USING (public.app_is_admin());
DROP POLICY IF EXISTS "Admins change settings" ON admin_settings;
CREATE POLICY "Admins change settings" ON admin_settings FOR UPDATE TO authenticated
  USING (public.app_is_admin()) WITH CHECK (public.app_is_admin());

-- The last sign-in seen per user, so each one alerts once. No policies: only the functions below touch it
CREATE TABLE IF NOT EXISTS login_alerts (
  user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  sign_in_at TIMESTAMPTZ,
  sent_at    TIMESTAMPTZ
);
ALTER TABLE login_alerts ENABLE ROW LEVEL SECURITY;

-- Whoever already signed in is not a "new user"
INSERT INTO login_alerts (user_id, sign_in_at)
SELECT id, last_sign_in_at FROM auth.users WHERE last_sign_in_at IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

-- Called by the server right after the caller signs in. Returns what to alert about, or NULL
CREATE OR REPLACE FUNCTION public.claim_login_alert()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid     UUID := auth.uid();
  u       RECORD;
  lvl     TEXT;
  is_new  BOOLEAN;
  changed INTEGER;
BEGIN
  IF uid IS NULL THEN RETURN NULL; END IF;
  SELECT email, last_sign_in_at, raw_user_meta_data INTO u FROM auth.users WHERE id = uid;
  IF u.last_sign_in_at IS NULL THEN RETURN NULL; END IF;

  INSERT INTO login_alerts (user_id, sign_in_at) VALUES (uid, u.last_sign_in_at) ON CONFLICT (user_id) DO NOTHING;
  GET DIAGNOSTICS changed = ROW_COUNT;
  is_new := changed = 1;

  IF NOT is_new THEN
    -- A sign-in not seen before, and at most one alert per user per 10 minutes
    UPDATE login_alerts SET sign_in_at = u.last_sign_in_at
    WHERE user_id = uid
      AND sign_in_at IS DISTINCT FROM u.last_sign_in_at
      AND (sent_at IS NULL OR sent_at < now() - INTERVAL '10 minutes');
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;

  SELECT whatsapp_level INTO lvl FROM admin_settings;
  IF lvl = 'all' OR (lvl = 'new' AND is_new) THEN
    UPDATE login_alerts SET sent_at = now() WHERE user_id = uid;
    RETURN jsonb_build_object('email', u.email, 'name', u.raw_user_meta_data ->> 'full_name', 'is_new', is_new);
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.whatsapp_request_alerts_on()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT whatsapp_level <> 'off' FROM admin_settings), FALSE)
$$;

REVOKE ALL ON FUNCTION public.claim_login_alert() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.whatsapp_request_alerts_on() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_login_alert() TO authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_request_alerts_on() TO authenticated;

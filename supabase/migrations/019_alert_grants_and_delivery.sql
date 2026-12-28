-- StoryMap 019: table access for the alerts, retry after a failed Telegram send, "Ignore own sign-ins"
-- Run in Supabase Dashboard -> SQL Editor (needs 015), then deploy the matching app code. Safe to re-run.

-- 015 granted no table access, so the server key was refused. Admins only, through the 015 policies, for signed-in users
GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT SELECT, UPDATE ON admin_settings TO authenticated;
GRANT ALL ON admin_settings, login_alerts TO service_role;
GRANT SELECT ON profiles TO service_role;
REVOKE ALL ON login_alerts FROM anon, authenticated;
REVOKE ALL ON admin_settings FROM anon;
ALTER TABLE admin_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_alerts ENABLE ROW LEVEL SECURITY;

ALTER TABLE admin_settings ADD COLUMN IF NOT EXISTS ignore_own_signins BOOLEAN NOT NULL DEFAULT TRUE;
-- Set while one request is sending, so two tabs do not send the same alert twice
ALTER TABLE login_alerts ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;

-- login_alerts.sign_in_at is now the last sign-in that was DEALT WITH (sent, or not wanted). NULL = a new user
CREATE OR REPLACE FUNCTION public.login_alert_due(p_uid UUID, p_own BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  signed_in  TIMESTAMPTZ;
  seen       login_alerts%ROWTYPE;
  lvl        TEXT;
  ignore_own BOOLEAN;
  is_new     BOOLEAN;
BEGIN
  SELECT last_sign_in_at INTO signed_in FROM auth.users WHERE id = p_uid;
  IF signed_in IS NULL THEN RETURN jsonb_build_object('due', FALSE, 'done', TRUE); END IF;

  INSERT INTO login_alerts (user_id) VALUES (p_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO seen FROM login_alerts WHERE user_id = p_uid FOR UPDATE;
  IF seen.sign_in_at IS NOT DISTINCT FROM signed_in THEN RETURN jsonb_build_object('due', FALSE, 'done', TRUE); END IF;
  is_new := seen.sign_in_at IS NULL;

  SELECT whatsapp_level, ignore_own_signins INTO lvl, ignore_own FROM admin_settings;
  lvl := COALESCE(lvl, 'all');
  IF (p_own AND COALESCE(ignore_own, TRUE)) OR NOT (lvl = 'all' OR (lvl = 'new' AND is_new)) THEN
    UPDATE login_alerts SET sign_in_at = signed_in WHERE user_id = p_uid;
    RETURN jsonb_build_object('due', FALSE, 'done', TRUE);
  END IF;

  IF seen.claimed_at > now() - INTERVAL '30 seconds' THEN RETURN jsonb_build_object('due', FALSE, 'done', FALSE); END IF;
  UPDATE login_alerts SET claimed_at = now() WHERE user_id = p_uid;
  RETURN jsonb_build_object('due', TRUE, 'is_new', is_new, 'sign_in_at', signed_in);
END $$;

-- Telegram accepted the message
CREATE OR REPLACE FUNCTION public.login_alert_sent(p_uid UUID, p_sign_in_at TIMESTAMPTZ)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE login_alerts SET sign_in_at = p_sign_in_at, sent_at = now(), claimed_at = NULL WHERE user_id = p_uid
$$;

-- It did not: free the claim, so the next page load tries again
CREATE OR REPLACE FUNCTION public.login_alert_failed(p_uid UUID)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE login_alerts SET claimed_at = NULL WHERE user_id = p_uid
$$;

REVOKE ALL ON FUNCTION public.login_alert_due(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.login_alert_sent(UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.login_alert_failed(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.login_alert_due(UUID, BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION public.login_alert_sent(UUID, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.login_alert_failed(UUID) TO service_role;

-- The old one marked a sign-in as reported before sending, and any signed-in user could call it
DROP FUNCTION IF EXISTS public.claim_login_alert();

NOTIFY pgrst, 'reload schema';

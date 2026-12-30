-- StoryMap 022: every signed-in user may upload 100 photos, no approval. VIP (quota NULL) and admins are unlimited.
-- Run in Supabase Dashboard -> SQL Editor (needs 010), BEFORE deploying the matching app code. Safe to re-run.
-- Changes defaults only; supabase/scripts/raise_quotas.sql updates existing rows.
-- can_upload stays as an off switch: the Admin panel can turn uploading off for one account.

ALTER TABLE public.profiles       ALTER COLUMN can_upload    SET DEFAULT TRUE;
ALTER TABLE public.profiles       ALTER COLUMN photo_quota   SET DEFAULT 100;
-- Invite codes and pre-approved emails grant VIP
ALTER TABLE public.invite_codes   ALTER COLUMN quota_granted SET DEFAULT NULL;
ALTER TABLE public.allowed_emails ALTER COLUMN quota_granted SET DEFAULT NULL;

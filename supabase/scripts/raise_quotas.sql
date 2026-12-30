-- One-time update of existing StoryMap rows. Run AFTER migration 022, in the Supabase SQL Editor.
-- Run it ONCE: a later run would turn uploading back on for accounts you turned off.

-- CHECK (read only)
SELECT is_admin, can_upload, photo_quota, count(*) AS users
  FROM public.profiles GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- UPDATE
BEGIN;

-- 1. Everyone may upload, with at least 100 photos
UPDATE public.profiles
   SET can_upload = TRUE,
       photo_quota = CASE WHEN photo_quota IS NULL OR photo_quota < 0 THEN photo_quota ELSE GREATEST(photo_quota, 100) END
 WHERE NOT is_admin AND (NOT can_upload OR photo_quota BETWEEN 0 AND 99);

-- 2. Accounts you approved before become VIP (unlimited)
UPDATE public.profiles
   SET photo_quota = NULL
 WHERE NOT is_admin
   AND (photo_quota >= 500
        OR id IN (SELECT user_id FROM public.access_requests WHERE status = 'approved')
        OR id IN (SELECT user_id FROM public.invite_redemptions)
        OR id IN (SELECT u.id FROM auth.users u JOIN public.allowed_emails a ON a.email = lower(u.email)
                   WHERE u.email_confirmed_at IS NOT NULL));

-- 3. Existing invite codes and pre-approved emails grant VIP
UPDATE public.invite_codes   SET quota_granted = NULL WHERE quota_granted IS NOT NULL;
UPDATE public.allowed_emails SET quota_granted = NULL WHERE quota_granted IS NOT NULL;

-- 4. Old "upload access" requests are moot now; from here on a pending request means a VIP request
UPDATE public.access_requests SET status = 'dismissed' WHERE status = 'pending';

COMMIT;

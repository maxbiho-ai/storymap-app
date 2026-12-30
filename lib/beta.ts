"use client";

import { getSupabase } from "@/lib/supabase/client";

/** What the signed-in user may do. quota null = unlimited (the DB stores NULL or -1) */
export interface CreatorAccess {
  isAdmin: boolean;
  canUpload: boolean;
  quota: number | null;
  used: number;
}

/** Every signed-in user (keep in sync with migration 022). VIP and admin are unlimited */
export const REGULAR_PHOTO_QUOTA = 100;

/** Shown wherever VIP is offered */
export const VIP_LAUNCH_TEXT = "Free for life while in launch — Unlimited uploads.";
export const VIP_AFTER_LAUNCH_TEXT = "After launch: $19/year, or $24/year for both StoryMap + StoryZoo.";

export const NO_ACCESS: CreatorAccess = { isAdmin: false, canUpload: false, quota: REGULAR_PHOTO_QUOTA, used: 0 };
export const isUnlimited = (quota: number | null | undefined) => quota == null || quota < 0;
/** Photos still allowed (Infinity when unlimited, 0 without upload access) */
export const photosLeft = (a: CreatorAccess) =>
  a.isAdmin || (a.canUpload && isUnlimited(a.quota)) ? Infinity : a.canUpload ? Math.max(0, (a.quota ?? 0) - a.used) : 0;
/** VIP = upload access with no quota; admins count too */
export const isVip = (a: CreatorAccess) => a.isAdmin || (a.canUpload && isUnlimited(a.quota));
export const mayUpload = (a: CreatorAccess) => photosLeft(a) > 0;
export const quotaLabel = (a: CreatorAccess) =>
  isVip(a) ? `${a.isAdmin ? "Admin" : "VIP"}: Unlimited` : `Free: ${a.used} / ${a.quota} photos used`;

export async function fetchAccess(userId: string): Promise<CreatorAccess> {
  const db = getSupabase();
  const [{ data: p }, { count }] = await Promise.all([
    db.from("profiles").select("is_admin, can_upload, photo_quota").eq("id", userId).maybeSingle(),
    db.from("photos").select("id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  if (!p) return NO_ACCESS;
  return {
    isAdmin: Boolean(p.is_admin),
    canUpload: Boolean(p.can_upload),
    quota: isUnlimited(p.photo_quota as number | null) ? null : (p.photo_quota as number),
    used: count ?? 0,
  };
}

/** Validates the code on the server: grants upload access and quota, burns one use */
export async function redeemInviteCode(code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data, error } = await getSupabase().rpc("redeem_invite_code", { p_code: code });
  if (error) return { ok: false, error: error.message };
  const r = data as { ok: boolean; error?: string };
  return r.ok ? { ok: true } : { ok: false, error: r.error ?? "Invalid invite code" };
}

/** When the caller's open access request was sent, or null */
export async function pendingRequestDate(userId: string): Promise<string | null> {
  const { data } = await getSupabase().from("access_requests").select("created_at").eq("user_id", userId).eq("status", "pending").limit(1);
  return (data?.[0]?.created_at as string | undefined) ?? null;
}

/** What people are told to expect after asking for VIP */
export const ACCESS_REVIEW_TIME = "usually within 3 days";

/** Saves the request, then pings the admin. A failed notification never fails the request. */
export async function submitAccessRequest(input: { userId: string; email: string; fullName: string; message: string }): Promise<void> {
  const db = getSupabase();
  const { error } = await db.from("access_requests").insert({
    user_id: input.userId,
    email: input.email,
    full_name: input.fullName.trim() || null,
    message: input.message.trim().slice(0, 500) || null,
  });
  if (error) {
    if (error.code === "23505") throw new Error("You already have a pending request. We will get back to you soon.");
    throw new Error(error.message);
  }
  try {
    const { data } = await db.auth.getSession();
    const token = data.session?.access_token;
    if (token) await fetch("/api/request-access-notify", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  } catch {
    /* saved already; the admin sees it in the panel */
  }
}

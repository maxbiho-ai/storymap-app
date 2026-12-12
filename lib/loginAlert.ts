"use client";

import type { Session } from "@supabase/supabase-js";

const KEY = "storymap_login_alerted";

/** Reports a sign-in to the server once. Token refreshes and reloads keep the same last_sign_in_at, so they are skipped */
export function reportSignIn(session: Session): void {
  const stamp = `${session.user.id}|${session.user.last_sign_in_at}`;
  try {
    if (localStorage.getItem(KEY) === stamp) return;
    localStorage.setItem(KEY, stamp);
  } catch {
    /* storage blocked: the server still alerts only once per sign-in */
  }
  void fetch("/api/login-notify", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, keepalive: true }).catch(() => undefined);
}

"use client";

import type { Session } from "@supabase/supabase-js";

// _v2: every open session reports once more, which is how the owner's browser gets marked. No second alert is sent
const KEY = "storymap_login_alerted_v2";
/** Set once the owner has signed in on this browser, and kept after sign-out, so their guest visits can be skipped */
export const OWN_BROWSER_KEY = "storymap_own_browser";
const sending = new Set<string>();

/**
 * Reports a sign-in to the server. It is remembered only when the server says it is dealt with (Telegram accepted it, or
 * no alert is wanted), so a failed send is tried again on the next page load.
 */
export function reportSignIn(session: Session): void {
  const stamp = `${session.user.id}|${session.user.last_sign_in_at}`;
  if (sending.has(stamp)) return;
  try {
    if (localStorage.getItem(KEY) === stamp) return;
  } catch {
    /* storage blocked: the server still alerts only once per sign-in */
  }
  sending.add(stamp);
  void fetch("/api/login-notify", {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}` },
    keepalive: true,
  })
    .then((r) => (r.ok ? (r.json() as Promise<{ done?: boolean; own?: boolean }>) : null))
    .then((res) => {
      if (res?.own) localStorage.setItem(OWN_BROWSER_KEY, "1");
      if (res?.done) localStorage.setItem(KEY, stamp);
    })
    .catch(() => undefined) // the alert must never get in the user's way
    .finally(() => sending.delete(stamp));
}

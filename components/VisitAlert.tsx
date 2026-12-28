"use client";

import { useEffect } from "react";
import { OWN_BROWSER_KEY } from "@/lib/loginAlert";
import { getSupabase } from "@/lib/supabase/client";

const SEEN = "storymap_visit";

/** One report per browser tab, for signed-out visitors only (signed-in users have the sign-in alert) */
async function reportVisit(): Promise<void> {
  const path = window.location.pathname; // read now, before the app rewrites the address
  if (path.startsWith("/auth/")) return; // half way through signing in
  try {
    if (sessionStorage.getItem(SEEN)) return;
    sessionStorage.setItem(SEEN, "1");
  } catch {
    /* storage blocked: report anyway */
  }
  const { data } = await getSupabase().auth.getSession();
  if (data.session) return;
  let own = false;
  try {
    own = localStorage.getItem(OWN_BROWSER_KEY) === "1";
  } catch {
    /* storage blocked */
  }
  await fetch("/api/visit-alert", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, own }), keepalive: true });
}

export default function VisitAlert() {
  useEffect(() => {
    void reportVisit().catch(() => undefined);
  }, []);
  return null;
}

"use client";

import { useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import TrustLine from "./TrustLine";

/** Shown under the search bar when a guest types or presses Enter: one Google button, dismissible */
export default function SearchSignInPrompt({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async () => {
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } });
    // On success the browser leaves for Google; only errors come back here
    if (error) {
      setError(error.message);
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-label="Sign in to search" className="absolute left-0 top-full z-30 mt-1 w-full min-w-[18rem] rounded-2xl border border-white/10 bg-neutral-950 p-4 text-neutral-100 shadow-2xl">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-sm">Sign in with Google to search, upload your photos and build your Photo Map - free.</p>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-2xl leading-none text-neutral-500 hover:bg-white/10 hover:text-white">×</button>
      </div>
      <button data-track="signin_click" type="button" disabled={busy} onClick={() => void signIn()} className="mt-3 flex min-h-11 w-full items-center justify-center gap-3 rounded-xl bg-white px-4 text-sm font-semibold text-neutral-900 hover:bg-neutral-200 disabled:opacity-50">
        <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden>
          <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3A12 12 0 1112 24a12 12 0 018-3l5.7-5.7A20 20 0 1044 24c0-1.3-.1-2.6-.4-3.9z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8A12 12 0 0124 12c3 0 5.8 1.1 8 3l5.7-5.7A20 20 0 006.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.3A12 12 0 0112.7 28l-6.5 5A20 20 0 0024 44z" />
          <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3a12 12 0 01-4.1 5.5l6.3 5.3C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
        </svg>
        Sign in with Google
      </button>
      <TrustLine className="mt-2" />
      {error && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
    </div>
  );
}

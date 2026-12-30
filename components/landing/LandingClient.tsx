"use client";

import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { getSupabase } from "@/lib/supabase/client";
import TrustLine from "@/components/auth/TrustLine";

const GoogleLogo = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden>
    <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3A12 12 0 1112 24a12 12 0 018-3l5.7-5.7A20 20 0 1044 24c0-1.3-.1-2.6-.4-3.9z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8A12 12 0 0124 12c3 0 5.8 1.1 8 3l5.7-5.7A20 20 0 006.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.3A12 12 0 0112.7 28l-6.5 5A20 20 0 0024 44z" />
    <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3a12 12 0 01-4.1 5.5l6.3 5.3C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
  </svg>
);

/** Google OAuth straight from the landing page; comes back to the map */
async function signInWithGoogle(): Promise<string | null> {
  const { error } = await getSupabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/` } });
  return error ? error.message : null;
}

function useGoogle() {
  const { user, loading } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    if (user) {
      window.location.href = "/map";
      return;
    }
    setBusy(true);
    setError(null);
    const err = await signInWithGoogle();
    // On success the browser leaves for Google; only errors come back here
    if (err) {
      setError(err);
      setBusy(false);
    }
  };
  return { user, loading, busy, error, go };
}

/** Hero / final CTA: "Get Started Free (Google Sign-In)", or "Open your map" when already signed in */
export function GoogleCta({ className = "" }: { className?: string }) {
  const { user, busy, error, go } = useGoogle();
  return (
    <div className={className}>
      <button data-track="signin_click"
        type="button"
        onClick={() => void go()}
        disabled={busy}
        className="inline-flex min-h-12 items-center gap-3 rounded-2xl bg-amber-300 px-6 text-base font-semibold text-neutral-950 shadow-lg shadow-amber-300/20 transition hover:bg-amber-200 disabled:opacity-60"
      >
        {user ? (
          <>Open your map →</>
        ) : (
          <>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white"><GoogleLogo /></span>
            {busy ? "Opening Google…" : "Get Started Free (Google Sign-In)"}
          </>
        )}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
    </div>
  );
}

interface Tier {
  id: "free" | "vip" | "bundle";
  name: string;
  tagline: string;
  price: string;
  popular?: boolean;
  features: string[];
}

const TIERS: Tier[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Included for every signed-in user",
    price: "",
    features: [
      "100 photos, no approval and no invite code",
      "Browse the whole map, search and StoryBook",
      "Trip Planner with sunrise / sunset times",
      "2 km Nearby Photo Walk",
      "Google Maps export",
    ],
  },
  {
    id: "vip",
    name: "VIP · StoryMap",
    tagline: "Free for life during launch",
    price: "$19/year after launch",
    popular: true,
    features: ["Unlimited uploads on StoryMap", "Everything in Free", "Reviewed by hand: request it from your account menu"],
  },
  {
    id: "bundle",
    name: "VIP Bundle · StoryMap + StoryZoo",
    tagline: "Free for life during launch",
    price: "$24/year after launch",
    features: ["Unlimited uploads on both sites", "Everything in VIP", "Request VIP on each site"],
  },
];

const Check = () => (
  <svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
    <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Free, VIP (this site) and the VIP Bundle. Nothing is charged during launch */
export function Pricing() {
  const { user, busy, error, go } = useGoogle();

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-3">
        {TIERS.map((t) => (
          <article
            key={t.id}
            className={`relative flex flex-col rounded-3xl border p-6 ${t.popular ? "border-amber-300/70 bg-gradient-to-b from-amber-300/[0.09] to-white/[0.02] shadow-2xl shadow-amber-300/10 lg:-mt-3 lg:mb-3" : "border-white/10 bg-white/[0.03]"}`}
          >
            <h3 className="text-lg font-semibold text-white">{t.name}</h3>
            <p className="text-sm text-neutral-400">{t.tagline}</p>
            <div className="mt-5">
              <span className="text-4xl font-bold tracking-tight text-white">$0</span>
            </div>
            <p className="mt-1 h-5 text-xs text-neutral-500">{t.price}</p>
            <ul className="mt-5 flex-1 space-y-2.5 text-sm text-neutral-200">
              {t.features.map((f) => (
                <li key={f} className="flex gap-2.5"><Check />{f}</li>
              ))}
            </ul>
            <button data-track="signin_click"
              type="button"
              disabled={busy}
              onClick={() => void go()}
              className={`mt-6 min-h-11 rounded-xl px-4 text-sm font-semibold transition disabled:opacity-60 ${t.popular ? "bg-amber-300 text-neutral-950 hover:bg-amber-200" : "bg-white/10 text-white hover:bg-white/20"}`}
            >
              {user ? "Open your map" : "Start free with Google"}
            </button>
          </article>
        ))}
      </div>
      {error && <p role="alert" className="mt-3 text-center text-sm text-red-300">{error}</p>}
      {!user && <TrustLine className="mt-5" />}
      <p className="mt-6 text-center text-xs text-neutral-500">Prices in USD. Nothing is charged during launch. To get VIP, sign in and choose Request VIP in the account menu.</p>
    </>
  );
}

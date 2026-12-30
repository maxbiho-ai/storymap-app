"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import AiBadge from "@/components/AiBadge";
import AuthModal from "@/components/auth/AuthModal";
import SiteFooter from "@/components/site/SiteFooter";
import { useAuth } from "@/hooks/useAuth";
import { useCreatorAccess } from "@/hooks/useCreatorAccess";
import { forgetGpsPrivacy } from "@/hooks/useGpsPrivacy";
import { VIP_LAUNCH_TEXT, isVip, type CreatorAccess } from "@/lib/beta";
import VipModal from "@/components/beta/VipModal";
import { GPS_OPTIONS, type GpsPrivacy } from "@/lib/gpsPrivacy";
import { getSupabase } from "@/lib/supabase/client";

const input =
  "w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-neutral-500 focus:border-amber-300/70";
const primary = "min-h-11 rounded-xl bg-amber-300 px-4 text-sm font-semibold text-neutral-900 hover:bg-amber-200 disabled:opacity-40";

function Card({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 rounded-3xl border border-white/10 bg-white/[0.03] p-5">
      <h2 className="mb-3 text-lg font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}

export default function AccountSettings() {
  const { user, loading, recovery, endRecovery } = useAuth();
  const { access, loading: accessLoading } = useCreatorAccess(user?.id ?? null);
  const [authOpen, setAuthOpen] = useState(false);

  return (
    <main className="min-h-dvh bg-neutral-950 text-neutral-200">
      <div className="mx-auto max-w-2xl px-5 py-8">
        <div className="flex items-center justify-between gap-3">
          <Link href="/map" className="text-xs font-black tracking-[0.25em] text-white">
            STORY<span className="text-amber-300">MAP</span>
          </Link>
          <Link href="/map" className="rounded-xl bg-white/10 px-3.5 py-2 text-sm font-semibold text-white hover:bg-white/20">← Back to the map</Link>
        </div>
        <h1 className="mt-6 text-3xl font-semibold text-white">Account &amp; settings</h1>

        {loading ? (
          <p className="mt-6 text-sm text-neutral-500">Loading…</p>
        ) : !user ? (
          <div className="mt-6">
            <p className="text-sm text-neutral-400">Sign in to see your account.</p>
            <button type="button" onClick={() => setAuthOpen(true)} className={`${primary} mt-3`}>Sign in</button>
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            <Profile user={user} />
            <Plan access={access} loading={accessLoading} user={user} />
            <Privacy userId={user.id} />
            <Password user={user} />
            <DeleteAccount isAdmin={access.isAdmin} />
          </div>
        )}
      </div>
      <SiteFooter />
      <AuthModal open={authOpen || recovery} recovery={recovery} onClose={() => { setAuthOpen(false); endRecovery(); }} />
    </main>
  );
}

interface Thumb {
  id: string;
  thumb_url: string | null;
  photo_url: string;
  location_name: string | null;
}

function Profile({ user }: { user: User }) {
  const [photos, setPhotos] = useState<Thumb[] | null>(null);
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    void getSupabase()
      .from("photos")
      .select("id, thumb_url, photo_url, location_name", { count: "exact" })
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(8)
      .then(({ data, count }) => {
        if (!alive) return;
        setPhotos((data ?? []) as Thumb[]);
        setCount(count ?? 0);
      });
    return () => {
      alive = false;
    };
  }, [user.id]);
  const name = user.user_metadata?.full_name as string | undefined;
  return (
    <Card id="profile" title="Profile & my photos">
      <p className="text-sm font-semibold text-white" dir="auto">{name || user.email}</p>
      {name && <p className="text-sm text-neutral-400">{user.email}</p>}
      <p className="mt-1 text-xs text-neutral-500">Member since {new Date(user.created_at).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</p>
      {photos === null ? (
        <p className="mt-3 text-sm text-neutral-500">Loading your photos…</p>
      ) : !count ? (
        <p className="mt-3 text-sm text-neutral-400">You haven&apos;t uploaded photos yet.</p>
      ) : (
        <>
          <ul className="mt-3 grid grid-cols-4 gap-2">
            {photos.map((p) => (
              <li key={p.id}>
                <a href={`/map?pin=${p.id}`} title={p.location_name ?? "Open on the map"}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.thumb_url ?? p.photo_url} alt={p.location_name ?? "Your photo"} loading="lazy" className="aspect-square w-full rounded-xl bg-neutral-900 object-cover" />
                </a>
              </li>
            ))}
          </ul>
          <a href="/map?mine=1" className="mt-3 inline-block text-sm font-semibold text-amber-300 hover:underline">
            See all {count.toLocaleString()} of my photos on the map →
          </a>
        </>
      )}
    </Card>
  );
}

function Plan({ access, loading, user }: { access: CreatorAccess; loading: boolean; user: User }) {
  const [vipOpen, setVipOpen] = useState(false);
  if (loading) return <Card id="plan" title="Plan & AI credits"><p className="text-sm text-neutral-500">Loading…</p></Card>;
  const unlimited = isVip(access);
  const plan = access.isAdmin ? "Admin" : unlimited ? "VIP" : "Free";
  const uploads = unlimited
    ? `Unlimited (${access.used.toLocaleString()} uploaded)`
    : access.canUpload
      ? `${access.used} of ${access.quota} used · ${Math.max(0, (access.quota ?? 0) - access.used)} left`
      : "Turned off for this account";
  return (
    <Card id="plan" title="Plan & AI credits">
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between gap-4"><dt className="text-neutral-400">Current plan</dt><dd className="font-semibold text-white">{plan} · free during launch</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-neutral-400">Photo uploads</dt><dd className="text-right">{uploads}</dd></div>
        <div className="flex justify-between gap-4"><dt className="text-neutral-400">AI credits</dt><dd><AiBadge note="no limit yet" /></dd></div>
      </dl>
      {!unlimited && (
        <div className="mt-4">
          <button data-track="vip_click" type="button" onClick={() => setVipOpen(true)} className="rounded-lg bg-amber-300 px-4 py-2 text-sm font-semibold text-neutral-900 hover:bg-amber-200">Request VIP</button>
          <p className="mt-1.5 text-xs text-neutral-400">{VIP_LAUNCH_TEXT}</p>
        </div>
      )}
      {vipOpen && (
        <VipModal
          userId={user.id}
          email={user.email ?? ""}
          fullName={(user.user_metadata?.full_name as string | undefined) ?? ""}
          blocked={!access.canUpload}
          onClose={() => setVipOpen(false)}
          onUnlocked={() => window.location.reload()}
        />
      )}
      <p className="mt-3 text-xs text-neutral-500">
        AI search, the trip assistant and itinerary import are not metered during the beta (itinerary import is limited to 8 runs in 10 minutes). We will announce credit costs before anything is charged.
      </p>
    </Card>
  );
}

function Privacy({ userId }: { userId: string }) {
  const [value, setValue] = useState<GpsPrivacy | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "saving">("loading");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void getSupabase()
      .from("profiles")
      .select("gps_privacy")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        setValue((data?.gps_privacy as GpsPrivacy | undefined) ?? "exact");
        setState(error ? "unavailable" : "ready");
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  const save = async (next: GpsPrivacy) => {
    const before = value;
    setValue(next);
    setState("saving");
    setMsg(null);
    const { error } = await getSupabase().from("profiles").update({ gps_privacy: next }).eq("id", userId);
    setState("ready");
    if (error) {
      setValue(before);
      setMsg({ ok: false, text: "Could not save your setting. Try again." });
    } else {
      forgetGpsPrivacy();
      setMsg({ ok: true, text: "Saved. Applied to your existing and future photos." });
    }
  };

  return (
    <Card id="privacy" title="GPS privacy">
      <p className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
        ⚠️ By default, public photos show the exact spot they were taken to everyone, including visitors who aren&apos;t signed in. The place name you give a photo stays visible in every mode.
      </p>
      {state === "unavailable" && <p className="mt-3 text-sm text-neutral-400">This control is being switched on. Until then, mark sensitive photos private or move their pin.</p>}
      <fieldset disabled={state !== "ready"} className="mt-3 space-y-2 disabled:opacity-60">
        <legend className="sr-only">Default GPS visibility of my photos</legend>
        {GPS_OPTIONS.map((o) => (
          <label key={o.value} className={`flex cursor-pointer gap-3 rounded-2xl border p-3 ${value === o.value ? "border-amber-300/70 bg-amber-300/[0.07]" : "border-white/10"}`}>
            <input type="radio" name="gps" checked={value === o.value} onChange={() => void save(o.value)} className="mt-1 accent-amber-300" />
            <span>
              <span className="block text-sm font-semibold text-white">{o.label}</span>
              <span className="block text-xs text-neutral-400">{o.text}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {msg && <p role="status" className={`mt-2 text-xs ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</p>}
    </Card>
  );
}

function Password({ user }: { user: User }) {
  const providers = (user.app_metadata?.providers as string[] | undefined) ?? [];
  const hasPassword = providers.includes("email");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (next !== again) return setMsg({ ok: false, text: "The new passwords don't match" });
    setBusy(true);
    const auth = getSupabase().auth;
    const check = await auth.signInWithPassword({ email: user.email!, password: current });
    const error = check.error ? { message: "Your current password is wrong" } : (await auth.updateUser({ password: next })).error;
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setCurrent("");
    setNext("");
    setAgain("");
    setMsg({ ok: true, text: "Password changed" });
  };

  return (
    <Card id="security" title="Security">
      {!hasPassword ? (
        <p className="text-sm text-neutral-400">You sign in with Google, so there is no StoryMap password to change. Manage your password and two-step verification in your Google Account.</p>
      ) : (
        <form onSubmit={submit} className="space-y-2">
          <input type="password" required value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" autoComplete="current-password" aria-label="Current password" className={input} />
          <input type="password" required minLength={6} value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password (at least 6 characters)" autoComplete="new-password" aria-label="New password" className={input} />
          <input type="password" required minLength={6} value={again} onChange={(e) => setAgain(e.target.value)} placeholder="New password again" autoComplete="new-password" aria-label="Repeat new password" className={input} />
          {msg && <p role="status" className={`text-xs ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</p>}
          <button type="submit" disabled={busy} className={primary}>{busy ? "Saving…" : "Change password"}</button>
        </form>
      )}
    </Card>
  );
}

function DeleteAccount({ isAdmin }: { isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const db = getSupabase();
      const token = (await db.auth.getSession()).data.session?.access_token;
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ confirm: text }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error ?? "Could not delete the account");
      await db.auth.signOut({ scope: "local" });
      window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the account");
      setBusy(false);
    }
  };

  return (
    <Card id="delete" title="Delete account">
      {isAdmin ? (
        <p className="text-sm text-neutral-400">This is an admin account that holds the site&apos;s library, so it can&apos;t be deleted from here.</p>
      ) : (
        <>
          <p className="text-sm text-neutral-400">This permanently removes, with no way back:</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-neutral-400">
            <li>your sign-in and profile</li>
            <li>every photo you uploaded, its files and location data</li>
            <li>your comments, likes, lists and saved trips</li>
          </ul>
          {!open ? (
            <button type="button" onClick={() => setOpen(true)} className="mt-3 min-h-11 rounded-xl border border-red-400/40 px-4 text-sm font-semibold text-red-300 hover:bg-red-500/10">
              Delete my account…
            </button>
          ) : (
            <form onSubmit={remove} className="mt-3 space-y-2">
              <label className="block text-sm">
                Type <strong className="text-white">DELETE</strong> to confirm
                <input value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" className={`${input} mt-1`} />
              </label>
              {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
              <div className="flex gap-2">
                <button type="submit" disabled={busy || text !== "DELETE"} className="min-h-11 rounded-xl bg-red-500 px-4 text-sm font-semibold text-white hover:bg-red-400 disabled:opacity-40">
                  {busy ? "Deleting…" : "Delete forever"}
                </button>
                <button type="button" onClick={() => { setOpen(false); setText(""); }} className="min-h-11 rounded-xl px-4 text-sm text-neutral-300 hover:bg-white/10">Cancel</button>
              </div>
            </form>
          )}
        </>
      )}
    </Card>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { TB_BASE, TB_ICON, TB_IDLE } from "@/components/ui/topbar";

interface Props {
  user: User | null;
  loading: boolean;
  onLogin: () => void;
  onSignOut: () => void;
  /** Admins only: opens the admin panel */
  onAdmin?: () => void;
  /** Free accounts only: opens the VIP request */
  onRequestVip?: () => void;
  /** Phone top bar: a labelled "Sign in" pill, or a round avatar */
  mobile?: boolean;
}

/** The profile picture (Google sign-in), or the first letter of the name */
export function Avatar({ user, className = "" }: { user: User; className?: string }) {
  const meta = user.user_metadata ?? {};
  const src = (meta.avatar_url ?? meta.picture) as string | undefined;
  const [broken, setBroken] = useState(false);
  const base = `flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`;
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`${base} object-cover`} />;
  }
  return <span className={`${base} bg-amber-300 font-bold uppercase text-neutral-900`}>{((meta.full_name as string | undefined) || user.email || "?").charAt(0)}</span>;
}

/** בסרגל העליון: "התחברות" למשתמש אורח, או עיגול עם האות הראשונה + תפריט התנתקות */
export default function AuthButton({ user, loading, onLogin, onSignOut, onAdmin, onRequestVip, mobile }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenuOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  if (loading) return <div className={`shrink-0 animate-pulse bg-neutral-950/70 ${mobile ? "h-[46px] w-[46px] rounded-full" : "h-9 w-9 rounded-xl"}`} />;

  if (!user && mobile) {
    return (
      <button data-track="signin_click" type="button" onClick={onLogin} className="flex h-[46px] shrink-0 items-center whitespace-nowrap rounded-2xl bg-white px-3 text-xs font-bold text-neutral-900 shadow-lg active:bg-neutral-200">
        Sign in
      </button>
    );
  }

  if (!user) {
    return (
      <button data-track="signin_click"
        type="button"
        onClick={onLogin}
        className={`${TB_BASE} ${TB_IDLE} px-3`}
      >
        <svg viewBox="0 0 20 20" className="h-4 w-4 fill-current" aria-hidden>
          <path d="M10 10a4 4 0 100-8 4 4 0 000 8zm-7 8a7 7 0 0114 0H3z" />
        </svg>
        <span className="hidden sm:inline">Log in</span>
      </button>
    );
  }

  const name = (user.user_metadata?.full_name as string | undefined) || user.email || "";
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        aria-label="Account"
        aria-expanded={menuOpen}
        className={
          mobile
            ? "flex h-[46px] w-[46px] items-center justify-center rounded-full bg-neutral-950/85 shadow-lg ring-2 ring-amber-300/80 backdrop-blur"
            : `${TB_BASE} ${TB_ICON} bg-neutral-950/70 text-[13px] font-semibold uppercase text-amber-300/90 ring-1 ring-white/[0.08] hover:bg-neutral-900/85 hover:text-amber-200 hover:ring-white/15`
        }
      >
        {mobile ? <Avatar user={user} className="h-9 w-9 text-sm" /> : name.charAt(0) || "?"}
      </button>
      {menuOpen && (
        <div className="absolute end-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 text-sm text-neutral-100 shadow-2xl">
          <div className="border-b border-white/10 px-4 py-3">
            {user.user_metadata?.full_name && <p className="font-medium">{user.user_metadata.full_name as string}</p>}
            <p className="truncate text-xs text-neutral-400">{user.email}</p>
          </div>
          {onAdmin && (
            <button
              type="button"
              onClick={() => { setMenuOpen(false); onAdmin(); }}
              className="w-full px-4 py-2.5 text-start text-amber-300 hover:bg-white/5"
            >
              Admin panel
            </button>
          )}
          {onRequestVip && (
            <button data-track="vip_click"
              type="button"
              onClick={() => { setMenuOpen(false); onRequestVip(); }}
              className="w-full px-4 py-2.5 text-start font-semibold text-amber-300 hover:bg-white/5"
            >
              Request VIP
            </button>
          )}
          {[
            { href: "/account", label: "Account & settings" },
            { href: "/map?mine=1", label: "My photos" },
            { href: "/account#plan", label: "Plan & AI credits" },
          ].map((l) => (
            <a key={l.href} href={l.href} className="block w-full px-4 py-2.5 text-start text-neutral-200 hover:bg-white/5">
              {l.label}
            </a>
          ))}
          <button
            type="button"
            onClick={() => { setMenuOpen(false); onSignOut(); }}
            className="w-full px-4 py-2.5 text-start text-red-300 hover:bg-white/5"
          >
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

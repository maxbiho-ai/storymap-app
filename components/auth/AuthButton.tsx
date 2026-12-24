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
}

/** בסרגל העליון: "התחברות" למשתמש אורח, או עיגול עם האות הראשונה + תפריט התנתקות */
export default function AuthButton({ user, loading, onLogin, onSignOut, onAdmin }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenuOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  if (loading) return <div className="h-9 w-9 shrink-0 animate-pulse rounded-xl bg-neutral-950/70" />;

  if (!user) {
    return (
      <button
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
        className={`${TB_BASE} ${TB_ICON} bg-neutral-950/70 text-[13px] font-semibold uppercase text-amber-300/90 ring-1 ring-white/[0.08] hover:bg-neutral-900/85 hover:text-amber-200 hover:ring-white/15`}
      >
        {name.charAt(0) || "?"}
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

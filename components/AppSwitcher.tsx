"use client";

import { useEffect, useRef, useState } from "react";

/** The MaxBi sites behind the 9-dot button */
const APPS: { name: string; href: string | null; icon: string; current?: boolean }[] = [
  { name: "STORYZOO", href: "https://zoo.mscape.net", icon: "storyzoo" },
  { name: "STORYMAP", href: "https://map.mscape.net", icon: "storymap", current: true },
  { name: "MB GALLERY", href: "https://gallery.mscape.net", icon: "gallery" },
  // No address yet (still "under construction" on mscape.net): shown, not clickable
  { name: "MAXWAY", href: null, icon: "maxway" },
  { name: "MAXBI TO SEE", href: "https://mscape.net", icon: "maxbi-to-see" },
];

/** Google-style app switcher: a 9-dot button with a glass popover. Sits under the STORYMAP logo, opening to the right */
export default function AppSwitcher({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // Capture phase: the map canvas must not swallow the outside click, and Esc closes only this menu
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div ref={root} className={`pointer-events-auto relative w-fit ${className}`}>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="MaxBi apps"
        aria-expanded={open}
        title="MaxBi apps"
        className={`flex h-[46px] w-11 items-center justify-center rounded-2xl shadow-md shadow-black/25 md:h-10 md:w-10 md:rounded-xl border bg-black/60 text-zinc-300 outline-none backdrop-blur-md transition-colors hover:border-white/25 hover:text-white focus-visible:border-white/40 ${open ? "border-white/25 text-white" : "border-white/10"}`}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
          {[2.5, 8, 13.5].flatMap((y) => [2.5, 8, 13.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
        </svg>
      </button>

      {open && (
        <nav
          aria-label="MaxBi apps"
          className="absolute left-0 top-full z-50 mt-2 flex w-[19rem] max-w-[calc(100vw-1rem)] flex-wrap justify-center rounded-2xl border border-white/12 bg-zinc-950/90 p-2.5 shadow-2xl backdrop-blur-xl"
        >
          {APPS.map((a) =>
            a.href === null ? (
              <span key={a.name} title="Coming soon" className="flex w-1/3 cursor-default flex-col items-center gap-1.5 rounded-xl py-2.5 opacity-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/ecosystem-icons/${a.icon}.png`} alt="" width={36} height={36} className="h-9 w-9 rounded-full" />
                <span className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.02em] text-zinc-400">{a.name}</span>
                <span className="-mt-1 text-[9px] uppercase text-zinc-500">Soon</span>
              </span>
            ) : (
            <a
              key={a.name}
              href={a.href}
              {...(a.current ? {} : { target: "_blank", rel: "noopener noreferrer" })}
              onClick={() => setOpen(false)}
              aria-current={a.current ? "page" : undefined}
              className="group flex w-1/3 flex-col items-center gap-1.5 rounded-xl py-2.5 outline-none transition-colors hover:bg-white/5 focus-visible:bg-white/10"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/ecosystem-icons/${a.icon}.png`} alt="" width={36} height={36} className={`h-9 w-9 rounded-full ${a.current ? "ring-2 ring-amber-300/80 shadow-[0_0_14px_rgba(252,211,77,0.55)]" : ""}`} />
              <span className={`whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.02em] ${a.current ? "text-white" : "text-zinc-400 group-hover:text-zinc-100"}`}>{a.name}</span>
            </a>
            ),
          )}
        </nav>
      )}
    </div>
  );
}

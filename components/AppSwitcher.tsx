"use client";

import { useEffect, useRef, useState } from "react";

/** The MaxBi sites behind the 9-dot button */
const APPS: { name: string; href: string; icon: string; current?: boolean }[] = [
  { name: "STORYZOO", href: "https://zoo.mscape.net", icon: "🦒" },
  { name: "STORYMAP", href: "https://map.mscape.net", icon: "🗺️", current: true },
  { name: "GALLERY", href: "https://gallery.mscape.net", icon: "🖼️" },
  { name: "MAXBITOSEE", href: "https://mscape.net", icon: "✦" },
  { name: "CONTENT LAB", href: "https://lab.mscape.net", icon: "⚡" },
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
        className={`flex h-[46px] w-11 items-center justify-center rounded-2xl shadow-md shadow-black/25 ring-1 ring-white/[0.08] backdrop-blur-md transition-colors md:h-10 md:w-10 md:rounded-xl ${
          open ? "bg-neutral-800/90 text-amber-300" : "bg-neutral-950/75 text-neutral-200 hover:bg-neutral-900/85 hover:text-white"
        }`}
      >
        <svg viewBox="0 0 18 18" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden>
          {[3, 9, 15].flatMap((y) => [3, 9, 15].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" />))}
        </svg>
      </button>

      {open && (
        <nav
          aria-label="MaxBi apps"
          className="absolute left-0 top-full z-50 mt-2 grid w-[17rem] max-w-[calc(100vw-1rem)] grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-neutral-950/80 p-2 shadow-2xl backdrop-blur-md"
        >
          {APPS.map((a) => (
            <a
              key={a.name}
              href={a.href}
              {...(a.current ? { "aria-current": "page" as const } : { target: "_blank", rel: "noopener noreferrer" })}
              onClick={() => setOpen(false)}
              className={`flex min-h-[4.5rem] flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center transition-colors ${
                a.current ? "bg-amber-300/15 text-amber-200 ring-1 ring-amber-300/50" : "text-neutral-200 hover:bg-white/10 hover:text-white"
              }`}
            >
              <span aria-hidden className="text-xl leading-none">{a.icon}</span>
              <span className="text-[9px] font-bold tracking-wide">{a.name}</span>
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

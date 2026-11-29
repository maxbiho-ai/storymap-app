"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useBookStore } from "@/store/bookStore";
import { useMapStore } from "@/store/mapStore";
import { getAllPins, type Pin } from "@/lib/pins";
import { loadCountryIndex, resolveCountry } from "@/lib/countryGeo";
import { bookSuggestions, previewCount, type BookSpec } from "@/lib/book";

const KIND_ICON = { place: "📍", country: "🌍", theme: "✨", combo: "🧭" } as const;

/** "Open a StoryBook": free-text search, suggestions built from the photos, or the current map results */
export default function BookPicker({ filteredSpec, filteredCount }: { filteredSpec: BookSpec | null; filteredCount: number }) {
  const openBook = useBookStore((s) => s.openBook);
  const close = useBookStore((s) => s.setPicker);
  const viewerId = useMapStore((s) => s.currentUserId);
  const [all, setAll] = useState<Pin[] | null>(null);
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Same RLS-guarded pin layer as the map: suggestions only ever count photos the viewer can see
  useEffect(() => {
    let alive = true;
    Promise.all([getAllPins(), loadCountryIndex()])
      .then(([pins]) => alive && setAll(pins.map((p) => ({ ...p, country: resolveCountry(p) ?? p.country }))))
      .catch(() => alive && setAll([]));
    return () => {
      alive = false;
    };
  }, [viewerId]);

  const suggestions = useMemo(() => bookSuggestions(all ?? []), [all]);
  const preview = useMemo(() => previewCount(all ?? [], q), [all, q]);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    openBook({ q: q.trim().slice(0, 120) });
  };

  const chip =
    "flex items-center gap-1.5 rounded-full bg-white/[0.05] px-3 py-1.5 text-[13px] text-neutral-200 ring-1 ring-white/10 transition-colors hover:bg-amber-300/10 hover:text-white hover:ring-amber-300/50";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-picker-title"
      className="fixed inset-0 z-[55] flex items-start justify-center bg-black/60 p-3 pt-[12dvh] backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && close(false)}
    >
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-neutral-950 p-5 text-white shadow-2xl">
        <div className="mb-3 flex items-start justify-between">
          <div>
            <h2 id="book-picker-title" className="text-lg font-bold">
              📖 Open a Story<span className="text-amber-300">Book</span>
            </h2>
            <p className="text-xs text-neutral-400">A two-page photobook of the photos you pick, one story per spread.</p>
          </div>
          <button type="button" onClick={() => close(false)} aria-label="Close" className="text-2xl leading-none text-neutral-500 hover:text-white">
            ×
          </button>
        </div>

        <form onSubmit={submit} className="flex gap-2">
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder='Place or theme: "Busan", "Bridges", "Lakes"'
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-2.5 text-sm outline-none placeholder:text-neutral-500 focus:border-amber-300/60 focus:ring-2 focus:ring-amber-300/20"
          />
          <button type="submit" disabled={all !== null && preview === 0} className="rounded-xl bg-amber-300 px-4 text-sm font-semibold text-neutral-900 transition-colors hover:bg-amber-200 disabled:opacity-40">
            Open{q.trim() && all ? ` (${preview})` : ""}
          </button>
        </form>

        {filteredSpec && filteredCount > 0 && (
          <button
            type="button"
            onClick={() => openBook(filteredSpec)}
            className="mt-3 w-full rounded-xl bg-amber-300/10 px-3 py-2 text-left text-sm text-amber-100 ring-1 ring-amber-300/40 hover:bg-amber-300/15"
          >
            Current map results · {filteredCount.toLocaleString()} photo{filteredCount === 1 ? "" : "s"}
          </button>
        )}

        <p className="mb-2 mt-4 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Suggestions</p>
        {all === null ? (
          <p className="text-sm text-neutral-500">Gathering stories…</p>
        ) : suggestions.length === 0 ? (
          <p className="text-sm text-neutral-500">No photos yet: suggestions appear once photos are uploaded.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button type="button" key={`${s.kind}:${s.label}`} className={chip} onClick={() => openBook(s.spec)}>
                <span aria-hidden>{KIND_ICON[s.kind]}</span>
                <span dir="auto">{s.label}</span>
                <span className="text-xs tabular-nums text-neutral-500">{s.count}</span>
              </button>
            ))}
            <button type="button" className={chip} onClick={() => openBook({ q: "" })}>
              <span aria-hidden>📚</span> Every story <span className="text-xs tabular-nums text-neutral-500">{all.length}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

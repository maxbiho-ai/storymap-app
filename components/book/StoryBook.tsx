"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBookStore } from "@/store/bookStore";
import { useMapStore } from "@/store/mapStore";
import { bookTitle, loadBookPins } from "@/lib/book";
import { useFullPhotos } from "@/hooks/useFullPhotos";
import type { Pin } from "@/lib/pins";
import { imageOf, isHidden, PhotoPane, StoryInfo } from "./BookPages";
import BookMap from "./BookMap";
import { useGpsPrivacy } from "@/hooks/useGpsPrivacy";

const TURN_MS = 650;

type Turn = { from: number; to: number; dir: 1 | -1; flipped: boolean };

function useMedia(query: string): boolean {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    setMatch(m.matches);
    const on = () => setMatch(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return match;
}

/**
 * 📖 StoryBook, full screen: an info column on the left (story, details, a live map pinned to the
 * exact capture point) and the photograph filling everything else. Pages turn with ← / →, the photo
 * edges or the buttons; the URL keeps the book and the page.
 */
export default function StoryBook() {
  const spec = useBookStore((s) => s.spec)!;
  const page = useBookStore((s) => s.page);
  const setPage = useBookStore((s) => s.setPage);
  const closeBook = useBookStore((s) => s.closeBook);
  const openPicker = useBookStore((s) => s.setPicker);
  const viewerId = useMapStore((s) => s.currentUserId);
  const deleted = useMapStore((s) => s.deleted);
  // "My Photos" (רק תמונות שלי): synced with the map's toggle
  const myOnlyFlag = useMapStore((s) => s.myPhotosOnly);
  const setMyOnly = useMapStore((s) => s.setMyPhotosOnly);
  const myOnly = myOnlyFlag && Boolean(viewerId);

  const [loaded, setLoaded] = useState<Pin[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setLoaded(null);
    setError(null);
    loadBookPins(spec)
      .then((rows) => alive && setLoaded(rows))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Could not load the book"));
    return () => {
      alive = false;
    };
    // Reload on login / logout: RLS decides which photos the viewer may see
  }, [spec, viewerId]);

  const pages = useMemo(() => (loaded ?? []).filter((p) => !deleted[p.id] && (!myOnly || p.user_id === viewerId)), [loaded, deleted, myOnly, viewerId]);
  const title = useMemo(() => bookTitle(spec), [spec]);
  const total = pages.length;
  const current = Math.min(page, Math.max(0, total - 1));

  // Full rows (EXIF, description, privacy flag) for the page and its neighbours
  const windowIds = useMemo(() => pages.slice(Math.max(0, current - 1), current + 3).map((p) => p.id), [pages, current]);
  const fullRows = useFullPhotos(windowIds);
  const fullOf = useCallback((id: string) => fullRows.find((p) => p.id === id), [fullRows]);

  const wide = useMedia("(min-width: 768px)");
  const reduceMotion = useMedia("(prefers-reduced-motion: reduce)");
  const [turn, setTurn] = useState<Turn | null>(null);
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  const go = useCallback(
    (to: number) => {
      if (turn || to < 0 || to >= total || to === current) return;
      if (!wide || reduceMotion) return setPage(to);
      setTurn({ from: current, to, dir: to > current ? 1 : -1, flipped: false });
    },
    [turn, total, current, wide, reduceMotion, setPage],
  );

  // Start the leaf rotation once it has been painted flat (a timer, not rAF: rAF never fires in a
  // background tab, which would leave the book stuck mid-turn)
  useEffect(() => {
    if (!turn || turn.flipped) return;
    const id = setTimeout(() => setTurn((t) => (t ? { ...t, flipped: true } : t)), 30);
    return () => clearTimeout(id);
  }, [turn]);

  // Finish even if transitionend never fires (tab hidden, interrupted)
  useEffect(() => {
    if (!turn?.flipped) return;
    const t = setTimeout(() => {
      setPage(turn.to);
      setTurn(null);
    }, TURN_MS + 60);
    return () => clearTimeout(t);
  }, [turn, setPage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useBookStore.getState().pickerOpen) return;
      const el = e.target instanceof Element ? e.target : null;
      // Keys typed in a field or aimed at the live map (arrow keys pan it) never turn pages
      if (el && (el.closest("input, textarea, [contenteditable]") || el.closest("[data-book-map]"))) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") go(current + 1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp") go(current - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(total - 1);
      else if (e.key === "Escape") closeBook();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, current, total, closeBook]);

  useEffect(() => dialogRef.current?.focus(), []);

  // Preload the photos either side, so a turn never reveals an empty page
  useEffect(() => {
    for (const i of [current - 1, current + 1, current + 2]) {
      const p = pages[i];
      if (p) new Image().src = imageOf(p);
    }
  }, [pages, current]);

  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      window.prompt("Copy this link", window.location.href);
    }
  }

  const toggleMine = () => {
    if (!viewerId) return useMapStore.getState().requestLogin();
    setMyOnly(!myOnlyFlag);
    setPage(0);
  };

  // One-finger horizontal swipe on phones (vertical drags still scroll the column)
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swipeHandlers = {
    onTouchStart: (e: React.TouchEvent) => {
      swipe.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const s0 = swipe.current;
      swipe.current = null;
      const t = e.changedTouches[0];
      if (!s0 || !t) return;
      const dx = t.clientX - s0.x;
      const dy = t.clientY - s0.y;
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? current + 1 : current - 1);
    },
    onTouchCancel: () => {
      swipe.current = null;
    },
  };

  const btn = "h-8 rounded-lg px-3 text-xs font-semibold backdrop-blur transition-colors disabled:opacity-30";
  const btnQuiet = `${btn} bg-neutral-950/60 text-neutral-200 ring-1 ring-white/10 hover:bg-neutral-900/80 hover:text-white`;
  const btnGold = `${btn} bg-amber-300 text-neutral-900 hover:bg-amber-200`;

  // The page the info column and the map follow (switches as the turn starts)
  const shown = turn ? turn.to : current;
  const shownPin = pages[shown];
  const hideCoords = useGpsPrivacy(shownPin?.user_id) === "hidden" && shownPin?.user_id !== viewerId;
  const shownFull = shownPin ? fullOf(shownPin.id) : undefined;
  const mapVisible = shownPin && !isHidden(shownFull, viewerId);

  const info = shownPin ? (
    <div key={shownPin.id} className="animate-[bookfade_400ms_ease-out]">
      <StoryInfo pin={shownPin} full={shownFull} n={shown + 1} total={total} viewerId={viewerId} />
    </div>
  ) : null;
  const map = mapVisible ? <BookMap latitude={shownPin.latitude} longitude={shownPin.longitude} label={shownPin.location_name ?? "capture point"} hideCoords={hideCoords} /> : null;

  const counter = (
    <span className="min-w-14 text-center text-xs font-semibold tabular-nums text-neutral-200" aria-live="polite">
      {shown + 1} / {total}
    </span>
  );
  const topBar = (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={toggleMine}
        aria-pressed={myOnly}
        aria-label="רק תמונות שלי"
        title="רק תמונות שלי"
        className={`${btn} ${myOnly ? "bg-amber-300 text-neutral-900 hover:bg-amber-200" : "bg-neutral-950/60 text-neutral-200 ring-1 ring-white/10 hover:bg-neutral-900/80 hover:text-white"}`}
      >
        <span aria-hidden>👤</span>
        <span className="max-md:hidden"> My Photos</span>
      </button>
      <button type="button" className={btnQuiet} onClick={() => openPicker(true)}>
        Another book
      </button>
      <button type="button" className={btnGold} onClick={share} disabled={!total}>
        {copied ? "Link copied ✓" : "Share link"}
      </button>
      <button type="button" onClick={closeBook} aria-label="Close book" className={`${btnQuiet} w-8 px-0 text-base leading-none`}>
        ×
      </button>
    </div>
  );

  // Base photo under the leaf: forward = the old photo swings away revealing the new one;
  // backward = the new photo swings back in over the old one
  const basePhoto = turn ? (turn.dir === 1 ? turn.to : turn.from) : current;
  const leafPhoto = turn ? (turn.dir === 1 ? turn.from : turn.to) : null;
  const leafOpen = turn ? (turn.dir === 1 ? turn.flipped : !turn.flipped) : false;
  const photoOf = (i: number) => <PhotoPane pin={pages[i]} full={fullOf(pages[i].id)} viewerId={viewerId} />;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`StoryBook: ${title}`}
      className="fixed inset-0 z-50 flex h-dvh w-screen bg-neutral-950 text-white outline-none"
    >
      <style>{"@keyframes bookfade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}"}</style>

      {!loaded || total === 0 ? (
        <div className="relative grid flex-1 place-items-center p-6 text-center">
          <div className="absolute right-3 top-3">{topBar}</div>
          {!loaded ? (
            <p className="text-sm text-neutral-400">{error ?? "Binding the pages…"}</p>
          ) : (
            <div>
              <p className="text-neutral-300">No photos match “{title}” yet.</p>
              <button type="button" className={`${btnGold} mt-3`} onClick={() => openPicker(true)}>
                Choose another book
              </button>
            </div>
          )}
        </div>
      ) : wide ? (
        <>
          {/* Info column */}
          <aside className="flex h-full w-[clamp(320px,26vw,380px)] shrink-0 flex-col border-r border-white/[0.06] bg-[#13110d]">
            <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-3">
              <span aria-hidden>📖</span>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold" dir="auto">{title}</h2>
                <p className="text-[11px] text-neutral-500">StoryBook · {total} page{total === 1 ? "" : "s"}</p>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 [scrollbar-width:thin]">{info}</div>
            <div className="h-[clamp(200px,34vh,320px)] shrink-0 p-3 pt-0">{map}</div>
          </aside>

          {/* Photo showcase */}
          <section className="relative min-w-0 flex-1 [perspective:2400px]">
            <div className="absolute inset-0">{photoOf(basePhoto)}</div>
            {turn && leafPhoto !== null && (
              <div
                className="absolute inset-0 [backface-visibility:hidden]"
                style={{
                  transformOrigin: "left center",
                  transform: `rotateY(${leafOpen ? -100 : 0}deg)`,
                  transition: `transform ${TURN_MS}ms cubic-bezier(0.45, 0.05, 0.25, 1)`,
                }}
              >
                {photoOf(leafPhoto)}
                {/* the leaf darkens as it lifts off the page */}
                <div
                  className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.15),rgba(0,0,0,0.7))]"
                  style={{ opacity: leafOpen ? 1 : 0, transition: `opacity ${TURN_MS}ms ease-in` }}
                />
              </div>
            )}
            {/* the spine's shadow along the info column */}
            <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-black/50 to-transparent" />

            {/* edges: click to turn */}
            <button type="button" aria-label="Previous page" disabled={current === 0 || turn !== null} onClick={() => go(current - 1)} className="group absolute inset-y-16 left-0 w-[14%] cursor-w-resize disabled:cursor-default">
              <span className="absolute left-4 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-neutral-950/60 text-lg text-white opacity-0 ring-1 ring-white/10 backdrop-blur transition group-hover:opacity-100 group-disabled:hidden">‹</span>
            </button>
            <button type="button" aria-label="Next page" disabled={current >= total - 1 || turn !== null} onClick={() => go(current + 1)} className="group absolute inset-y-16 right-0 w-[14%] cursor-e-resize disabled:cursor-default">
              <span className="absolute right-4 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-neutral-950/60 text-lg text-white opacity-0 ring-1 ring-white/10 backdrop-blur transition group-hover:opacity-100 group-disabled:hidden">›</span>
            </button>

            {/* subtle controls */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-end bg-gradient-to-b from-black/45 to-transparent p-3 pb-8">
              <div className="pointer-events-auto">{topBar}</div>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black/45 to-transparent p-3 pt-8">
              <div className="pointer-events-auto flex items-center gap-2 rounded-xl bg-neutral-950/55 p-1 ring-1 ring-white/10 backdrop-blur">
                <button type="button" className={`${btn} text-neutral-200 hover:bg-white/10`} onClick={() => go(current - 1)} disabled={current === 0 || turn !== null}>
                  ← Prev
                </button>
                {counter}
                <button type="button" className={`${btn} text-amber-200 hover:bg-amber-300/15`} onClick={() => go(current + 1)} disabled={current >= total - 1 || turn !== null}>
                  Next →
                </button>
              </div>
            </div>
          </section>
        </>
      ) : (
        // Phones: one scrolling column: photo, story, live map; no 3-D turn
        <div className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-center gap-2 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <h2 className="min-w-0 flex-1 truncate text-sm font-bold" dir="auto">📖 {title}</h2>
            {topBar}
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div {...swipeHandlers} style={{ touchAction: "pan-y" }}>
              <div className="h-[60dvh]">{photoOf(current)}</div>
              <div className="px-4 py-4">{info}</div>
            </div>
            <div className="h-64 px-3 pb-3">{map}</div>
          </div>
          <footer className="flex items-center justify-center gap-3 border-t border-white/[0.06] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
            <button type="button" className={btnQuiet} onClick={() => go(current - 1)} disabled={current === 0}>
              ← Prev
            </button>
            {counter}
            <button type="button" className={btnGold} onClick={() => go(current + 1)} disabled={current >= total - 1}>
              Next →
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}

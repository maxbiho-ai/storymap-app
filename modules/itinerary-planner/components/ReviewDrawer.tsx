"use client";

import { useEffect, useState } from "react";
import { useMap } from "react-map-gl";
import { useFloatingPanel } from "@/components/panels/useFloatingPanel";
import { MAP_ID } from "@/components/map/constants";
import { boundsOf } from "@/lib/pins";
import { DAY_COLORS, formatDay } from "@/lib/trip";
import { saveTrip } from "@/lib/tripApi";
import { useTripStore } from "@/store/tripStore";
import { useImportStore } from "../store";
import { BEST_TIME_META } from "../types";
import DayChips from "./DayChips";
import MyPhotosToggle from "./MyPhotosToggle";

/** Step 2: fix the imported stops before they are saved. Pins on the map are draggable while this is open */
export default function ReviewDrawer({ userId, onRequireLogin }: { userId: string | null; onRequireLogin: () => void }) {
  const { [MAP_ID]: map } = useMap();
  const draft = useImportStore((s) => s.draft);
  const dropped = useImportStore((s) => s.dropped);
  const dayFilter = useImportStore((s) => s.dayFilter);
  const selectStop = useImportStore((s) => s.selectStop);
  const renameDraft = useImportStore((s) => s.renameDraft);
  const setDraftStart = useImportStore((s) => s.setDraftStart);
  const patchStop = useImportStore((s) => s.patchStop);
  const removeStop = useImportStore((s) => s.removeStop);
  const moveStop = useImportStore((s) => s.moveStop);
  const endReview = useImportStore((s) => s.endReview);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panel = useFloatingPanel("review");

  // A new import: show the whole route
  const open = draft !== null;
  useEffect(() => {
    const stops = useImportStore.getState().draft?.days.flatMap((d) => d.stops) ?? [];
    const box = boundsOf(stops);
    if (!open || !map || !box) return;
    setError(null);
    const wide = window.innerWidth >= 768;
    // 400px of sidebar on the left, when the window has room for it beside the drawer
    const padding = wide ? { top: 120, bottom: 110, left: window.innerWidth >= 1100 ? 400 : 80, right: 460 } : { top: 80, bottom: window.innerHeight * 0.55, left: 40, right: 40 };
    if (box[0][0] === box[1][0] && box[0][1] === box[1][1]) map.flyTo({ center: box[0], zoom: 13, essential: true });
    else map.fitBounds(box, { padding, maxZoom: 13, duration: 1200 });
  }, [open, map]);

  if (!draft) return null;
  const total = draft.days.reduce((n, d) => n + d.stops.length, 0);

  const save = async () => {
    if (!userId) return onRequireLogin();
    const planner = useTripStore.getState();
    const unsaved = !planner.trip.id && planner.trip.days.some((d) => d.stops.length);
    if (unsaved && !window.confirm("Replace the unsaved trip in the planner with this import?")) return;
    setSaving(true);
    setError(null);
    try {
      const id = await saveTrip(draft, userId);
      planner.setTrip({ ...draft, id });
      endReview();
      planner.setOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the trip");
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside {...panel.panelProps} aria-label="Review imported itinerary" className="pointer-events-auto absolute inset-x-2 bottom-2 z-40 flex max-h-[50dvh] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0F172A]/95 text-slate-100 shadow-2xl backdrop-blur md:inset-x-auto md:bottom-4 md:right-4 md:top-24 md:max-h-none md:w-[400px]">
      {panel.grips}
      <div {...panel.headerProps} className="space-y-2 border-b border-white/10 px-4 py-3 md:cursor-move">
        <h2 className="text-sm font-semibold">✨ Review your photo map</h2>
        <input value={draft.name} onChange={(e) => renameDraft(e.target.value)} maxLength={120} dir="auto" aria-label="Trip title" className="w-full rounded-lg border border-white/10 bg-[#1E293B] px-2.5 py-1.5 text-sm outline-none focus:border-[#FACC15]" />
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <label className="flex items-center gap-1.5">
            Starts
            <input type="date" value={draft.startDate} onChange={(e) => e.target.value && setDraftStart(e.target.value)} className="rounded-md border border-white/10 bg-[#1E293B] px-1.5 py-1 text-xs text-white [color-scheme:dark]" />
          </label>
          <span>{draft.days.length} days · {total} stops</span>
        </div>
        <p className="text-[11px] text-slate-500">Drag a pin on the map to fix its location.</p>
        <DayChips days={draft.days.length} />
        <MyPhotosToggle />
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3">
        {dropped.length > 0 && (
          <p className="rounded-lg bg-amber-950/60 px-3 py-2 text-[11px] text-amber-200" dir="auto">
            Not found on the map, so left out: {dropped.join(", ")}
          </p>
        )}
        {draft.days.map((day, di) => {
          if (dayFilter !== null && dayFilter !== di) return null;
          const color = DAY_COLORS[di % DAY_COLORS.length];
          return (
            <section key={day.date} className="rounded-xl bg-[#1E293B] p-2.5">
              <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
                <span className="shrink-0">Day {di + 1}</span>
                <span className="shrink-0 font-normal text-slate-400">{formatDay(day.date)}</span>
                {day.title && <span className="truncate font-normal text-slate-300" dir="auto">{day.title}</span>}
              </h3>
              <ol className="space-y-1.5">
                {day.stops.map((s, si) => {
                  const spot = s.spot;
                  return (
                    <li key={s.id} className="rounded-lg bg-[#0F172A] p-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            selectStop(s.id);
                            map?.flyTo({ center: [s.longitude, s.latitude], zoom: Math.max(map.getZoom(), 14), duration: 900, essential: true });
                          }}
                          aria-label={`Show ${s.name} on the map`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-slate-950"
                          style={{ background: color }}
                        >
                          {si + 1}
                        </button>
                        <input value={s.name} onChange={(e) => patchStop(di, s.id, { name: e.target.value })} maxLength={120} dir="auto" aria-label="Stop name" className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-semibold outline-none hover:border-white/10 focus:border-[#FACC15]" />
                        {spot && (
                          <button
                            type="button"
                            aria-pressed={spot.isPhotoSpot}
                            aria-label={`Photo spot: ${s.name}`}
                            onClick={() => patchStop(di, s.id, { spot: { ...spot, isPhotoSpot: !spot.isPhotoSpot } })}
                            title={spot.isPhotoSpot ? "Photo spot: click to make it a regular stop" : "Mark as photo spot"}
                            className={`h-7 w-7 shrink-0 rounded-md text-sm ${spot.isPhotoSpot ? "bg-[#FACC15]" : "bg-white/5 opacity-50 hover:opacity-100"}`}
                          >
                            📷
                          </button>
                        )}
                        <button type="button" onClick={() => moveStop(di, si, si - 1)} disabled={si === 0} aria-label="Move up" className="h-7 w-6 shrink-0 rounded text-slate-400 hover:bg-white/10 disabled:opacity-25">↑</button>
                        <button type="button" onClick={() => moveStop(di, si, si + 1)} disabled={si === day.stops.length - 1} aria-label="Move down" className="h-7 w-6 shrink-0 rounded text-slate-400 hover:bg-white/10 disabled:opacity-25">↓</button>
                        <button type="button" onClick={() => removeStop(di, s.id)} aria-label={`Delete ${s.name}`} className="h-7 w-6 shrink-0 rounded text-slate-400 hover:bg-white/10 hover:text-red-300">×</button>
                      </div>
                      {spot && (
                        <p className="ms-7 mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-slate-400">
                          {spot.isPhotoSpot && <span>{BEST_TIME_META[spot.bestTime].icon} {BEST_TIME_META[spot.bestTime].label}</span>}
                          {spot.isAiBonus && <span className="text-[#FACC15]">AI bonus spot</span>}
                          {spot.geocodeConfidence !== "high" && <span className="text-amber-400">⚠ Check the pin location</span>}
                        </p>
                      )}
                      {s.description && <p className="ms-7 mt-0.5 line-clamp-2 text-[10px] text-slate-500" dir="auto">{s.description}</p>}
                    </li>
                  );
                })}
                {!day.stops.length && <li className="px-1 text-[11px] text-slate-500">No stops on this day.</li>}
              </ol>
            </section>
          );
        })}
      </div>

      <div className="space-y-2 border-t border-white/10 px-4 py-3">
        {error && <p role="alert" className="rounded-lg bg-red-950/70 px-3 py-1.5 text-xs text-red-200">{error}</p>}
        <div className="flex justify-between gap-2">
          <button type="button" onClick={() => window.confirm("Discard this import?") && endReview()} className="rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold hover:bg-white/20">Discard</button>
          <button type="button" onClick={save} disabled={saving || !total} className="rounded-xl bg-[#FACC15] px-4 py-2 text-xs font-bold text-slate-900 hover:bg-[#EAB308] disabled:opacity-50">
            {saving ? "Saving…" : "Save trip"}
          </button>
        </div>
      </div>
    </aside>
  );
}

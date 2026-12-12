"use client";

import { useEffect } from "react";
import { useTripStore } from "@/store/tripStore";
import { useImportStore, useItineraryOnMap } from "../store";
import DayChips from "./DayChips";
import ItineraryErrorBoundary from "./ErrorBoundary";
import ImportItineraryModal from "./ImportItineraryModal";
import ReviewDrawer from "./ReviewDrawer";

/** Everything of the module that lives outside the map canvas: modal, review drawer, day filter */
export default function ItineraryModuleRoot({ userId, onRequireLogin }: { userId: string | null; onRequireLogin: () => void }) {
  const view = useItineraryOnMap();
  const keepOnMap = useImportStore((s) => s.keepOnMap);
  const plannerOpen = useTripStore((s) => s.open);

  // The planner owns the pins again once it is reopened
  useEffect(() => {
    if (plannerOpen) useImportStore.getState().setKeepOnMap(false);
  }, [plannerOpen]);

  return (
    <ItineraryErrorBoundary>
      <ImportItineraryModal signedIn={Boolean(userId)} onRequireLogin={onRequireLogin} />
      <ReviewDrawer userId={userId} onRequireLogin={onRequireLogin} />
      {/* Planner closed to browse photos taken at a stop: the day filter floats over the map */}
      {view && keepOnMap && (
        <div className="pointer-events-auto absolute bottom-[7.5rem] left-1/2 z-20 flex w-max max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-1 rounded-full border border-white/10 bg-[#0F172A]/95 p-1 shadow-xl backdrop-blur md:bottom-[4.5rem]">
          <DayChips days={view.trip.days.length} />
          <button type="button" onClick={() => useTripStore.getState().setOpen(true)} className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20">🧭 Planner</button>
          <button type="button" onClick={() => useImportStore.getState().setKeepOnMap(false)} aria-label="Hide trip pins" className="shrink-0 px-2 text-lg leading-none text-slate-400 hover:text-white">×</button>
        </div>
      )}
    </ItineraryErrorBoundary>
  );
}

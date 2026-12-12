"use client";

import { useTripStore } from "@/store/tripStore";
import { useImportStore } from "../store";
import DayChips from "./DayChips";

/** Inside the trip planner: the two import entry points, and the map's day filter for an imported trip */
export default function PlannerImportActions() {
  const openModal = useImportStore((s) => s.openModal);
  const importedDays = useTripStore((s) => (s.trip.imported ? s.trip.days.length : 0));
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => openModal("paste")} className="min-h-11 flex-1 rounded-xl bg-[#FACC15] px-3 text-sm font-bold text-slate-900 hover:bg-[#EAB308]">✨ Import AI Itinerary</button>
      <button type="button" onClick={() => openModal("prompt")} className="min-h-11 rounded-xl bg-white/10 px-3 text-xs font-semibold text-neutral-100 hover:bg-white/20">Copy Prompt for GPT/Claude/Gemini</button>
      {importedDays > 0 && (
        <div className="flex w-full items-center gap-2 text-[11px] text-neutral-400">
          <span className="shrink-0">Show on map</span>
          <DayChips days={importedDays} />
        </div>
      )}
    </div>
  );
}

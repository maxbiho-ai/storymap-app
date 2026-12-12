"use client";

import { DAY_COLORS } from "@/lib/trip";
import { useImportStore } from "../store";

/** "All Days · Day 1 · Day 2 …": filters the pins, lines and review list */
export default function DayChips({ days }: { days: number }) {
  const dayFilter = useImportStore((s) => s.dayFilter);
  const setDayFilter = useImportStore((s) => s.setDayFilter);
  const chip = (on: boolean) => `flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${on ? "bg-[#FACC15] text-slate-900" : "text-slate-200 hover:bg-white/10"}`;
  return (
    <div role="group" aria-label="Filter by day" className="flex max-w-full gap-1 overflow-x-auto">
      <button type="button" aria-pressed={dayFilter === null} onClick={() => setDayFilter(null)} className={chip(dayFilter === null)}>All Days</button>
      {Array.from({ length: days }, (_, i) => (
        <button key={i} type="button" aria-pressed={dayFilter === i} onClick={() => setDayFilter(i)} className={chip(dayFilter === i)}>
          <span aria-hidden className="h-2 w-2 rounded-full ring-1 ring-black/30" style={{ background: DAY_COLORS[i % DAY_COLORS.length] }} />
          Day {i + 1}
        </button>
      ))}
    </div>
  );
}

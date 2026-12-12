"use client";

import { create } from "zustand";
import { addDays, withDates, type Stop, type Trip } from "@/lib/trip";
import { useTripStore } from "@/store/tripStore";

export type ImportTab = "paste" | "prompt";

interface ImportState {
  /** The open tab of the import modal (null = closed) */
  modal: ImportTab | null;
  openModal: (tab?: ImportTab) => void;
  closeModal: () => void;

  /** The imported trip under review: not saved yet */
  draft: Trip | null;
  /** Places that could not be located at all */
  dropped: string[];
  startReview: (draft: Trip, dropped: string[]) => void;
  endReview: () => void;
  renameDraft: (name: string) => void;
  /** Moves the draft to a new first day; day k stays day k */
  setDraftStart: (date: string) => void;
  patchStop: (day: number, stopId: string, patch: Partial<Stop>) => void;
  removeStop: (day: number, stopId: string) => void;
  moveStop: (day: number, from: number, to: number) => void;

  /** Day shown on the map (null = all days) */
  dayFilter: number | null;
  setDayFilter: (day: number | null) => void;
  /** Stop whose popup is open */
  selectedStopId: string | null;
  selectStop: (id: string | null) => void;
  /** Keep the saved trip's pins on the map while the planner is closed (browsing photos taken at a stop) */
  keepOnMap: boolean;
  setKeepOnMap: (on: boolean) => void;
  /** Bumped after an upload so "Visited" counts are read again */
  photoVersion: number;
  photosChanged: () => void;
}

const mapDay = (t: Trip, day: number, fn: (s: Stop[]) => Stop[]): Trip => ({
  ...t,
  days: t.days.map((d, i) => (i === day ? { ...d, stops: fn(d.stops) } : d)),
});

export const useImportStore = create<ImportState>((set) => ({
  modal: null,
  openModal: (tab = "paste") => set({ modal: tab }),
  closeModal: () => set({ modal: null }),

  draft: null,
  dropped: [],
  startReview: (draft, dropped) => set({ draft, dropped, modal: null, dayFilter: null, selectedStopId: null, keepOnMap: false }),
  endReview: () => set({ draft: null, dropped: [], dayFilter: null, selectedStopId: null }),
  renameDraft: (name) => set((s) => (s.draft ? { draft: { ...s.draft, name } } : {})),
  setDraftStart: (date) => set((s) => (s.draft ? { draft: withDates(s.draft, date, addDays(date, s.draft.days.length - 1)) } : {})),
  patchStop: (day, stopId, patch) => set((s) => (s.draft ? { draft: mapDay(s.draft, day, (st) => st.map((x) => (x.id === stopId ? { ...x, ...patch } : x))) } : {})),
  removeStop: (day, stopId) => set((s) => (s.draft ? { draft: mapDay(s.draft, day, (st) => st.filter((x) => x.id !== stopId)) } : {})),
  moveStop: (day, from, to) =>
    set((s) => {
      if (!s.draft) return {};
      return {
        draft: mapDay(s.draft, day, (st) => {
          if (to < 0 || to >= st.length) return st;
          const next = [...st];
          const [moved] = next.splice(from, 1);
          next.splice(to, 0, moved);
          return next;
        }),
      };
    }),

  dayFilter: null,
  setDayFilter: (dayFilter) => set({ dayFilter, selectedStopId: null }),
  selectedStopId: null,
  selectStop: (selectedStopId) => set({ selectedStopId }),
  keepOnMap: false,
  setKeepOnMap: (keepOnMap) => set({ keepOnMap }),
  photoVersion: 0,
  photosChanged: () => set((s) => ({ photoVersion: s.photoVersion + 1 })),
}));

/** The imported trip the map should draw: the draft under review, else the planner's imported trip */
export function useItineraryOnMap(): { trip: Trip; reviewing: boolean } | null {
  const draft = useImportStore((s) => s.draft);
  const keepOnMap = useImportStore((s) => s.keepOnMap);
  const open = useTripStore((s) => s.open);
  const trip = useTripStore((s) => s.trip);
  if (draft) return { trip: draft, reviewing: true };
  return trip.imported && (open || keepOnMap) ? { trip, reviewing: false } : null;
}

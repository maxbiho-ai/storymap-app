"use client";

import { create } from "zustand";

export interface PanelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface PanelState {
  /** Where the user dragged / resized a panel to; absent = its default CSS place */
  custom: Record<string, PanelRect>;
  /** Where each open desktop panel is on screen right now (map controls and popups keep clear of them) */
  live: Record<string, PanelRect>;
  setCustom: (id: string, rect: PanelRect | null) => void;
  setLive: (id: string, rect: PanelRect | null) => void;
}

const put = (all: Record<string, PanelRect>, id: string, rect: PanelRect | null) => {
  const next = { ...all };
  if (rect) next[id] = rect;
  else delete next[id];
  return next;
};

export const usePanelStore = create<PanelState>((set) => ({
  custom: {},
  live: {},
  setCustom: (id, rect) => set((s) => ({ custom: put(s.custom, id, rect) })),
  setLive: (id, rect) => set((s) => ({ live: put(s.live, id, rect) })),
}));

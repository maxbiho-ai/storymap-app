"use client";

import { useEffect } from "react";
import { usePanelStore } from "@/store/panelStore";

/** The corner the zoom / locate / map style controls take up */
const CONTROLS_W = 120;
const CONTROLS_H = 360;

/** Moves the bottom-right map controls to the left of a side panel that would cover them (--map-ctrl-right, see globals.css) */
export function useMapControlsInset() {
  const live = usePanelStore((s) => s.live);
  useEffect(() => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    let shift = 0;
    // Rightmost panel first: a shift past one panel may run into the next
    for (const p of Object.values(live).sort((a, b) => b.left - a.left)) {
      const edge = W - shift;
      const covers = p.left < edge && p.left + p.width > edge - CONTROLS_W && p.top + p.height > H - CONTROLS_H;
      // A panel that reaches across the whole window leaves nowhere to go
      if (covers && p.left >= CONTROLS_W) shift = W - p.left;
    }
    document.documentElement.style.setProperty("--map-ctrl-right", `${Math.round(shift)}px`);
  }, [live]);
}

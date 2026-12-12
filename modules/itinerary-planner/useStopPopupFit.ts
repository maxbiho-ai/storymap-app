"use client";

import { useEffect, useMemo } from "react";
import { useMap } from "react-map-gl";
import { MAP_ID } from "@/components/map/constants";
import type { Stop } from "@/lib/trip";
import { usePanelStore } from "@/store/panelStore";

/** Room wanted between the top bar and an open stop card */
const HEADER_CLEARANCE = 80;
const EDGE = 12;

/** How far to move [from, to] to bring it inside [min, max]; the start wins when it does not fit */
const nudge = (from: number, to: number, min: number, max: number) => (from < min ? min - from : to > max ? Math.max(max - to, min - from) : 0);

/**
 * Keeps the stop card fully on screen: it opens below a pin in the upper part of the map,
 * and the map pans if the card still reaches under the top bar, past an edge or behind a side panel.
 */
export function useStopPopupFit(stop: Stop | null): "top" | "bottom" {
  const { [MAP_ID]: map } = useMap();
  const id = stop?.id;

  // Decided once per opened card, so panning does not flip it
  const anchor = useMemo(
    () => {
      const m = map?.getMap();
      if (!m || !stop) return "bottom" as const;
      return m.project([stop.longitude, stop.latitude]).y < m.getContainer().clientHeight * 0.45 ? ("top" as const) : ("bottom" as const);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, map],
  );

  useEffect(() => {
    const m = map?.getMap();
    if (!m || !id) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fit = () => {
      // Wait for the fly-to of "show on map" to land
      if (m.isMoving()) {
        m.once("moveend", fit);
        return;
      }
      const card = document.querySelector(".itinerary-popup")?.getBoundingClientRect();
      if (!card) return;
      const box = m.getContainer().getBoundingClientRect();
      const header = document.querySelector("header")?.getBoundingClientRect().bottom ?? box.top;
      const top = card.height + header + HEADER_CLEARANCE + EDGE < box.bottom ? header + HEADER_CLEARANCE : header + EDGE;
      // Side panels that reach the card's height narrow the room left or right of it
      let left = box.left + EDGE;
      let right = box.right - EDGE;
      for (const p of Object.values(usePanelStore.getState().live)) {
        if (p.left + p.width / 2 > box.left + box.width / 2) right = Math.min(right, p.left - EDGE);
        else left = Math.max(left, p.left + p.width + EDGE);
      }
      const dx = nudge(card.left, card.right, left, right);
      const dy = nudge(card.top, card.bottom, top, box.bottom - EDGE);
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) m.panBy([-dx, -dy], { duration: 450, essential: true });
    };
    timer = setTimeout(fit, 120);
    return () => {
      clearTimeout(timer);
      m.off("moveend", fit);
    };
  }, [id, map]);

  return anchor;
}

"use client";

import { useCallback, useEffect, useState, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useIsDesktop } from "@/hooks/useIsDesktop";
import { usePanelStore, type PanelRect } from "@/store/panelStore";

const MIN_W = 320;
const MIN_H = 260;
const EDGE = 8;
/** Pixels the pointer travels before a press on the header counts as a drag */
const SLOP = 4;

type Grip = "move" | "w" | "e" | "s" | "sw" | "se";

const between = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

function clamp(r: PanelRect): PanelRect {
  const width = between(r.width, MIN_W, window.innerWidth - EDGE * 2);
  const height = between(r.height, MIN_H, window.innerHeight - EDGE * 2);
  return { width, height, left: between(r.left, EDGE, window.innerWidth - EDGE - width), top: between(r.top, EDGE, window.innerHeight - EDGE - height) };
}

/** The new rect for a pointer that moved by (dx, dy) while holding `grip` */
function apply(base: PanelRect, grip: Grip, dx: number, dy: number): PanelRect {
  if (grip === "move") return clamp({ ...base, left: base.left + dx, top: base.top + dy });
  const r = { ...base };
  if (grip.includes("w")) {
    // The right edge stays where it is
    const right = base.left + base.width;
    r.width = between(base.width - dx, MIN_W, right - EDGE);
    r.left = right - r.width;
  }
  if (grip.includes("e")) r.width = between(base.width + dx, MIN_W, window.innerWidth - EDGE - base.left);
  if (grip.includes("s")) r.height = between(base.height + dy, MIN_H, window.innerHeight - EDGE - base.top);
  return clamp(r);
}

const GRIPS: { grip: Exclude<Grip, "move">; className: string }[] = [
  { grip: "w", className: "left-0 top-6 bottom-6 w-1.5 cursor-ew-resize" },
  { grip: "e", className: "right-0 top-6 bottom-6 w-1.5 cursor-ew-resize" },
  { grip: "s", className: "bottom-0 left-6 right-6 h-1.5 cursor-ns-resize" },
  { grip: "sw", className: "bottom-0 left-0 h-5 w-5 cursor-nesw-resize" },
  { grip: "se", className: "bottom-0 right-0 h-5 w-5 cursor-nwse-resize" },
];

/**
 * A side panel the user can drag by its header and resize by its edges (desktop only: phones keep the bottom sheet).
 * Spread `panelProps` on the panel and `headerProps` on its header, and render `grips` inside the panel.
 * Double-click the header to put it back.
 */
export function useFloatingPanel(id: string) {
  const desktop = useIsDesktop();
  const custom = usePanelStore((s) => s.custom[id]);
  const setCustom = usePanelStore((s) => s.setCustom);
  const setLive = usePanelStore((s) => s.setLive);
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [, setWindowTick] = useState(0);

  useEffect(() => {
    const onResize = () => setWindowTick((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const rect = desktop && custom && typeof window !== "undefined" ? clamp(custom) : null;

  // Publish where the panel is
  useEffect(() => {
    if (!node || !desktop) return;
    const report = () => {
      const { left, top, width, height } = node.getBoundingClientRect();
      setLive(id, width && height ? { left, top, width, height } : null);
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    window.addEventListener("resize", report);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", report);
      setLive(id, null);
    };
  }, [node, desktop, id, setLive, rect?.left, rect?.top]);

  const start = useCallback(
    (e: ReactPointerEvent, grip: Grip) => {
      if (!desktop || !node || e.button !== 0) return;
      const target = e.target as Element;
      // Controls in the header keep working; a button marked data-drag-ok can also be dragged by
      if (grip === "move" && target.closest("input, select, textarea, a, label, button:not([data-drag-ok]), [role=group]")) return;
      if (!target.closest("button")) e.preventDefault();
      const { left, top, width, height } = node.getBoundingClientRect();
      const base = { left, top, width, height };
      const from = { x: e.clientX, y: e.clientY };
      let dragging = false;
      const move = (ev: PointerEvent) => {
        const dx = ev.clientX - from.x;
        const dy = ev.clientY - from.y;
        if (!dragging && Math.hypot(dx, dy) < SLOP) return;
        dragging = true;
        document.body.style.userSelect = "none";
        setCustom(id, apply(base, grip, dx, dy));
      };
      const end = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        document.body.style.userSelect = "";
        if (!dragging) return;
        // The release after a drag must not also click what is under the pointer
        const swallow = (ev: Event) => ev.stopPropagation();
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    },
    [desktop, node, id, setCustom],
  );

  const style: CSSProperties | undefined = rect ? { ...rect, right: "auto", bottom: "auto", maxHeight: "none" } : undefined;

  return {
    panelProps: { ref: setNode, style },
    headerProps: {
      onPointerDown: (e: ReactPointerEvent) => start(e, "move"),
      onDoubleClick: (e: MouseEvent) => !(e.target as Element).closest("input, button, select, textarea, a, label") && setCustom(id, null),
      onDragStart: (e: MouseEvent) => e.preventDefault(),
      title: desktop ? "Drag to move · double-click to reset" : undefined,
    },
    grips: desktop
      ? GRIPS.map((g) => <div key={g.grip} aria-hidden onPointerDown={(e) => start(e, g.grip)} className={`absolute z-20 touch-none select-none hover:bg-amber-300/40 ${g.className}`} />)
      : null,
    /** Back to the default place and size */
    reset: () => setCustom(id, null),
  };
}

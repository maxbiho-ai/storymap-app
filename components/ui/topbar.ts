/**
 * Shared look for the desktop top-bar controls: compact (36px), single-line, quiet by default.
 * Secondary controls stay calm (translucent, hairline ring); only "+ Upload" is filled amber.
 */
export const TB_BASE =
  "flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-[13px] font-medium leading-none shadow-md shadow-black/25 backdrop-blur transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60";

/** Secondary control at rest */
export const TB_IDLE = "bg-neutral-950/70 text-neutral-300 ring-1 ring-white/[0.08] hover:bg-neutral-900/85 hover:text-white hover:ring-white/15";

/** Secondary control while its panel / mode is on */
export const TB_ACTIVE = "bg-amber-300/15 text-amber-100 ring-1 ring-amber-300/45 hover:bg-amber-300/20";

/** The one primary action (+ Upload): same dark pill, set apart only by its amber text (no fill, glow, shadow or ring) */
export const TB_PRIMARY = "bg-neutral-950/70 font-semibold text-[#FACC15] !shadow-none !ring-0 hover:bg-neutral-900/85 hover:text-[#F59E0B]";

/** Square icon-only control (bell, avatar) */
export const TB_ICON = "w-9 justify-center px-0";

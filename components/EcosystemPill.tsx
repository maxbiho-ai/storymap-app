/**
 * MAXBI TO SEE: the floating glass pill linking the MaxBi sites. No hooks, so it renders on the server
 * (item pages) and inside the client map alike. The parent positions it.
 */
const LINKS: { label: string; href: string; current?: boolean }[] = [
  { label: "Map", href: "/", current: true },
  { label: "Zoo", href: "https://zoo.mscape.net" },
  { label: "Gallery", href: "https://gallery.mscape.net" },
  { label: "Home", href: "https://mscape.net" },
];

export default function EcosystemPill({ className = "" }: { className?: string }) {
  return (
    <nav
      aria-label="MaxBi To See sites"
      className={`pointer-events-auto flex w-fit max-w-full items-center gap-0.5 rounded-full border border-white/10 bg-neutral-950/65 p-1 pl-3 shadow-lg shadow-black/30 backdrop-blur-md ${className}`}
    >
      <span className="mr-1 flex shrink-0 items-center gap-1.5">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-300 shadow-[0_0_8px_2px_rgba(252,211,77,0.7)]" />
        <span className="whitespace-nowrap text-[9px] font-black tracking-[0.18em] text-amber-200 [text-shadow:0_0_10px_rgba(252,211,77,0.55)] max-[359px]:hidden sm:text-[10px]">
          MAXBI TO SEE
        </span>
      </span>
      {LINKS.map((l) => (
        <a
          key={l.label}
          href={l.href}
          {...(l.current ? { "aria-current": "page" as const } : { target: "_blank", rel: "noopener noreferrer" })}
          className={`flex min-h-10 items-center rounded-full px-2.5 text-xs font-semibold transition-colors md:min-h-7 ${
            l.current ? "bg-white/15 text-white" : "text-neutral-300 hover:bg-white/10 hover:text-white"
          }`}
        >
          {l.label}
        </a>
      ))}
    </nav>
  );
}

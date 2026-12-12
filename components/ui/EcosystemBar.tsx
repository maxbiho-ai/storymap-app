// MaxBi to See ecosystem switcher: the same five medallions in every app of the family.
const SITES = [
  { id: "mscape", label: "MaxBi to See", href: "https://mscape.net" },
  { id: "lab", label: "Content Lab", href: "https://lab.mscape.net" },
  { id: "map", label: "StoryMap", href: "https://map.mscape.net" },
  { id: "zoo", label: "StoryZoo", href: "https://zoo.mscape.net" },
  { id: "gallery", label: "Gallery", href: "https://gallery.mscape.net" },
] as const;

export default function EcosystemBar({ current }: { current: (typeof SITES)[number]["id"] }) {
  return (
    <nav data-testid="ecosystem-bar" aria-label="MaxBi to See ecosystem" dir="ltr" className="h-9 shrink-0 overflow-x-auto border-b border-white/10 bg-[#0b0f17] [scrollbar-width:none]">
      <ul className="mx-auto flex h-full w-max items-center px-0.5 sm:gap-2 sm:px-2">
        {SITES.map((s) => (
          <li key={s.id}>
            <a href={s.id === current ? "/" : s.href} aria-current={s.id === current ? "page" : undefined} className={`flex items-center gap-0.5 whitespace-nowrap rounded-full py-0.5 pl-0.5 pr-[3px] text-[9.5px] font-semibold sm:gap-1.5 sm:pr-3 sm:text-xs ${s.id === current ? "bg-white/15 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}>
              <img src={`/icons/eco/${s.id}.png`} alt="" width={22} height={22} className="h-5 w-5 rounded-full object-cover sm:h-[22px] sm:w-[22px]" />
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

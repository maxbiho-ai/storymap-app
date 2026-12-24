/** AI actions are not metered yet: say so where the button is, so nobody is afraid to press it */
export default function AiBadge({ note, className = "" }: { note?: string; className?: string }) {
  return (
    <span
      title="AI features cost no credits while StoryMap is in beta"
      className={`inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 ${className}`}
    >
      Free during Beta · 0 credits{note ? ` · ${note}` : ""}
    </span>
  );
}

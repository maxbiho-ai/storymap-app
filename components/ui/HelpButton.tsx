/** The round "?" next to the login button: features and pricing. Shown to guests and signed-in users alike */
export default function HelpButton({ className = "" }: { className?: string }) {
  return (
    <a
      href="/landing"
      aria-label="Help: features and pricing"
      title="Features & Pricing"
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-950/70 text-sm font-bold text-neutral-300 ring-1 ring-white/[0.15] backdrop-blur transition-colors hover:bg-neutral-900/85 hover:text-white ${className}`}
    >
      <span aria-hidden>?</span>
    </a>
  );
}

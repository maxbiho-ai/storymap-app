/** Trust note and legal links shown under a Google sign-in button */
export default function TrustLine({ className = "" }: { className?: string }) {
  const link = "underline underline-offset-2 hover:text-neutral-300";
  return (
    <div className={`text-center text-[11px] leading-relaxed text-neutral-500 ${className}`}>
      <p>Secured by Google &amp; Supabase Auth. You control how precisely your photo locations are shown.</p>
      <p className="mt-0.5">
        <a href="/privacy" target="_blank" rel="noopener" className={link}>Privacy</a> <span aria-hidden>·</span>{" "}
        <a href="/terms" target="_blank" rel="noopener" className={link}>Terms</a>
      </p>
    </div>
  );
}

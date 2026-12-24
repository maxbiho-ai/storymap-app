import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/site";

/** Compact footer of the standalone pages (landing, photo, route, legal, 404) */
export default function SiteFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`border-t border-white/10 ${className}`}>
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-3 px-5 py-7 text-sm text-neutral-500 sm:flex-row">
        <Link href="/" className="text-xs font-black tracking-[0.25em] text-white">
          STORY<span className="text-amber-300">MAP</span>
        </Link>
        <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-5 gap-y-2 sm:ml-auto">
          <Link href="/map" className="hover:text-white">Map</Link>
          <Link href="/landing#pricing" className="hover:text-white">Features &amp; Pricing</Link>
          <Link href="/privacy" className="hover:text-white">Privacy</Link>
          <Link href="/terms" className="hover:text-white">Terms</Link>
          <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-white">Contact</a>
        </nav>
        <p className="text-xs">© {new Date().getFullYear()} StoryMap</p>
      </div>
    </footer>
  );
}

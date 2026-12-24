import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "@/components/site/SiteFooter";

export const metadata: Metadata = { title: "Page not found · StoryMap" };

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col bg-neutral-950 text-neutral-200">
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-16 text-center">
        <p className="text-sm font-black tracking-[0.25em] text-white">
          STORY<span className="text-amber-300">MAP</span>
        </p>
        <p className="mt-6 text-6xl font-bold text-amber-300">404</p>
        <h1 className="mt-3 text-2xl font-semibold text-white">This spot isn&apos;t on the map</h1>
        <p className="mt-2 max-w-sm text-sm text-neutral-400">The page may have moved, or the photo was removed or made private.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/map" className="inline-flex min-h-11 items-center rounded-xl bg-amber-300 px-4 text-sm font-semibold text-neutral-900 hover:bg-amber-200">Open the map</Link>
          <Link href="/landing" className="inline-flex min-h-11 items-center rounded-xl border border-white/15 px-4 text-sm font-semibold text-white hover:bg-white/5">About StoryMap</Link>
        </div>
      </div>
      <SiteFooter />
    </main>
  );
}

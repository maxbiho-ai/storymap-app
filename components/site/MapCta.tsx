import Link from "next/link";

/** The quiet conversion block on the SEO pages: visitors from Google can go on to the map or sign up */
export default function MapCta() {
  return (
    <aside className="mt-12 rounded-3xl border border-amber-300/20 bg-amber-300/[0.06] p-6 text-center">
      <p className="text-lg font-semibold text-white">Find your next shot on StoryMap</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-neutral-400">Real photographs pinned to the exact spot they were taken, with the light they were taken in.</p>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <Link href="/map" className="inline-flex min-h-11 items-center rounded-xl bg-amber-300 px-4 text-sm font-semibold text-neutral-900 hover:bg-amber-200">
          Explore the interactive map
        </Link>
        <Link href="/map?auth=signup" className="inline-flex min-h-11 items-center rounded-xl border border-white/15 px-4 text-sm font-semibold text-white hover:bg-white/5">
          Sign up free
        </Link>
      </div>
    </aside>
  );
}

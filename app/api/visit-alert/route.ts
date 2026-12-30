export const dynamic = "force-dynamic";

// Guest visits are reported by https://lab.mscape.net/track.js (stats bot). This endpoint only answers pages still open from an older build.
const done = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });

export async function POST() { return done(); }

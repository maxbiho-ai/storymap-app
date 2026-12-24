/**
 * Rewrites public/sitemap.xml (a static file, so crawlers cost no function run and no Supabase query).
 * Run by hand after adding, hiding or deleting photos or routes, then commit the file:
 *
 *   npx tsx --conditions=react-server --env-file=.env.local scripts/build-sitemap.ts
 *
 * Reads with the anon key: public photos and published routes only.
 */
import { writeFileSync } from "node:fs";
import { ROUTES_PUBLIC } from "@/lib/features";
import { listPublicPhotos, listPublishedRoutes } from "@/lib/server/publicContent";
import { absoluteUrl, photoPath, routePath } from "@/lib/site";

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const entry = (path: string, date?: string, image?: string | null) =>
  [
    "<url>",
    `<loc>${xml(absoluteUrl(path))}</loc>`,
    ...(image ? ["<image:image>", `<image:loc>${xml(image)}</image:loc>`, "</image:image>"] : []),
    ...(date ? [`<lastmod>${new Date(date).toISOString()}</lastmod>`] : []),
    "</url>",
  ].join("\n");

async function main() {
  const [photos, routes] = await Promise.all([listPublicPhotos(), ROUTES_PUBLIC ? listPublishedRoutes() : []]);
  // An empty sitemap would tell search engines the photos are gone
  if (!photos.length) throw new Error("No public photos came back; sitemap.xml was left as it is");
  const routeDate = (r: (typeof routes)[number]) => r.updated_at ?? r.created_at;
  const newest = [...photos.map((p) => p.created_at), ...routes.map(routeDate)].reduce((a, b) => (Date.parse(a) > Date.parse(b) ? a : b));
  const urls = [
    entry("/", newest),
    entry("/privacy"),
    entry("/terms"),
    ...routes.map((r) => entry(routePath(r.slug), routeDate(r), r.cover_url)),
    ...photos.map((p) => entry(photoPath(p.id), p.created_at, p.photo_url)),
  ];
  writeFileSync(
    "public/sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join("\n")}\n</urlset>\n`,
  );
  console.log(`public/sitemap.xml: ${urls.length} URLs`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

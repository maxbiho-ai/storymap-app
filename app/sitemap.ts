import type { MetadataRoute } from "next";
import { listPublicPhotos, listPublishedRoutes } from "@/lib/server/publicContent";
import { absoluteUrl, photoPath, routePath } from "@/lib/site";

// Rebuilt hourly. A failed query throws, so the last good sitemap stays up. (One file holds up to 50,000 URLs.)
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [photos, routes] = await Promise.all([listPublicPhotos(), listPublishedRoutes()]);
  const newest = (dates: string[]) => (dates.length ? new Date(dates.reduce((a, b) => (Date.parse(a) > Date.parse(b) ? a : b))) : undefined);
  const routeDates = routes.map((r) => r.updated_at ?? r.created_at);

  return [
    { url: absoluteUrl("/"), lastModified: newest([...photos.map((p) => p.created_at), ...routeDates]) },
    { url: absoluteUrl("/landing") },
    { url: absoluteUrl("/privacy") },
    ...routes.map((r) => ({
      url: absoluteUrl(routePath(r.slug)),
      lastModified: new Date(r.updated_at ?? r.created_at),
      ...(r.cover_url ? { images: [r.cover_url] } : {}),
    })),
    // Photos carry no updated_at column: the upload time is the date we know
    ...photos.map((p) => ({ url: absoluteUrl(photoPath(p.id)), lastModified: new Date(p.created_at), images: [p.photo_url] })),
  ];
}

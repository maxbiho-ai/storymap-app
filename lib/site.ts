/**
 * The one public address of the site. Canonicals, OpenGraph, robots, sitemap and JSON-LD use this constant
 * (not NEXT_PUBLIC_SITE_URL or the request host), so my-storymap.netlify.app and storymap.mscape.net never get indexed.
 */
export const CANONICAL_ORIGIN = "https://map.mscape.net";
export const SITE_NAME = "StoryMap";
export const CREDIT_TEXT = "MaxBi Photography";
export const CREATOR_NAME = "Max Bihovskiy";
export const CONTACT_EMAIL = "maxbiho@gmail.com";
export const OG_IMAGE = { url: "/icons/icon-512.png", width: 512, height: 512, alt: SITE_NAME };

export const absoluteUrl = (path: string) => `${CANONICAL_ORIGIN}${path}`;
export const photoPath = (id: string) => `/photo/${id}`;
export const routePath = (slug: string) => `/route/${encodeURIComponent(slug)}`;

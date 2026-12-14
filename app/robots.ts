import type { MetadataRoute } from "next";
import { absoluteUrl, CANONICAL_ORIGIN } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: ["/", "/sitemap.xml"], disallow: ["/api/", "/admin"] },
    sitemap: absoluteUrl("/sitemap.xml"),
    host: CANONICAL_ORIGIN,
  };
}

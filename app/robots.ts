import type { MetadataRoute } from "next";
import { absoluteUrl, CANONICAL_ORIGIN } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    // One group for everyone: a bot with its own group would ignore the "*" disallow lines
    rules: { userAgent: ["*", "OAI-SearchBot", "GPTBot", "ChatGPT-User", "Google-Extended"], allow: ["/", "/sitemap.xml"], disallow: ["/api/", "/admin"] },
    sitemap: absoluteUrl("/sitemap.xml"),
    host: CANONICAL_ORIGIN,
  };
}

import type { MetadataRoute } from "next";
import { absoluteUrl, CANONICAL_ORIGIN } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // Search and browsing. Named bots share the "*" group: one of their own would need the disallow lines repeated
      { userAgent: ["*", "OAI-SearchBot", "ChatGPT-User"], allow: ["/", "/sitemap.xml"], disallow: ["/api/", "/admin"] },
      // AI model training
      { userAgent: ["GPTBot", "Google-Extended", "CCBot", "ClaudeBot", "Applebot-Extended", "Bytespider", "meta-externalagent"], disallow: "/" },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: CANONICAL_ORIGIN,
  };
}

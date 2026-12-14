import type { Metadata } from "next";
import MapApp from "@/components/map/MapApp";
import { absoluteUrl, SITE_NAME } from "@/lib/site";

const title = SITE_NAME;
const description = "Every photo, on the spot where it was taken.";

// Deep links (/?pin=, /?route=, /?at=) share this canonical; the indexable item pages are /photo/[id] and /route/[slug]
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: absoluteUrl("/") },
  openGraph: { title, description, url: absoluteUrl("/"), siteName: SITE_NAME, type: "website" },
};

export default function Home() {
  return <MapApp />;
}

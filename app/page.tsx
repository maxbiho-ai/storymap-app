import type { Metadata } from "next";
import MapApp from "@/components/map/MapApp";
import HomeGate from "@/components/landing/HomeGate";
import LandingPage from "@/components/landing/LandingPage";
import { HOME_GATE_SCRIPT } from "@/lib/homeRoute";
import JsonLd from "@/components/seo/JsonLd";
import { absoluteUrl, CREATOR_NAME, CREDIT_TEXT, OG_IMAGE, SITE_NAME } from "@/lib/site";

const title = SITE_NAME;
const description = "Every photo, on the spot where it was taken.";

// Deep links (/?pin=, /?route=, /?at=) share this canonical; the indexable item pages are /photo/[id] and /route/[slug]
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: absoluteUrl("/") },
  openGraph: { title: "StoryMap · Travel Photography & GPS Photo Map", description, url: absoluteUrl("/"), siteName: SITE_NAME, type: "website", images: [OG_IMAGE] },
};

const author = { "@type": "Person", "@id": absoluteUrl("/#author"), name: CREATOR_NAME };
// The places themselves (TouristAttraction) are marked up on /route/[slug]
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": absoluteUrl("/#website"),
  url: absoluteUrl("/"),
  name: SITE_NAME,
  description,
  inLanguage: "en",
  image: absoluteUrl(OG_IMAGE.url),
  author,
  creator: { "@id": author["@id"] },
  creditText: CREDIT_TEXT,
};

export default function Home() {
  return (
    <>
      <JsonLd data={jsonLd} />
      <script dangerouslySetInnerHTML={{ __html: HOME_GATE_SCRIPT }} />
      <HomeGate landing={<LandingPage />} map={<MapApp />} />
    </>
  );
}

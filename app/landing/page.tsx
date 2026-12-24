import type { Metadata } from "next";
import { OG_IMAGE } from "@/lib/site";
import LandingPage from "@/components/landing/LandingPage";

export const metadata: Metadata = {
  title: "Features & Pricing · StoryMap",
  description:
    "Your travel archive, mapped by light. 4K EXIF/GPS mapping, Golden Hour and Blue Hour tagging, AI visual search, Collage Studio and photography trip planning.",
  // "/" shows this same page to signed-out visitors and is the one to index
  alternates: { canonical: "https://map.mscape.net/" },
  openGraph: {
    title: "StoryMap: Your Travel Archive, Mapped by Light & Ready to Explore",
    description: "4K EXIF/GPS mapping, solar-phase tagging, AI visual search, Collage Studio and a photo trip planner for photographers.",
    url: "https://map.mscape.net/landing",
    siteName: "StoryMap",
    type: "website",
    images: [OG_IMAGE],
  },
};

export default function Landing() {
  return <LandingPage />;
}

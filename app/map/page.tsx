import type { Metadata } from "next";
import MapApp from "@/components/map/MapApp";
import { absoluteUrl } from "@/lib/site";

// The map for everyone, signed in or not ("/" shows the landing page to signed-out visitors)
export const metadata: Metadata = {
  title: "Map · StoryMap",
  description: "Every photo, on the spot where it was taken.",
  alternates: { canonical: absoluteUrl("/") },
};

export default function MapPage() {
  return <MapApp />;
}

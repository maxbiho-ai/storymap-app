import type { MetadataRoute } from "next";

/** Name and icons used when the site is added to a phone's home screen */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "StoryMap",
    short_name: "StoryMap",
    description: "Every photo, on the spot where it was taken.",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

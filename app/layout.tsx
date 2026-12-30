import Script from "next/script";
import VisitAlert from "@/components/VisitAlert";
import "./globals.css";

export const metadata = {
  metadataBase: new URL("https://map.mscape.net"),
  title: "StoryMap",
  description: "Every photo, on the spot where it was taken.",
};

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <body className="bg-neutral-950 text-neutral-900 antialiased dark:text-neutral-100">{children}<VisitAlert /><Script src="https://lab.mscape.net/track.js" strategy="afterInteractive" /></body>
    </html>
  );
}

"use client";

import { GPS_OPTIONS } from "@/lib/gpsPrivacy";
import { useGpsPrivacy } from "@/hooks/useGpsPrivacy";

/** Shown above the uploader: what others will see of where these photos were taken */
export default function GpsNotice({ userId }: { userId: string }) {
  const level = useGpsPrivacy(userId);
  const option = GPS_OPTIONS.find((o) => o.value === level)!;
  return (
    <p role="note" className="rounded-xl border border-amber-500/40 bg-amber-300/15 px-3 py-2 text-xs leading-relaxed">
      📍 <strong>Location privacy: {option.label}.</strong>{" "}
      {level === "exact" ? "Public photos show their precise GPS point to everyone. Mark a photo private, or change this first, for home or other sensitive places." : option.text}{" "}
      <a href="/account#privacy" target="_blank" rel="noopener" className="font-semibold underline underline-offset-2">Change</a>
    </p>
  );
}

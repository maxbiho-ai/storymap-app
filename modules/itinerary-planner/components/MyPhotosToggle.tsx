"use client";

import { useMapStore } from "@/store/mapStore";
import { useTripStore } from "@/store/tripStore";

/** While planning: show or hide the signed-in user's photos on the map, to see where they already shot */
export default function MyPhotosToggle() {
  const signedIn = useMapStore((s) => Boolean(s.currentUserId));
  const on = useTripStore((s) => s.showMyPhotos);
  const setOn = useTripStore((s) => s.setShowMyPhotos);
  if (!signedIn) return null;
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => setOn(!on)} className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${on ? "bg-[#FACC15] text-slate-900" : "bg-white/10 text-slate-200 hover:bg-white/20"}`}>
      <span aria-hidden>📷</span> Show My Photos · {on ? "On" : "Off"}
    </button>
  );
}

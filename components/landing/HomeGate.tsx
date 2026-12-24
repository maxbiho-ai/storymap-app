"use client";

import { useEffect, useState, type ReactNode } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { wantsMap } from "@/lib/homeRoute";

/**
 * "/": signed-out visitors get the landing page (server-rendered, so it is what search engines read); signed-in users
 * and deep links (?pin=, ?route=, ?book=, sign-in redirects…) get the map. The inline script in app/page.tsx hides the
 * landing before first paint in the second case, so it never flashes.
 */
export default function HomeGate({ landing, map }: { landing: ReactNode; map: ReactNode }) {
  const [view, setView] = useState<"landing" | "map">("landing");

  useEffect(() => {
    let alive = true;
    const showMap = () => {
      document.documentElement.dataset.home = "map";
      setView("map");
    };
    if (wantsMap(window.location.search, window.location.hash)) showMap();
    else {
      // Decided once per visit: signing out on the map later does not throw the user back to the landing page
      getSupabase()
        .auth.getSession()
        .then(({ data }) => {
          if (!alive) return;
          if (data.session) showMap();
          else delete document.documentElement.dataset.home;
        });
    }
    return () => {
      alive = false;
      delete document.documentElement.dataset.home;
    };
  }, []);

  if (view === "map") return <>{map}</>;
  return <div id="home-landing">{landing}</div>;
}

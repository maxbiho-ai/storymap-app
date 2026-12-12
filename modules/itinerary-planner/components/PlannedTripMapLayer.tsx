"use client";

import { useEffect, useMemo, useState } from "react";
import { Layer, Marker, Popup, Source, useMap } from "react-map-gl";
import { MAP_ID } from "@/components/map/constants";
import { fetchRoute } from "@/lib/directions";
import { DAY_COLORS, formatDay, mapsLink, type Stop } from "@/lib/trip";
import { useMapStore } from "@/store/mapStore";
import { useTripStore } from "@/store/tripStore";
import { useStopPopupFit } from "../useStopPopupFit";
import { useImportStore, useItineraryOnMap } from "../store";
import { BEST_TIME_META, CATEGORY_LABEL } from "../types";
import { usePhotoMatches } from "../usePhotoMatches";

interface Shown {
  stop: Stop;
  day: number;
  order: number;
  date: string;
}

/** Step 3: day route lines, numbered stop pins, yellow camera pins and the stop card */
export default function PlannedTripMapLayer() {
  const view = useItineraryOnMap();
  const { [MAP_ID]: map } = useMap();
  const busy = useMapStore((s) => s.pickMode || Boolean(s.gpsEdit) || Boolean(s.gpsPick));
  const dayFilter = useImportStore((s) => s.dayFilter);
  const selectedStopId = useImportStore((s) => s.selectedStopId);
  const selectStop = useImportStore((s) => s.selectStop);
  const matches = usePhotoMatches(view?.trip ?? null);
  const [routes, setRoutes] = useState<Record<string, [number, number][] | null>>({});
  const popupAnchor = useStopPopupFit(view?.trip.days.flatMap((d) => d.stops).find((s) => s.id === selectedStopId) ?? null);

  const trip = view?.trip;
  const reviewing = view?.reviewing ?? false;
  const filter = trip && dayFilter !== null && dayFilter < trip.days.length ? dayFilter : null;

  const lines = useMemo(
    () =>
      (trip?.days ?? []).flatMap((d, i) => {
        if ((filter !== null && filter !== i) || d.stops.length < 2) return [];
        const points = d.stops.map((s): [number, number] => [s.longitude, s.latitude]);
        return [{ day: i, points, key: points.map((p) => p.map((n) => n.toFixed(4)).join(",")).join(";") }];
      }),
    [trip, filter],
  );

  useEffect(() => {
    let alive = true;
    for (const l of lines) {
      if (l.key in routes) continue;
      void fetchRoute(l.points).then((r) => alive && setRoutes((prev) => ({ ...prev, [l.key]: r })));
    }
    return () => {
      alive = false;
    };
  }, [lines, routes]);

  const geojson = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: lines.map((l) => ({
        type: "Feature" as const,
        properties: { color: DAY_COLORS[l.day % DAY_COLORS.length] },
        geometry: { type: "LineString" as const, coordinates: routes[l.key] ?? l.points },
      })),
    }),
    [lines, routes],
  );

  if (!trip || busy) return null;

  const shown: Shown[] = trip.days.flatMap((d, i) => (filter !== null && filter !== i ? [] : d.stops.map((stop, n) => ({ stop, day: i, order: n + 1, date: d.date }))));
  const open = shown.find((x) => x.stop.id === selectedStopId);

  const moveTo = (x: Shown, longitude: number, latitude: number) =>
    useImportStore.getState().patchStop(x.day, x.stop.id, {
      latitude,
      longitude,
      // Placed by hand: no longer an estimate
      ...(x.stop.spot ? { spot: { ...x.stop.spot, geocodeConfidence: "high" as const } } : {}),
    });

  const showPhotos = (stop: Stop, ids: string[]) => {
    selectStop(null);
    useImportStore.getState().setKeepOnMap(true);
    useTripStore.getState().setOpen(false);
    // openCarousel also selects the first photo (a single one needs no carousel)
    useMapStore.getState().openCarousel(ids);
    map?.flyTo({ center: [stop.longitude, stop.latitude], zoom: Math.max(map.getZoom(), 15), duration: 1200, essential: true });
  };

  return (
    <>
      <Source id="itinerary-routes" type="geojson" data={geojson}>
        <Layer id="itinerary-route-glow" type="line" layout={{ "line-cap": "round", "line-join": "round" }} paint={{ "line-color": ["get", "color"], "line-width": 9, "line-opacity": 0.18, "line-blur": 3 }} />
        <Layer id="itinerary-route-line" type="line" layout={{ "line-cap": "round", "line-join": "round" }} paint={{ "line-color": ["get", "color"], "line-width": 3, "line-opacity": 0.9, "line-dasharray": [2, 1.5] }} />
      </Source>

      {shown.map((x) => {
        const { stop: s } = x;
        const photo = s.spot?.isPhotoSpot ?? false;
        const visited = matches[s.id]?.length ?? 0;
        const color = DAY_COLORS[x.day % DAY_COLORS.length];
        return (
          <Marker
            key={s.id}
            longitude={s.longitude}
            latitude={s.latitude}
            anchor="center"
            draggable={reviewing}
            onDragEnd={(e) => moveTo(x, e.lngLat.lng, e.lngLat.lat)}
            onClick={(e) => {
              e.originalEvent.stopPropagation();
              selectStop(s.id);
            }}
            style={{ zIndex: s.id === selectedStopId ? 39 : photo ? 37 : 36, cursor: reviewing ? "grab" : "pointer" }}
          >
            <button type="button" aria-label={`Day ${x.day + 1}, stop ${x.order}: ${s.name}${photo ? ", photo spot" : ""}`} title={s.name} className="relative flex cursor-[inherit] items-center justify-center">
              {photo ? (
                <>
                  <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FACC15] shadow-[0_0_16px_4px_rgba(250,204,21,0.55)] ring-2 ring-white">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="#0F172A" strokeWidth="2" strokeLinejoin="round">
                      <path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
                      <circle cx="12" cy="13" r="3.5" />
                    </svg>
                  </span>
                  <span aria-hidden className="absolute -left-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-extrabold text-slate-950 ring-1 ring-white" style={{ background: color }}>{x.order}</span>
                  {s.spot && (
                    <span aria-hidden className="absolute -bottom-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#0F172A] text-[11px] ring-1 ring-[#FACC15]">{BEST_TIME_META[s.spot.bestTime].icon}</span>
                  )}
                </>
              ) : (
                <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold text-slate-950 shadow-lg ring-2 ring-white" style={{ background: color }}>{x.order}</span>
              )}
              {visited > 0 && (
                <span aria-hidden className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-400 px-1 text-[9px] font-bold text-slate-950 ring-1 ring-white">✓{visited}</span>
              )}
            </button>
          </Marker>
        );
      })}

      {open && (
        <Popup
          key={open.stop.id}
          longitude={open.stop.longitude}
          latitude={open.stop.latitude}
          anchor={popupAnchor}
          offset={24}
          maxWidth="300px"
          closeButton={false}
          onClose={() => useImportStore.getState().selectedStopId === open.stop.id && selectStop(null)}
          className="itinerary-popup"
          style={{ zIndex: 50 }}
        >
          <div className="w-64 space-y-1.5 rounded-xl border border-white/10 bg-[#0F172A] p-3 text-slate-100 shadow-2xl">
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 text-sm font-semibold" dir="auto">{open.stop.name}</p>
              <button type="button" onClick={() => selectStop(null)} aria-label="Close" className="text-lg leading-none text-slate-400 hover:text-white">×</button>
            </div>
            <p className="text-[11px] text-slate-400">
              Day {open.day + 1} · Stop {open.order} · {formatDay(open.date)}
              {open.stop.spot && ` · ${CATEGORY_LABEL[open.stop.spot.category]}`}
            </p>
            {open.stop.spot?.isPhotoSpot && (
              <p className="inline-block rounded-md bg-[#FACC15] px-2 py-0.5 text-[11px] font-bold text-slate-900">
                {BEST_TIME_META[open.stop.spot.bestTime].icon} Best: {BEST_TIME_META[open.stop.spot.bestTime].label}
              </p>
            )}
            {open.stop.description && <p className="text-xs text-slate-200" dir="auto">{open.stop.description}</p>}
            {open.stop.logistics && <p className="text-[11px] text-slate-400" dir="auto">🎟️ {open.stop.logistics}</p>}
            {(matches[open.stop.id]?.length ?? 0) > 0 && (
              <button type="button" disabled={reviewing} onClick={() => showPhotos(open.stop, matches[open.stop.id])} className="w-full rounded-lg bg-emerald-400/20 px-2 py-1.5 text-xs font-semibold text-emerald-200 enabled:hover:bg-emerald-400/30">
                Visited • {matches[open.stop.id].length} photo{matches[open.stop.id].length === 1 ? "" : "s"}
              </button>
            )}
            <a href={mapsLink(open.stop)} target="_blank" rel="noopener noreferrer" className="block rounded-lg bg-white/10 px-2 py-1.5 text-center text-xs font-semibold hover:bg-white/20">
              Navigate / Open in Google Maps ↗
            </a>
          </div>
        </Popup>
      )}
    </>
  );
}

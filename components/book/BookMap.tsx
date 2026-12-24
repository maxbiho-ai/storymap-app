"use client";

import { useEffect, useRef, useState } from "react";
import Map, { Marker, NavigationControl, type MapRef } from "react-map-gl";
import "mapbox-gl/dist/mapbox-gl.css";

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;
/** Street / landmark level: the exact bridge, viewpoint or trailhead, not a city overview */
export const EXACT_ZOOM = 16;

/**
 * Live, zoomable Mapbox map for the StoryBook info panel, pinned to the exact capture point.
 * Its own instance (id "storybook-map"), so it never moves the main map. Wheel, drag and keyboard
 * events stay inside it: the book ignores keys whose target is inside `[data-book-map]`.
 */
export default function BookMap({ latitude, longitude, label, hideCoords = false }: { latitude: number; longitude: number; label: string; hideCoords?: boolean }) {
  const ref = useRef<MapRef>(null);
  const [failed, setFailed] = useState(false);

  // A new page: glide to its spot at street level
  useEffect(() => {
    ref.current?.flyTo({ center: [longitude, latitude], zoom: EXACT_ZOOM, duration: 1100, essential: true });
  }, [latitude, longitude]);

  if (!TOKEN || failed) {
    return <div className="grid h-full place-items-center rounded-lg bg-white/[0.04] text-[11px] text-neutral-500 ring-1 ring-white/10">Map unavailable</div>;
  }

  return (
    <div
      data-book-map
      className="relative h-full overflow-hidden rounded-lg ring-1 ring-white/10 [&_.mapboxgl-ctrl-group]:!rounded-md [&_.mapboxgl-ctrl-group]:!bg-neutral-950/85 [&_.mapboxgl-ctrl-group]:!shadow-none [&_.mapboxgl-ctrl-group_button]:!h-6 [&_.mapboxgl-ctrl-group_button]:!w-6 [&_.mapboxgl-ctrl-icon]:invert [&_.mapboxgl-ctrl-icon]:opacity-80"
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <Map
        id="storybook-map"
        ref={ref}
        mapboxAccessToken={TOKEN}
        mapStyle="mapbox://styles/mapbox/dark-v11"
        initialViewState={{ longitude, latitude, zoom: EXACT_ZOOM }}
        style={{ width: "100%", height: "100%" }}
        interactive
        scrollZoom
        dragPan
        doubleClickZoom
        touchZoomRotate
        dragRotate={false}
        attributionControl={false}
        onError={() => setFailed(true)}
      >
        <NavigationControl position="top-right" showCompass={false} />
        <Marker longitude={longitude} latitude={latitude} anchor="bottom">
          <svg width="26" height="34" viewBox="0 0 26 34" aria-label={`Photo location: ${label}`} className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
            <path d="M13 1C6.4 1 1 6.3 1 12.9 1 21.8 13 33 13 33s12-11.2 12-20.1C25 6.3 19.6 1 13 1z" fill="#fcd34d" stroke="#0a0a0a" strokeWidth="1.5" />
            <circle cx="13" cy="13" r="4.2" fill="#0a0a0a" />
          </svg>
        </Marker>
      </Map>
      <button
        type="button"
        onClick={() => ref.current?.flyTo({ center: [longitude, latitude], zoom: EXACT_ZOOM, duration: 800, essential: true })}
        title="Back to the exact spot"
        className="absolute bottom-1.5 left-1.5 rounded bg-neutral-950/85 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-amber-200/90 ring-1 ring-white/10 hover:text-amber-100"
      >
        ⌖ {hideCoords ? "Approximate area" : `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`}
      </button>
    </div>
  );
}

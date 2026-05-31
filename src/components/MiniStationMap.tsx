/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { UnifiedGauge } from "../types";
import { getStatusStyle } from "../utils";

interface MiniStationMapProps {
  gauge: UnifiedGauge;
}

export default function MiniStationMap({ gauge }: MiniStationMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    // Create Leaflet map focused on gauge coordinates with decent zoom level
    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: false,
    }).setView(gauge.coordinates, 12);

    // Dark-themed high-contrast tile layer consistent with the general theme
    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      maxZoom: 19,
    }).addTo(map);

    // Lower-right helper zoom control
    L.control.zoom({ position: "bottomright" }).addTo(map);

    mapRef.current = map;

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // Update center position or styled markers when gauge shifts
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    map.flyTo(gauge.coordinates, 12, { animate: true, duration: 1.0 });

    if (markerRef.current) {
      markerRef.current.remove();
    }

    const style = getStatusStyle(gauge.status);

    const marker = L.circleMarker(gauge.coordinates, {
      radius: 10,
      fillColor: style.markerColor,
      color: "#D4AF37", // Gold warning outline
      weight: 2,
      opacity: 1,
      fillOpacity: 0.9,
    }).addTo(map);

    marker.bindTooltip(
      `<div class="p-1 font-sans text-xs text-white">
        <p class="font-bold">${gauge.gaugeName}</p>
        <p class="text-[9px] uppercase tracking-wider text-[#D4AF37] mt-0.5">${gauge.basin}</p>
      </div>`,
      { direction: "top", offset: [0, -5], permanent: true }
    );

    markerRef.current = marker;
  }, [gauge]);

  return (
    <div className="relative w-full h-[220px] rounded-sm overflow-hidden border border-white/10 bg-[#0C0C0E]">
      <div ref={containerRef} className="w-full h-full" style={{ zIndex: 1 }} />
      
      {/* Decorative compass indicator overlay */}
      <div className="absolute top-2.5 left-2.5 px-2 py-1 bg-black/60 backdrop-blur-md border border-white/10 rounded-sm text-[8px] font-mono text-white/50 tracking-wider uppercase z-10 pointer-events-none">
        LOCALIZED STATION CONTEXT
      </div>
    </div>
  );
}

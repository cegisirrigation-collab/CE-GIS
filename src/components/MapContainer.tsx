/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { UnifiedGauge } from "../types";
import { getStatusStyle, formatFriendlyDate } from "../utils";

interface MapContainerProps {
  gauges: UnifiedGauge[];
  selectedGauge: UnifiedGauge | null;
  onSelectGauge: (gauge: UnifiedGauge) => void;
}

export default function MapContainer({ gauges, selectedGauge, onSelectGauge }: MapContainerProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Map<string, L.CircleMarker>>(new Map());

  // Initialize Map
  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    // Sri Lanka central coordinates
    const defaultCenter: L.LatLngExpression = [7.8731, 80.7718];
    const defaultZoom = 8;

    // Create Leaflet Map
    const map = L.map(mapRef.current, {
      zoomControl: false, // Custom bottom right control below
    }).setView(defaultCenter, defaultZoom);

    // professional CartoDB Dark Matter high-contrast layout layer
    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: "abcd",
      maxZoom: 19,
    }).addTo(map);

    // Place Zoom Controls in an elegant corner
    L.control.zoom({ position: "bottomright" }).addTo(map);

    mapInstanceRef.current = map;

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Sync Markers when gauges or status changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    // Clear existing markers
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current.clear();

    // Redraw markers
    gauges.forEach((gauge) => {
      const style = getStatusStyle(gauge.status);
      const isSelected = selectedGauge && selectedGauge.gaugeName === gauge.gaugeName && selectedGauge.basin === gauge.basin;

      // Render custom circle marker
      const marker = L.circleMarker(gauge.coordinates, {
        radius: isSelected ? 12 : 7,
        fillColor: style.markerColor,
        color: isSelected ? "#D4AF37" : "#0C0C0E", // Gold highlight or standard dark outline
        weight: isSelected ? 2.5 : 1.2,
        opacity: 1,
        fillOpacity: isSelected ? 0.95 : 0.8,
      });

      // Map hover tooltip
      marker.bindTooltip(
        `<div class="p-1 font-sans">
          <p class="font-bold text-white text-xs">${gauge.gaugeName}</p>
          <p class="text-[9px] uppercase tracking-wider text-white/40 mt-0.5">${gauge.basin}</p>
          <div class="mt-1.5 flex gap-2.5 items-center text-[10px]">
            <span class="px-1.5 py-0.5 rounded-sm text-[8px] uppercase font-bold text-[#E0E0E0] bg-white/10 border border-white/10">${gauge.status.replace(" Warning", "")}</span>
            <span class="font-mono text-[#D4AF37] font-semibold">${gauge.latestReading.water_level !== null ? gauge.latestReading.water_level.toFixed(2) : "0.00"}m</span>
          </div>
         </div>`,
        { direction: "top", offset: [0, -5] }
      );

      // On-Click Trigger callback
      marker.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectGauge(gauge);
      });

      marker.addTo(map);
      const key = `${gauge.basin}_${gauge.gaugeName}`;
      markersRef.current.set(key, marker);
    });
  }, [gauges, selectedGauge, onSelectGauge]);

  // Handle fly-to when selected gauge changes externally
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedGauge) return;

    // smooth pan and zoom
    map.flyTo(selectedGauge.coordinates, 11, {
      animate: true,
      duration: 1.5,
    });

    const key = `${selectedGauge.basin}_${selectedGauge.gaugeName}`;
    const marker = markersRef.current.get(key);
    if (marker) {
      // Temporarily open tooltip at selected gauge
      setTimeout(() => {
        if (mapInstanceRef.current && marker) {
          marker.openTooltip();
        }
      }, 1500);
    }
  }, [selectedGauge]);

  return (
    <div className="relative w-full h-full min-h-[350px] lg:min-h-0 bg-[#0C0C0E] rounded-sm overflow-hidden border border-white/10 shadow-inner">
      {/* Actual Map mount node */}
      <div id="gauge-leaflet-map" ref={mapRef} className="w-full h-full" style={{ zIndex: 1 }} />

      {/* Embedded Map Controls Legend - Beautiful Glassmorphism */}
      <div className="absolute top-4 left-4 p-4 bg-black/60 backdrop-blur-md rounded-sm border border-white/10 shadow-2xl pointer-events-auto" style={{ zIndex: 1000 }}>
        <p className="text-[9px] uppercase tracking-[0.15em] font-bold text-white/50 mb-2.5">Threat Classification</p>
        <div className="grid grid-cols-1 gap-1.5 text-xs text-[#E0E0E0]">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full border border-white/10 shadow-sm" style={{ backgroundColor: "#059669" }} />
            <span className="text-[10px] uppercase tracking-wider font-medium text-white/70">Normal Level</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full border border-white/10 shadow-sm" style={{ backgroundColor: "#fbbf24" }} />
            <span className="text-[10px] uppercase tracking-wider font-medium text-white/70">Alert Threshold</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full border border-white/10 shadow-sm" style={{ backgroundColor: "#f59e0b" }} />
            <span className="text-[10px] uppercase tracking-wider font-medium text-white/70">Minor Flood</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full border border-white/10 shadow-sm" style={{ backgroundColor: "#dc2626" }} />
            <span className="text-[10px] uppercase tracking-wider font-medium text-white/70">Major Flood</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full border border-white/10 shadow-sm" style={{ backgroundColor: "#64748b" }} />
            <span className="text-[10px] uppercase tracking-wider font-medium text-white/70">Telemetry Only</span>
          </div>
        </div>
      </div>
    </div>
  );
}

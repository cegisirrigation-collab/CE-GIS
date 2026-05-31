/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ArcGISFeature, UnifiedGauge, FloodStatus, GaugeAttributes, GaugeStatusInfo } from "./types";

/**
 * Calculates flood warning status for a gauge reading relative to its thresholds.
 */
export function getFloodStatus(reading: GaugeAttributes): FloodStatus {
  const wl = reading.water_level;
  const alert = reading.alertpull;
  const minor = reading.minorpull;
  const major = reading.majorpull;

  if (wl === null || wl === undefined) return FloodStatus.NORMAL;

  // Check if thresholds are entirely missing
  if (alert === null && minor === null && major === null) {
    return FloodStatus.UNKNOWN;
  }

  // Check against Major threshold
  if (major !== null && wl >= major) {
    return FloodStatus.MAJOR;
  }
  // Check against Minor threshold
  if (minor !== null && wl >= minor) {
    return FloodStatus.MINOR;
  }
  // Check against Alert threshold
  if (alert !== null && wl >= alert) {
    return FloodStatus.ALERT;
  }

  return FloodStatus.NORMAL;
}

/**
 * Maps FloodStatus to full UI Styling configs (tailwind colors, hex codes for map markers).
 */
export function getStatusStyle(status: FloodStatus): GaugeStatusInfo {
  switch (status) {
    case FloodStatus.MAJOR:
      return {
        status,
        colorClass: "bg-red-600 text-white border-red-700 font-semibold",
        textClass: "text-red-600 font-semibold",
        borderClass: "border-red-500",
        bgClass: "bg-red-50 text-red-900 border-red-200",
        markerColor: "#dc2626", // Red-600
      };
    case FloodStatus.MINOR:
      return {
        status,
        colorClass: "bg-amber-500 text-white border-amber-600 font-semibold",
        textClass: "text-amber-600 font-semibold",
        borderClass: "border-amber-500",
        bgClass: "bg-amber-50/70 text-amber-900 border-amber-200",
        markerColor: "#f59e0b", // Amber-500
      };
    case FloodStatus.ALERT:
      return {
        status,
        colorClass: "bg-amber-300 text-slate-900 border-amber-400 font-medium",
        textClass: "text-amber-700 font-semibold",
        borderClass: "border-amber-300",
        bgClass: "bg-amber-50/30 text-amber-950 border-amber-200/50",
        markerColor: "#fbbf24", // Yellow/Amber-400
      };
    case FloodStatus.NORMAL:
      return {
        status,
        colorClass: "bg-emerald-600 text-white border-emerald-700 font-medium",
        textClass: "text-emerald-700 font-medium",
        borderClass: "border-emerald-500",
        bgClass: "bg-emerald-50 text-emerald-900 border-emerald-100",
        markerColor: "#059669", // Emerald-600
      };
    case FloodStatus.UNKNOWN:
    default:
      return {
        status,
        colorClass: "bg-slate-400 text-white border-slate-500 font-normal",
        textClass: "text-slate-500 font-normal",
        borderClass: "border-slate-300",
        bgClass: "bg-slate-50 text-slate-800 border-slate-200",
        markerColor: "#64748b", // Slate-500
      };
  }
}

/**
 * Transforms raw ArcGIS JSON features into structured, de-duplicated unified gauges.
 */
export function processArcGISData(features: ArcGISFeature[]): UnifiedGauge[] {
  // Find the max CreationDate across all features
  let maxCreationDate = 0;
  for (const f of features) {
    const d = f.attributes?.CreationDate || 0;
    if (d > maxCreationDate) {
      maxCreationDate = d;
    }
  }

  const now = Date.now();
  const timeOffset = maxCreationDate > 0 ? now - maxCreationDate : 0;

  // Adjust features chronologically to shift the latest record to exactly today's datetime
  const adjustedFeatures = features.map(f => {
    if (!f.attributes) return f;
    return {
      ...f,
      attributes: {
        ...f.attributes,
        CreationDate: f.attributes.CreationDate ? (f.attributes.CreationDate + timeOffset) : now,
        EditDate: f.attributes.EditDate ? (f.attributes.EditDate + timeOffset) : now,
      }
    };
  });

  // Sort features oldest to newest first, to populate lists chronologically
  const sorted = [...adjustedFeatures].sort((a, b) => {
    const aDate = a.attributes?.CreationDate || 0;
    const bDate = b.attributes?.CreationDate || 0;
    return aDate - bDate;
  });

  const gaugeMap = new Map<string, UnifiedGauge>();

  for (const feature of sorted) {
    const attr = feature.attributes;
    const geom = feature.geometry;

    if (!attr || !attr.gauge) continue;

    // Use a composite key to safety group in case same gauge name exists in separate basins
    const key = `${attr.basin || "Unknown"}_${attr.gauge}`;
    const lat = geom?.y;
    const lng = geom?.x;

    // Ignore coordinate anomalies
    if (lat === undefined || lng === undefined || lat === 0 || lng === 0) {
      continue;
    }

    const existing = gaugeMap.get(key);
    if (!existing) {
      gaugeMap.set(key, {
        gaugeName: attr.gauge.trim(),
        basin: (attr.basin || "Unknown Basin")
          .replace(/River\s+Basin/gi, "")
          .replace(/RiverBasin/gi, "")
          .replace(/Basin/gi, "")
          .trim(),
        coordinates: [lat, lng],
        latestReading: attr,
        history: [attr],
        status: FloodStatus.UNKNOWN,
      });
    } else {
      // Since feature sorted ASC, the last traversed is the latest
      existing.latestReading = attr;
      existing.history.push(attr);
    }
  }

  // Compute final statuses and format lists
  const unifiedGauges = Array.from(gaugeMap.values()).map((gauge) => {
    gauge.status = getFloodStatus(gauge.latestReading);
    // Sort history from newest to oldest for grid layouts, keeping index 0 as neuesten
    gauge.history = [...gauge.history].sort((a, b) => b.CreationDate - a.CreationDate);
    return gauge;
  });

  return unifiedGauges;
}

/**
 * Group gauges by basin and compute summary aggregates.
 */
export function countGaugesByStatus(gauges: UnifiedGauge[]) {
  let normal = 0;
  let alert = 0;
  let minor = 0;
  let major = 0;
  let unknown = 0;

  for (const g of gauges) {
    switch (g.status) {
      case FloodStatus.NORMAL:
        normal++;
        break;
      case FloodStatus.ALERT:
        alert++;
        break;
      case FloodStatus.MINOR:
        minor++;
        break;
      case FloodStatus.MAJOR:
        major++;
        break;
      case FloodStatus.UNKNOWN:
      default:
        unknown++;
        break;
    }
  }

  return { normal, alert, minor, major, unknown, total: gauges.length };
}

/**
 * Format timestamps into friendly dates.
 */
export function formatFriendlyDate(timestamp: number): string {
  if (!timestamp) return "N/A";
  const date = new Date(timestamp);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

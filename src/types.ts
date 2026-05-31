/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum FloodStatus {
  NORMAL = "Normal",
  ALERT = "Alert Warning",
  MINOR = "Minor Flood Warning",
  MAJOR = "Major Flood Warning",
  UNKNOWN = "No Thresholds Set",
}

export interface GaugeAttributes {
  objectid: number;
  globalid: string;
  basin: string;
  gauge: string;
  water_level: number | null;
  rain_fall: number | null;
  CreationDate: number;
  Creator: string;
  EditDate: number;
  Editor: string;
  alertpull: number | null;
  minorpull: number | null;
  majorpull: number | null;
}

export interface GaugeGeometry {
  x: number; // Longitude
  y: number; // Latitude
}

export interface ArcGISFeature {
  attributes: GaugeAttributes;
  geometry: GaugeGeometry;
}

export interface GaugeStatusInfo {
  status: FloodStatus;
  colorClass: string;
  textClass: string;
  borderClass: string;
  bgClass: string;
  markerColor: string;
}

export interface UnifiedGauge {
  gaugeName: string;
  basin: string;
  coordinates: [number, number]; // [Latitude, Longitude] ready for Leaflet
  latestReading: GaugeAttributes;
  history: GaugeAttributes[]; // Sorted newest to oldest or oldest to newest
  status: FloodStatus;
}

export interface BasinStats {
  basinName: string;
  totalGauges: number;
  normalCount: number;
  alertCount: number;
  minorCount: number;
  majorCount: number;
  maxWaterLevel: number;
  maxRainfall: number;
}

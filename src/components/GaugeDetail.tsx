/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo, useState } from "react";
import {
  Compass,
  Clock,
  CloudRain,
  TrendingUp,
  X,
  Droplet,
  Maximize2,
  MapPin,
  Activity,
} from "lucide-react";
import {
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as ChartTooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
} from "recharts";

import { UnifiedGauge, FloodStatus } from "../types";
import { getStatusStyle, formatFriendlyDate } from "../utils";
import MiniStationMap from "./MiniStationMap";

function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
}

function describeArc(x: number, y: number, radius: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(x, y, radius, endAngle);
  const end = polarToCartesian(x, y, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
  return ["M", start.x, start.y, "A", radius, radius, 0, largeArcFlag, 0, end.x, end.y].join(" ");
}

interface GaugeDetailProps {
  selectedGauge: UnifiedGauge | null;
  onClearSelection: () => void;
}

export default function GaugeDetail({ selectedGauge, onClearSelection }: GaugeDetailProps) {
  const [fullscreenChart, setFullscreenChart] = useState<boolean>(false);

  // Process selected gauge data
  const chartData = useMemo(() => {
    if (!selectedGauge) return [];

    // Map history oldest to newest for chronological plotting
    return [...selectedGauge.history]
      .sort((a, b) => a.CreationDate - b.CreationDate)
      .map((reading) => ({
        timestamp: reading.CreationDate,
        date: formatFriendlyDate(reading.CreationDate).split(", ")[1], // just time or short date
        fullDate: formatFriendlyDate(reading.CreationDate),
        "Water Level": reading.water_level,
        "Rainfall": reading.rain_fall || 0,
      }));
  }, [selectedGauge]);

  if (!selectedGauge) {
    return (
      <div className="flex flex-col items-center justify-center text-center p-8 h-full bg-[#111113] rounded-sm border border-white/10 shadow-lg text-white/40">
        <div className="h-14 w-14 rounded-full bg-white/[0.02] border border-white/5 flex items-center justify-center mb-4 text-[#D4AF37] shadow-[0_0_15px_rgba(212,175,55,0.05)]">
          <Compass className="w-7 h-7 text-[#D4AF37] animate-pulse" />
        </div>
        <h3 className="font-serif italic text-white text-base">Select a Gauging Station</h3>
        <p className="text-xs text-white/55 max-w-sm mt-2 leading-relaxed">
          Click any point on the GIS Map or navigate the left sidebar to render active telemetry stats, warning thresholds, and consolidated hydrology timelines.
        </p>
      </div>
    );
  }

  const latest = selectedGauge.latestReading;
  const style = getStatusStyle(selectedGauge.status);

  // Water level calculations
  const waterLevel = latest.water_level ?? 0;
  const alertVal = latest.alertpull;
  const minorVal = latest.minorpull;
  const majorVal = latest.majorpull;

  // Find scale range for visual gauge meter
  const maxThreshold = Math.max(alertVal || 0, minorVal || 0, majorVal || 0, waterLevel, 4);

  // Sort history oldest to newest
  const sortedHistory = useMemo(() => {
    return [...selectedGauge.history].sort((a, b) => a.CreationDate - b.CreationDate);
  }, [selectedGauge]);

  // Determine standard trend (Raising, Reducing, Stable) from previous reading
  const trend = useMemo(() => {
    if (sortedHistory.length < 2) return "Stable";
    const current = sortedHistory[sortedHistory.length - 1].water_level;
    const previous = sortedHistory[sortedHistory.length - 2].water_level;
    if (current > previous) return "Raising";
    if (current < previous) return "Reducing";
    return "Stable";
  }, [sortedHistory]);

  // Compute last 24H total precipitation
  const rain24HValue = useMemo(() => {
    if (!latest) return 0;
    const currentGaugeTime = latest.CreationDate || Date.now();
    const cutoffSelect = currentGaugeTime - 24 * 60 * 60 * 1000;
    let sum = 0;
    for (const record of selectedGauge.history) {
      if (record.CreationDate > cutoffSelect && record.CreationDate <= currentGaugeTime) {
        if (record.rain_fall !== null && record.rain_fall >= 0) {
          sum += record.rain_fall;
        }
      }
    }
    return sum;
  }, [selectedGauge, latest]);

  // Speedometer configurations
  const maxScale = maxThreshold || 10;
  const cx = 270;
  const cy = 250;
  const arcRadius = 180;

  const alertLevelNum = alertVal || (maxScale * 0.4);
  const minorLevelNum = minorVal || (maxScale * 0.6);
  const majorLevelNum = majorVal || (maxScale * 0.8);

  const angAlert = -90 + (alertLevelNum / maxScale) * 180;
  const angMinor = -90 + (minorLevelNum / maxScale) * 180;
  const angMajor = -90 + (majorLevelNum / maxScale) * 180;

  const pctSpeedScale = Math.max(0, Math.min(1, waterLevel / maxScale));
  const needleAngle = -90 + pctSpeedScale * 180;

  const pNormal = polarToCartesian(cx, cy, arcRadius - 42, (-90 + angAlert) / 2);
  const pAlert  = polarToCartesian(cx, cy, arcRadius - 42, (angAlert + angMinor) / 2);
  const pMinor  = polarToCartesian(cx, cy, arcRadius - 42, (angMinor + angMajor) / 2);
  const pMajor  = polarToCartesian(cx, cy, arcRadius - 42, (angMajor + 90) / 2);

  const lineAlert = polarToCartesian(cx, cy, arcRadius + 18, angAlert);
  const lineMinor = polarToCartesian(cx, cy, arcRadius + 18, angMinor);
  const lineMajor = polarToCartesian(cx, cy, arcRadius + 18, angMajor);

  let trendIndicator = (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/5 border border-white/10 text-white/50 text-[10px] font-bold uppercase tracking-wider font-mono">
      ■ STABLE
    </span>
  );
  if (trend === "Raising") {
    trendIndicator = (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-950/40 border border-red-500/30 text-red-400 text-[10px] font-bold uppercase tracking-wider font-mono animate-pulse">
        ▲ RAISING
      </span>
    );
  } else if (trend === "Reducing") {
    trendIndicator = (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-950/40 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold uppercase tracking-wider font-mono">
        ▼ REDUCING
      </span>
    );
  }

  // Determine custom pill styling
  const pillStyle =
    selectedGauge.status === FloodStatus.MAJOR
      ? "bg-red-950/50 text-red-400 border-red-900/60"
      : selectedGauge.status === FloodStatus.MINOR
      ? "bg-orange-950/50 text-orange-400 border-orange-900/60"
      : selectedGauge.status === FloodStatus.ALERT
      ? "bg-amber-950/50 text-[#D4AF37] border-amber-900/60"
      : selectedGauge.status === FloodStatus.NORMAL
      ? "bg-emerald-950/50 text-emerald-400 border-emerald-900/60"
      : "bg-white/5 text-white/50 border-white/10";

  return (
    <div className="flex flex-col h-full bg-[#111113] rounded-sm border border-white/10 shadow-lg overflow-hidden">
      
      {/* Header Panel with Large Basin name below Station name */}
      <div className="p-5 border-b border-white/10 flex justify-between items-start bg-white/[0.01]">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="font-sans font-black text-3xl sm:text-4xl text-white tracking-tight leading-none uppercase">
              {selectedGauge.gaugeName}
            </h2>
            <span className={`px-2.5 py-0.5 rounded-sm text-[9px] font-extrabold uppercase tracking-widest border-0.5 ${pillStyle}`}>
              {selectedGauge.status.replace(" Warning", "")}
            </span>
          </div>
          
          {/* Large Basin name below Station name */}
          <p className="text-lg sm:text-xl font-bold text-[#D4AF37] mt-1.5 flex items-center gap-2 tracking-wide font-sans">
            <Activity className="w-5 h-5 text-[#D4AF37] shrink-0" />
            <span>{selectedGauge.basin}</span>
          </p>
          
          <div className="text-[10px] text-white/30 uppercase font-mono tracking-wider mt-1.5 flex items-center gap-2">
            <span>ARC_ID: #{latest.objectid}</span>
            <span>•</span>
            <span>COORD: {selectedGauge.coordinates[0].toFixed(5)}, {selectedGauge.coordinates[1].toFixed(5)}</span>
          </div>
        </div>

        <button
          id="clear-gauge-btn"
          onClick={onClearSelection}
          className="p-2 bg-white/5 hover:bg-white/10 text-white/50 hover:text-white rounded-sm border border-white/10 transition cursor-pointer"
          title="Clear Selection"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        
        {/* Telemetry Bento Layout featuring massive Water Level and Rain details & physical GIS map */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          
          {/* 1. HTML Speedometer Dial Visual Card */}
          <div className="lg:col-span-5 bg-[#0C0C0E]/50 rounded-sm border border-white/5 p-4 flex flex-col justify-between">
            <div className="flex justify-between items-center mb-1">
              <span className="text-[9px] uppercase tracking-[0.12em] font-extrabold text-white/40">
                Hydrology Speedometer Gauge
              </span>
              {trendIndicator}
            </div>

            {/* Circular Gauge SVG */}
            <div className="relative flex justify-center items-center overflow-hidden py-1 select-none">
              <svg className="w-full max-w-[270px] h-auto" viewBox="0 0 540 270">
                {/* Arc tracks */}
                <path d={describeArc(cx, cy, arcRadius, -90, angAlert)} fill="none" stroke="rgba(0, 230, 118, 0.85)" strokeWidth="48"/>
                <path d={describeArc(cx, cy, arcRadius, angAlert, angMinor)} fill="none" stroke="rgba(255, 212, 0, 0.85)" strokeWidth="48"/>
                <path d={describeArc(cx, cy, arcRadius, angMinor, angMajor)} fill="none" stroke="rgba(255, 145, 0, 0.85)" strokeWidth="48"/>
                <path d={describeArc(cx, cy, arcRadius, angMajor, 90)} fill="none" stroke="rgba(255, 23, 68, 0.85)" strokeWidth="48"/>

                {/* Overlaid category texts */}
                <text x={pNormal.x} y={pNormal.y} className="text-[12px] font-extrabold fill-black/60 font-sans" textAnchor="middle" dominantBaseline="middle">NORMAL</text>
                <text x={pAlert.x} y={pAlert.y} className="text-[12px] font-extrabold fill-black/60 font-sans" textAnchor="middle" dominantBaseline="middle">ALERT</text>
                <text x={pMinor.x} y={pMinor.y} className="text-[12px] font-extrabold fill-black/60 font-sans" textAnchor="middle" dominantBaseline="middle">MINOR</text>
                <text x={pMajor.x} y={pMajor.y} className="text-[12px] font-extrabold fill-white/80 font-sans" textAnchor="middle" dominantBaseline="middle">MAJOR</text>

                {/* Threshold Tick lines & labels */}
                {alertVal !== null && (
                  <>
                    <line x1={cx} y1={cy} x2={lineAlert.x} y2={lineAlert.y} stroke="#000" strokeWidth="1.5" strokeDasharray="3,3"/>
                    <rect x={lineAlert.x - 22} y={lineAlert.y - 10} width="44" height="16" rx="3" ry="3" fill="rgba(0,0,0,0.7)" stroke="#ffd400" strokeWidth="0.5"/>
                    <text x={lineAlert.x} y={lineAlert.y - 1} className="text-[10px] font-bold fill-[#ffd400] font-mono" textAnchor="middle" dominantBaseline="middle">{alertVal.toFixed(1)}</text>
                  </>
                )}

                {minorVal !== null && (
                  <>
                    <line x1={cx} y1={cy} x2={lineMinor.x} y2={lineMinor.y} stroke="#000" strokeWidth="1.5" strokeDasharray="3,3"/>
                    <rect x={lineMinor.x - 22} y={lineMinor.y - 10} width="44" height="16" rx="3" ry="3" fill="rgba(0,0,0,0.7)" stroke="rgb(251, 146, 60)" strokeWidth="0.5"/>
                    <text x={lineMinor.x} y={lineMinor.y - 1} className="text-[10px] font-bold fill-orange-400 font-mono" textAnchor="middle" dominantBaseline="middle">{minorVal.toFixed(1)}</text>
                  </>
                )}

                {majorVal !== null && (
                  <>
                    <line x1={cx} y1={cy} x2={lineMajor.x} y2={lineMajor.y} stroke="#000" strokeWidth="1.5" strokeDasharray="3,3"/>
                    <rect x={lineMajor.x - 22} y={lineMajor.y - 10} width="44" height="16" rx="3" ry="3" fill="rgba(0,0,0,0.7)" stroke="rgb(248, 113, 113)" strokeWidth="0.5"/>
                    <text x={lineMajor.x} y={lineMajor.y - 1} className="text-[10px] font-bold fill-red-400 font-mono" textAnchor="middle" dominantBaseline="middle">{majorVal.toFixed(1)}</text>
                  </>
                )}

                {/* Rotating needle */}
                <line 
                  x1={cx} 
                  y1={cy} 
                  x2={cx} 
                  y2="50" 
                  stroke="#ff1744" 
                  strokeWidth="5" 
                  strokeLinecap="round"
                  style={{
                    transform: `rotate(${needleAngle}deg)`,
                    transformOrigin: '270px 250px',
                    transition: 'transform 0.8s cubic-bezier(0.175, 0.885, 0.32, 1.15)',
                  }}
                />
                <circle cx={cx} cy={cy} r="10" fill="#111822" stroke="#ffffff" strokeWidth="2"/>
              </svg>
            </div>

            <div className="text-center font-mono text-[9px] text-white/30 uppercase mt-1">
              PHYSICAL COMPARATIVE SPECS
            </div>
          </div>

          {/* 2. Grid containing massive Telemetry Readouts */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-12 gap-4">
            
            {/* Massive Water Level reading (Large wl reading) */}
            <div className="sm:col-span-12 p-5 bg-[#0C0C0E]/50 border border-white/5 rounded-sm flex flex-col justify-between">
              <div>
                <span className="text-[9px] uppercase tracking-[0.12em] font-extrabold text-white/40">
                  CURRENT WATER LEVEL READING
                </span>
                
                {/* Large wl reading */}
                <p className={`text-6xl sm:text-7xl font-sans font-black tracking-tighter mt-1 ${
                  selectedGauge.status === FloodStatus.MAJOR ? "text-red-400" :
                  selectedGauge.status === FloodStatus.MINOR ? "text-orange-400" :
                  selectedGauge.status === FloodStatus.ALERT ? "text-[#D4AF37]" : "text-emerald-400"
                }`}>
                  {waterLevel !== null ? `${waterLevel.toFixed(2)}` : "0.00"}
                  <span className="text-2xl font-serif italic font-normal text-white/55 ml-2">meters</span>
                </p>
              </div>
              
              <div className="flex justify-between items-center mt-3 text-[10px] font-mono border-t border-white/5 pt-3 text-white/40">
                <span className="flex items-center gap-1.5 uppercase font-bold text-white/60">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block animate-pulse" />
                  STATION COMMUNICATING ACTIVE
                </span>
                <span>TREND: {trend.toUpperCase()}</span>
              </div>
            </div>

            {/* Hourly Rainfall (houry Rainfall) */}
            <div className="sm:col-span-6 p-4 bg-[#0C0C0E]/50 border border-white/5 rounded-sm flex flex-col justify-between">
              <div>
                <span className="text-[9px] uppercase tracking-[0.12em] font-extrabold text-[#D4AF37] tracking-wider block">
                  HOURLY PRECIPITATION
                </span>
                
                {/* houry Rainfall */}
                <p className="text-4xl sm:text-5xl font-mono font-black text-[#D4AF37] tracking-tight mt-1">
                  {latest.rain_fall !== null ? `${latest.rain_fall.toFixed(1)}` : "0.0"}
                  <span className="text-sm font-sans font-medium text-white/40 ml-1.5">mm</span>
                </p>
              </div>
              
              <span className="text-[9px] text-white/30 truncate uppercase mt-3 pt-2 border-t border-white/5 font-mono">
                LAST HOUR INTENSITY
              </span>
            </div>

            {/* 24-hr cumulative Rainfall (24 rainfall) */}
            <div className="sm:col-span-6 p-4 bg-[#0C0C0E]/50 border border-white/5 rounded-sm flex flex-col justify-between">
              <div>
                <span className="text-[9px] uppercase tracking-[0.12em] font-extrabold text-blue-400 tracking-wider block">
                  24-HOUR PRECIPITATION
                </span>
                
                {/* 24 rainfall */}
                <p className="text-4xl sm:text-5xl font-mono font-black text-blue-400 tracking-tight mt-1">
                  {rain24HValue.toFixed(1)}
                  <span className="text-sm font-sans font-medium text-white/40 ml-1.5">mm</span>
                </p>
              </div>
              
              <span className="text-[9px] text-white/30 truncate uppercase mt-3 pt-2 border-t border-white/5 font-mono">
                CUMULATIVE PRECIPITATION TOTAL
              </span>
            </div>

          </div>

          {/* 3. Small Map View (smal map view - always visible) */}
          <div className="lg:col-span-8 p-1.5 bg-[#0C0C0E]/50 border border-white/5 rounded-sm">
            <div className="px-3.5 py-2.5 flex justify-between items-center border-b border-white/5">
              <span className="text-[9px] uppercase tracking-[0.12em] font-extrabold text-white/40 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#D4AF37]" />
                Small Map View (Geo-Spatial Location)
              </span>
              <span className="text-[8px] font-mono text-white/30">GIS REFERENCE PORT</span>
            </div>
            
            {/* Small map view */}
            <div className="mt-1">
              <MiniStationMap gauge={selectedGauge} />
            </div>
          </div>

          {/* 4. Logs and meta box */}
          <div className="lg:col-span-4 p-4 bg-[#0C0C0E]/50 border border-white/5 rounded-sm flex flex-col justify-between">
            <div>
              <span className="text-[9px] uppercase tracking-[0.12em] font-extrabold text-white/40 block">
                METADATA REFERENCE DATA
              </span>
              
              <div className="space-y-2.5 mt-3.5 font-mono text-xs">
                <div className="flex justify-between border-b border-white/5 pb-1.5 text-white/50">
                  <span>OBJECT ID:</span>
                  <span className="text-[#E0E0E0] font-bold">#{latest.objectid || "NA"}</span>
                </div>
                <div className="flex justify-between border-b border-white/5 pb-1.5 text-white/50">
                  <span>LOG TIME:</span>
                  <span className="text-[#E0E0E0] text-[10px]">{formatFriendlyDate(latest.CreationDate)}</span>
                </div>
                <div className="flex justify-between text-white/50">
                  <span>RIVER BASIN:</span>
                  <span className="text-[#D4AF37] font-semibold text-[10px] uppercase truncate max-w-[150px]">
                    {selectedGauge.basin}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-2 border-t border-white/5 text-[9px] text-white/20 uppercase font-mono">
              TELEMETRY DATA AUTO-STORED AT ARC_GIS
            </div>
          </div>

        </div>

        {/* Rainfall and water level in one graph */}
        <div className="bg-[#0C0C0E]/50 border border-white/5 rounded-sm p-4 relative group">
          <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
            <div>
              <h4 className="text-[10px] uppercase tracking-[0.12em] font-extrabold text-white/60 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#D4AF37]" />
                Combined Hydrology & Precipitation Timeline (Rainfall & Water Level in One Graph)
              </h4>
              <p className="text-[9px] text-white/30 mt-0.5">
                Plots Water Level (Left Axis, meters) and Hourly Rain (Right Axis, mm) concurrently
              </p>
            </div>
            
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFullscreenChart(true)}
                className="p-1 px-2.5 bg-white/5 hover:bg-white/10 text-white/60 hover:text-white rounded-sm border border-white/10 transition cursor-pointer flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider font-bold"
                title="Fullscreen expanded double-axis analysis"
              >
                <Maximize2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                Maximize
              </button>
              
              <span className="text-[9px] font-mono text-white/20 bg-white/5 px-2 py-0.5 rounded">
                {chartData.length} active updates
              </span>
            </div>
          </div>

          {/* Dual-axis Recharts Composed Chart (Combined graph) */}
          <div id="recharts-combined-container" className="h-56 mt-1">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 15, right: -5, left: -25, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255, 255, 255, 0.04)" />
                <XAxis dataKey="date" tick={{ fontSize: 9, fill: "#8a8a93" }} stroke="rgba(255, 255, 255, 0.08)" />
                
                {/* Left Y-axis: Water Level in Meters */}
                <YAxis
                  yAxisId="left"
                  domain={["auto", "auto"]}
                  tick={{ fontSize: 9, fill: "#a1a1aa" }}
                  stroke="rgba(212, 175, 55, 0.4)"
                  unit="m"
                />

                {/* Right Y-axis: Rainfall in mm */}
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, "auto"]}
                  tick={{ fontSize: 9, fill: "#60a5fa" }}
                  stroke="rgba(96, 165, 250, 0.4)"
                  unit="mm"
                />

                <ChartTooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      const wlValue = payload.find((p) => p.name === "Water Level")?.value;
                      const rainValue = payload.find((p) => p.name === "Rainfall")?.value;
                      return (
                        <div className="bg-[#111113] border border-white/10 text-[#E0E0E0] rounded-sm p-3 text-xs font-sans shadow-xl shadow-black/80">
                          <p className="font-serif italic text-white border-b border-white/5 pb-1 mb-1.5">{data.fullDate}</p>
                          <div className="space-y-1 font-mono text-[11px]">
                            <p className="text-[#D4AF37]">
                              Water Level: <span className="font-semibold text-white ml-1">{wlValue !== undefined ? Number(wlValue).toFixed(2) : "0.00"} m</span>
                            </p>
                            <p className="text-blue-400">
                              Rainfall: <span className="font-semibold text-white ml-1">{rainValue !== undefined ? Number(rainValue).toFixed(1) : "0.0"} mm</span>
                            </p>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                  cursor={{ stroke: "rgba(255, 255, 255, 0.15)", strokeWidth: 1, strokeDasharray: "2 2" }}
                />

                {/* Legend displaying labeled metrics */}
                <Legend 
                  wrapperStyle={{ fontSize: "10px", marginTop: "10px" }} 
                  verticalAlign="bottom" 
                  height={24}
                />

                {/* Plot thresholds directly on Left axis if they exist */}
                {alertVal !== null && (
                  <ReferenceLine
                    yAxisId="left"
                    y={alertVal}
                    stroke="#D4AF37"
                    strokeDasharray="4 4"
                    label={{ value: `Alert (${alertVal})`, fill: "#D4AF37", fontSize: 8, position: "top" }}
                    isFront={false}
                  />
                )}
                {minorVal !== null && (
                  <ReferenceLine
                    yAxisId="left"
                    y={minorVal}
                    stroke="rgb(249, 115, 22)"
                    strokeDasharray="4 4"
                    label={{ value: `Minor (${minorVal})`, fill: "rgb(249, 115, 22)", fontSize: 8, position: "top" }}
                    isFront={false}
                  />
                )}
                {majorVal !== null && (
                  <ReferenceLine
                    yAxisId="left"
                    y={majorVal}
                    stroke="rgb(239, 68, 68)"
                    strokeDasharray="4 4"
                    label={{ value: `Major (${majorVal})`, fill: "rgb(239, 68, 68)", fontSize: 8, position: "top" }}
                    isFront={false}
                  />
                )}

                {/* Rainfall Bars on Right Axis */}
                <Bar
                  yAxisId="right"
                  dataKey="Rainfall"
                  name="Rainfall"
                  fill="rgb(56, 189, 248)"
                  fillOpacity={0.8}
                  radius={[2, 2, 0, 0]}
                  maxBarSize={16}
                />

                {/* Water Level Line on Left Axis */}
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="Water Level"
                  name="Water Level"
                  stroke="#D4AF37"
                  strokeWidth={2}
                  dot={{ r: 2.5, fill: "#D4AF37", strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: "#ffffff", stroke: "#D4AF37", strokeWidth: 2 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Past Records chronological observation feed */}
        <div className="space-y-2">
          <p className="text-[9px] uppercase tracking-[0.12em] font-extrabold text-white/40">
            Chronological Observations Feed
          </p>
          <div className="divide-y divide-white/5 max-h-44 overflow-y-auto border border-white/10 rounded-sm bg-white/[0.01]">
            {selectedGauge.history.map((record, index) => {
              return (
                <div key={index} className="p-3 flex items-center justify-between text-xs hover:bg-white/[0.02] transition">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-white/30 font-bold">#{selectedGauge.history.length - index}</span>
                    <span className="font-mono text-white/40">{formatFriendlyDate(record.CreationDate)}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[#E0E0E0] font-semibold">{record.water_level !== null ? `${record.water_level.toFixed(2)}m` : "0.00m"}</span>
                    {record.rain_fall !== null && (
                      <span className="text-[10px] font-mono text-[#D4AF37] bg-white/[0.02] border border-white/5 px-2 py-0.5 rounded-sm">
                        {record.rain_fall.toFixed(1)}mm
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

      </div>

      {/* Fullscreen Overlay Modal - Combined Graph Optimization */}
      {fullscreenChart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-10 bg-black/95 backdrop-blur-md">
          <div className="relative w-full max-w-5xl bg-[#111113] border border-white/10 rounded-sm shadow-2xl overflow-hidden flex flex-col h-[80vh]">
            
            {/* Modal Header */}
            <div className="p-5 border-b border-white/10 flex justify-between items-center bg-white/[0.01]">
              <div>
                <span className="text-[9px] uppercase tracking-[0.15em] text-[#D4AF37] font-bold font-mono">
                  Telemetry Expansion Deck / Combined Dynamic Dual Axis Chart
                </span>
                <h3 className="text-xl font-bold font-sans text-white uppercase flex items-center gap-2 mt-1">
                  {selectedGauge.gaugeName} Station Combined Chart
                </h3>
                <p className="text-xs text-[#D4AF37] mt-1 font-serif italic">
                  {selectedGauge.basin}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFullscreenChart(false)}
                className="p-2 bg-white/5 hover:bg-white/10 text-white/60 hover:text-white rounded-sm border border-white/10 transition cursor-pointer"
                title="Close Fullscreen View"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body with Large Responsive Combined Chart Container */}
            <div className="flex-1 p-6 overflow-hidden flex flex-col justify-center min-h-0 bg-[#0C0C0E]/50">
              <div className="w-full h-full min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 20, right: 10, left: -15, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255, 255, 255, 0.05)" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#a1a1aa" }} stroke="rgba(255, 255, 255, 0.1)" />
                    
                    {/* Left axis: Water Level */}
                    <YAxis
                      yAxisId="left"
                      domain={["auto", "auto"]}
                      tick={{ fontSize: 10, fill: "#a1a1aa" }}
                      stroke="rgba(212, 175, 55, 0.6)"
                      unit="m"
                    />

                    {/* Right axis: Rainfall */}
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, "auto"]}
                      tick={{ fontSize: 10, fill: "#60a5fa" }}
                      stroke="rgba(96, 165, 250, 0.6)"
                      unit="mm"
                    />

                    <ChartTooltip
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const data = payload[0].payload;
                          const wlValue = payload.find((p) => p.name === "Water Level")?.value;
                          const rainValue = payload.find((p) => p.name === "Rainfall")?.value;
                          return (
                            <div className="bg-[#111113] border border-white/10 text-[#E0E0E0] rounded-sm p-4 text-xs font-sans shadow-2xl shadow-black">
                              <p className="font-serif italic text-white border-b border-white/5 pb-1 mb-2">{data.fullDate}</p>
                              <div className="space-y-1.5 font-mono text-[12px]">
                                <p className="text-[#D4AF37]">
                                  Water Level: <span className="font-semibold text-white ml-1">{wlValue !== undefined ? Number(wlValue).toFixed(2) : "0.00"} m</span>
                                </p>
                                <p className="text-blue-400">
                                  Rainfall: <span className="font-semibold text-white ml-1">{rainValue !== undefined ? Number(rainValue).toFixed(1) : "0.0"} mm</span>
                                </p>
                              </div>
                            </div>
                          );
                        }
                        return null;
                      }}
                      cursor={{ stroke: "rgba(255, 255, 255, 0.2)", strokeWidth: 1.5, strokeDasharray: "2" }}
                    />
                    
                    <Legend 
                      verticalAlign="bottom" 
                      wrapperStyle={{ fontSize: "11px", marginTop: "15px" }} 
                      height={24}
                    />

                    {/* Plot thresholds directly if they exist */}
                    {alertVal !== null && (
                      <ReferenceLine
                        yAxisId="left"
                        y={alertVal}
                        stroke="#D4AF37"
                        strokeDasharray="4 4"
                        strokeWidth={1.5}
                        label={{ value: `Alert (${alertVal}m)`, fill: "#D4AF37", fontSize: 9, position: "top" }}
                        isFront={true}
                      />
                    )}
                    {minorVal !== null && (
                      <ReferenceLine
                        yAxisId="left"
                        y={minorVal}
                        stroke="rgb(249, 115, 22)"
                        strokeDasharray="4 4"
                        strokeWidth={1.5}
                        label={{ value: `Minor (${minorVal}m)`, fill: "rgb(249, 115, 22)", fontSize: 9, position: "top" }}
                        isFront={true}
                      />
                    )}
                    {majorVal !== null && (
                      <ReferenceLine
                        yAxisId="left"
                        y={majorVal}
                        stroke="rgb(239, 68, 68)"
                        strokeDasharray="4 4"
                        strokeWidth={1.5}
                        label={{ value: `Major (${majorVal}m)`, fill: "rgb(239, 68, 68)", fontSize: 9, position: "top" }}
                        isFront={true}
                      />
                    )}

                    {/* Bar Chart Series on Right Y-Axis */}
                    <Bar
                      yAxisId="right"
                      dataKey="Rainfall"
                      name="Rainfall"
                      fill="rgb(56, 189, 248)"
                      fillOpacity={0.8}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={30}
                    />

                    {/* Line Chart Series on Left Y-Axis */}
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="Water Level"
                      name="Water Level"
                      stroke="#D4AF37"
                      strokeWidth={3}
                      dot={{ r: 4, fill: "#D4AF37", strokeWidth: 0 }}
                      activeDot={{ r: 7, fill: "#ffffff", stroke: "#D4AF37", strokeWidth: 2 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-white/10 flex justify-between items-center bg-white/[0.01] shrink-0">
              <span className="text-[10px] font-mono text-white/30 uppercase">
                Basin Hierarchy: {selectedGauge.basin} • Lat/Lng: [{selectedGauge.coordinates[0].toFixed(5)}, {selectedGauge.coordinates[1].toFixed(5)}]
              </span>
              <button
                type="button"
                onClick={() => setFullscreenChart(false)}
                className="px-4 py-1.5 bg-[#D4AF37] hover:bg-[#b59223] text-black font-semibold text-[11px] rounded-sm transition cursor-pointer font-sans uppercase tracking-wider"
              >
                Close Analytical Overlay
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}

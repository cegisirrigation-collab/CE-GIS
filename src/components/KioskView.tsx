/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from "react";
import { Monitor, RefreshCw, AlertCircle, Play, Pause, Activity, MapPin } from "lucide-react";
import { UnifiedGauge, FloodStatus } from "../types";
import { getStatusStyle, formatFriendlyDate } from "../utils";
import MiniStationMap from "./MiniStationMap";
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
  Legend
} from "recharts";

// polar to cartesian helper for SVG gauge meter arcs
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

interface KioskViewProps {
  gauges: UnifiedGauge[];
  activeGaugeIndex: number;
  onSelectIndex: (index: number) => void;
  onToggleWorkstation: () => void;
  fetchTelemetry: () => Promise<void>;
  loading: boolean;
  lastUpdated: string;
}

export default function KioskView({
  gauges,
  activeGaugeIndex,
  onSelectIndex,
  onToggleWorkstation,
  fetchTelemetry,
  loading,
  lastUpdated
}: KioskViewProps) {
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [rotationInterval, setRotationInterval] = useState<number>(10); // in seconds
  const [secondsRemaining, setSecondsRemaining] = useState<number>(10);
  const [isDayMode, setIsDayMode] = useState<boolean>(true);

  // Auto-detect day/night profile
  useEffect(() => {
    const checkDayNight = () => {
      const currentHour = new Date().getHours();
      setIsDayMode(currentHour >= 6 && currentHour < 18);
    };
    checkDayNight();
    const interval = setInterval(checkDayNight, 60000);
    return () => clearInterval(interval);
  }, []);

  // Set up sliding rotation sequencer
  useEffect(() => {
    if (!isPlaying || gauges.length <= 1) {
      return;
    }

    setSecondsRemaining(rotationInterval);

    const timer = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          // Trigger next station rotation!
          onSelectIndex((activeGaugeIndex + 1) % gauges.length);
          return rotationInterval;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isPlaying, gauges, activeGaugeIndex, rotationInterval, onSelectIndex]);

  // Reset countdown if active station is manually switched or interval changed
  useEffect(() => {
    setSecondsRemaining(rotationInterval);
  }, [activeGaugeIndex, rotationInterval]);

  // Current active gauge values
  const activeGauge = gauges[activeGaugeIndex] || gauges[0] || null;

  // Chart timeline preprocessing
  const chartData = useMemo(() => {
    if (!activeGauge) return [];
    
    // Sort chronological: oldest to newest
    const rawHistory = [...activeGauge.history].sort((a, b) => a.CreationDate - b.CreationDate);
    
    // Lock to 4-day analysis window
    if (rawHistory.length > 0) {
      const lastStamp = rawHistory[rawHistory.length - 1].CreationDate;
      const fourDaysAgo = lastStamp - 4 * 24 * 60 * 60 * 1000;
      const filtered = rawHistory.filter((r) => r.CreationDate >= fourDaysAgo);
      if (filtered.length >= 5) {
        return filtered.map((r) => ({
          timestamp: r.CreationDate,
          timeLabel: formatFriendlyDate(r.CreationDate).split(", ")[1] || "",
          fullDate: formatFriendlyDate(r.CreationDate),
          "Water Level": r.water_level,
          "Rainfall": r.rain_fall || 0
        }));
      }
    }

    return rawHistory.map((r) => ({
      timestamp: r.CreationDate,
      timeLabel: formatFriendlyDate(r.CreationDate).split(", ")[1],
      fullDate: formatFriendlyDate(r.CreationDate),
      "Water Level": r.water_level,
      "Rainfall": r.rain_fall || 0
    }));
  }, [activeGauge]);

  // Check 24-Hour Precipitation
  const rain24HValue = useMemo(() => {
    if (!activeGauge) return 0;
    const latestTime = activeGauge.latestReading.CreationDate || Date.now();
    const cutoff = latestTime - 24 * 60 * 60 * 1000;
    let sum = 0;
    for (const record of activeGauge.history) {
      if (record.CreationDate > cutoff && record.CreationDate <= latestTime) {
        if (record.rain_fall !== null && record.rain_fall >= 0) {
          sum += record.rain_fall;
        }
      }
    }
    return sum;
  }, [activeGauge]);

  if (!activeGauge) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-[#0C0C0E] text-white">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-[#D4AF37] mb-4" />
        <p className="font-serif italic text-lg text-white/80">No gauging stations found. Aligning databases...</p>
      </div>
    );
  }

  const latest = activeGauge.latestReading;
  const waterLevel = latest.water_level ?? 0;
  const alertVal = latest.alertpull;
  const minorVal = latest.minorpull;
  const majorVal = latest.majorpull;

  const hasGaugeThresholds = alertVal !== null && minorVal !== null && majorVal !== null;

  // Gauge scale limits
  const maxThreshold = Math.max(alertVal || 0, minorVal || 0, majorVal || 0, waterLevel, 4);
  const maxScale = maxThreshold || 10;

  // Trend detection
  let trendDirection = "Stable";
  const sortedHistory = [...activeGauge.history].sort((a, b) => a.CreationDate - b.CreationDate);
  if (sortedHistory.length > 1) {
    const currentWL = latest.water_level ?? 0;
    const prevWL = sortedHistory[sortedHistory.length - 2].water_level ?? 0;
    if (currentWL > prevWL) trendDirection = "Raising";
    else if (currentWL < prevWL) trendDirection = "Reducing";
  }

  // Blinking alert styles
  const isMajor = activeGauge.status === FloodStatus.MAJOR;
  const isMinor = activeGauge.status === FloodStatus.MINOR;
  const isAlert = activeGauge.status === FloodStatus.ALERT;

  let levelColorClass = "text-emerald-400";
  let borderGlowClass = "border-[#10b981]/30 shadow-[#10b981]/20";
  if (!hasGaugeThresholds) {
    levelColorClass = "text-gray-400";
    borderGlowClass = "border-white/10 shadow-transparent";
  } else if (isMajor) {
    levelColorClass = "text-[#ff1744] animate-pulse";
    borderGlowClass = "border-[#ff1744]/60 shadow-[#ff1744]/35";
  } else if (isMinor) {
    levelColorClass = "text-orange-400";
    borderGlowClass = "border-orange-500/40 shadow-orange-500/25";
  } else if (isAlert) {
    levelColorClass = "text-[#ffd400]";
    borderGlowClass = "border-[#ffd400]/40 shadow-[#ffd400]/25";
  }

  // Speedometer mathematics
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

  const pNormal = polarToCartesian(cx, cy, arcRadius - 40, (-90 + angAlert) / 2);
  const pAlert  = polarToCartesian(cx, cy, arcRadius - 40, (angAlert + angMinor) / 2);
  const pMinor  = polarToCartesian(cx, cy, arcRadius - 40, (angMinor + angMajor) / 2);
  const pMajor  = polarToCartesian(cx, cy, arcRadius - 40, (angMajor + 90) / 2);

  const lineAlert = polarToCartesian(cx, cy, arcRadius + 18, angAlert);
  const lineMinor = polarToCartesian(cx, cy, arcRadius + 18, angMinor);
  const lineMajor = polarToCartesian(cx, cy, arcRadius + 18, angMajor);

  return (
    <div className={`fixed inset-0 min-h-screen w-full flex flex-col overflow-hidden font-sans select-none transition-all duration-700 ${
      isDayMode 
        ? "bg-gradient-to-b from-[#e4e9f0] to-[#bcc5cf] text-black" 
        : "bg-radial-at-center from-[#07356d] to-[#010814] text-white"
    }`}>
      
      {/* Dynamic Keyframes for outdoor wall */}
      <style>{`
        @keyframes customGlow {
          0%, 100% { filter: drop-shadow(0 0 5px rgba(17, 223, 255, 0.4)); opacity: 1; }
          50% { filter: drop-shadow(0 0 15px rgba(17, 223, 255, 0.7)); opacity: 0.8; }
        }
        .glow-active {
          animation: customGlow 2.5s infinite;
        }
      `}</style>
      
      {/* ================= HEADER RIBBON ================= */}
      <header className={`h-[14vh] shrink-0 border-b-4 flex items-center justify-between px-8 relative gap-4 ${
        isDayMode
          ? "bg-gradient-to-r from-[#003cd1] to-[#000c8a] border-[#00bfff]"
          : "bg-gradient-to-r from-[#031329] to-[#0a3a73] border-[#00bfff]"
      }`}>
        <div className="flex items-center gap-4">
          <div className="text-white text-4xl sm:text-5xl animate-pulse">
            <Activity className="w-12 h-12 text-white" />
          </div>
          <div>
            {/* Massive Basin Title */}
            <h1 className="text-white uppercase tracking-wider font-extrabold text-3xl sm:text-5xl md:text-6xl text-shadow-md">
              {activeGauge.basin}
            </h1>
            <p className="text-white/60 text-[10px] uppercase font-mono tracking-widest mt-0.5">
              Outdoor Public Broadcaster • Automated Network Mappings
            </p>
          </div>
        </div>

        {/* Live Status and Synchronized Update Time */}
        <div className="flex items-center gap-6">
          <div className="flex flex-col text-right">
            <div className="text-[10px] text-white/50 uppercase tracking-widest font-mono font-bold">ARC SURVEYS SYNC</div>
            <div className="text-white font-mono text-xl sm:text-2xl font-black text-yellow-400">
              {lastUpdated || "CONNECTED"}
            </div>
          </div>
          <div className="w-[1.5px] h-10 bg-white/20 hidden sm:block"></div>
          
          {/* Main Toggle back to Workstation Desktop */}
          <button
            onClick={onToggleWorkstation}
            className="flex items-center gap-2 px-4 py-2 hover:scale-[1.02] active:scale-[0.98] bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-sm text-xs font-black uppercase tracking-wider transition cursor-pointer shadow-lg"
          >
            <Monitor className="w-4 h-4 text-[#D4AF37]" />
            Switch View
          </button>
        </div>
      </header>

      {/* ================= PRIMARY SCREEN FRAME CONTAINER ================= */}
      <main className="flex-1 p-5 flex flex-col justify-center min-h-0">
        
        {/* The Card - replicating user CSS exactly */}
        <div className={`w-full h-full rounded-3xl border-4 flex flex-col p-6 shadow-2xl transition-all duration-500 overflow-hidden ${
          isDayMode
            ? "bg-white border-[#005bc4] text-black"
            : "bg-gradient-to-b from-[#051b39] to-[#021123] border-[#1f8fff] text-white"
        }`}>
          
          {/* Station Selector auto-rotation title */}
          <div className="flex flex-wrap items-center justify-between border-b pb-3 border-white/10 mb-3 shrink-0">
            <div>
              {/* Giant Station Name */}
              <h2 className={`text-4xl sm:text-6xl font-black uppercase tracking-tight leading-none ${levelColorClass}`}>
                {activeGauge.gaugeName}
              </h2>
              {/* Optional sub-label for specific stations */}
              {activeGauge.gaugeName.toLowerCase().includes("kalawellawa") && (
                <p className="text-xl sm:text-2xl uppercase tracking-widest font-extrabold text-white/55 mt-1">
                  Millakanda Section
                </p>
              )}
            </div>

            {/* Slide Cycle controller panel */}
            <div className="flex items-center gap-4 bg-black/35 backdrop-blur-md rounded-lg p-2.5 border border-white/10">
              <span className="text-[10px] font-mono tracking-widest font-bold uppercase text-white/50">Loop:</span>
              <div className="flex gap-1">
                {[5, 10, 15, 30].map((t) => (
                  <button
                    key={t}
                    onClick={() => setRotationInterval(t)}
                    type="button"
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold transition cursor-pointer ${
                      rotationInterval === t
                        ? "bg-[#D4AF37] text-black font-black"
                        : "text-white/40 hover:text-white"
                    }`}
                  >
                    {t}s
                  </button>
                ))}
              </div>
              <button
                onClick={() => setIsPlaying(!isPlaying)}
                type="button"
                className="p-1 px-2 border border-white/10 rounded hover:bg-white/5 transition flex items-center text-[10px] uppercase font-bold tracking-wider cursor-pointer"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5 text-red-400 mr-1" /> : <Play className="w-3.5 h-3.5 text-emerald-400 mr-1" />}
                {isPlaying ? `${secondsRemaining}s` : "Paused"}
              </button>
            </div>
          </div>

          {/* ================= THREE COMPONENT SPLIT LAYOUT ================= */}
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-0 overflow-hidden py-1">
            
            {/* COLUMN 1: SPEEDOMETER & WATER STATUS (width: 32%) */}
            <div className="lg:col-span-4 flex flex-col justify-between items-center bg-black/25 rounded-2xl border border-white/5 p-4 min-h-0">
              
              {/* Speedometer SVG block */}
              <div className="relative w-full aspect-[2/1] overflow-hidden max-w-[340px] flex justify-center items-center">
                <svg className="w-full h-full" viewBox="0 0 540 270">
                  {/* Gauge Arc Tracks */}
                  <path d={describeArc(cx, cy, arcRadius, -90, angAlert)} fill="none" stroke={hasGaugeThresholds ? 'rgba(0, 230, 118, 0.85)' : '#4a5568'} strokeWidth="50" />
                  <path d={describeArc(cx, cy, arcRadius, angAlert, angMinor)} fill="none" stroke={hasGaugeThresholds ? 'rgba(255, 212, 0, 0.85)' : '#4a5568'} strokeWidth="50" />
                  <path d={describeArc(cx, cy, arcRadius, angMinor, angMajor)} fill="none" stroke={hasGaugeThresholds ? 'rgba(255, 145, 0, 0.85)' : '#4a5568'} strokeWidth="50" />
                  <path d={describeArc(cx, cy, arcRadius, angMajor, 90)} fill="none" stroke={hasGaugeThresholds ? 'rgba(255, 23, 68, 0.85)' : '#4a5568'} strokeWidth="50" />

                  {/* Threshold Tick lines & labels */}
                  {hasGaugeThresholds && alertVal && (
                    <>
                      <line x1={cx} y1={cy} x2={lineAlert.x} y2={lineAlert.y} stroke="#000" strokeWidth="1.5" strokeDasharray="3,3"/>
                      <rect x={lineAlert.x - 22} y={lineAlert.y - 12} width="44" height="18" rx="4" fill="rgba(0,0,0,0.75)" stroke="#ffd400" strokeWidth="0.5"/>
                      <text x={lineAlert.x} y={lineAlert.y - 2} className="text-[11px] font-sans font-black fill-[#ffd400]" textAnchor="middle" dominantBaseline="middle">{alertVal.toFixed(1)}</text>
                    </>
                  )}
                  {hasGaugeThresholds && minorVal && (
                    <>
                      <line x1={cx} y1={cy} x2={lineMinor.x} y2={lineMinor.y} stroke="#000" strokeWidth="1.5" strokeDasharray="3,3"/>
                      <rect x={lineMinor.x - 22} y={lineMinor.y - 12} width="44" height="18" rx="4" fill="rgba(0,0,0,0.75)" stroke="rgb(251, 146, 60)" strokeWidth="0.5"/>
                      <text x={lineMinor.x} y={lineMinor.y - 2} className="text-[11px] font-sans font-black fill-orange-400" textAnchor="middle" dominantBaseline="middle">{minorVal.toFixed(1)}</text>
                    </>
                  )}
                  {hasGaugeThresholds && majorVal && (
                    <>
                      <line x1={cx} y1={cy} x2={lineMajor.x} y2={lineMajor.y} stroke="#000" strokeWidth="1.5" strokeDasharray="3,3"/>
                      <rect x={lineMajor.x - 22} y={lineMajor.y - 12} width="44" height="18" rx="4" fill="rgba(0,0,0,0.75)" stroke="rgb(248, 113, 113)" strokeWidth="0.5"/>
                      <text x={lineMajor.x} y={lineMajor.y - 2} className="text-[11px] font-sans font-black fill-red-400" textAnchor="middle" dominantBaseline="middle">{majorVal.toFixed(1)}</text>
                    </>
                  )}

                  {/* Overlaid category texts */}
                  <text x={pNormal.x} y={pNormal.y} className="text-[12px] font-extrabold fill-black/60 font-sans" textAnchor="middle" dominantBaseline="middle">{hasGaugeThresholds ? 'NORMAL' : 'N/A'}</text>
                  <text x={pAlert.x} y={pAlert.y} className="text-[12px] font-extrabold fill-black/60 font-sans" textAnchor="middle" dominantBaseline="middle">{hasGaugeThresholds ? 'ALERT' : 'N/A'}</text>
                  <text x={pMinor.x} y={pMinor.y} className="text-[12px] font-extrabold fill-black/60 font-sans" textAnchor="middle" dominantBaseline="middle">{hasGaugeThresholds ? 'MINOR' : 'N/A'}</text>
                  <text x={pMajor.x} y={pMajor.y} className="text-[12px] font-extrabold fill-white/80 font-sans" textAnchor="middle" dominantBaseline="middle">{hasGaugeThresholds ? 'MAJOR' : 'N/A'}</text>

                  {/* Rotating Needle */}
                  <line 
                    x1={cx} 
                    y1={cy} 
                    x2={cx} 
                    y2="60" 
                    stroke={isDayMode ? "#000000" : "#ff1744"} 
                    strokeWidth="8" 
                    strokeLinecap="round"
                    style={{
                      transform: `rotate(${needleAngle}deg)`,
                      transformOrigin: '270px 250px',
                      transition: 'transform 0.8s cubic-bezier(0.175, 0.885, 0.32, 1.15)',
                    }}
                  />
                  <circle cx={cx} cy={cy} r="12" fill="#111827" stroke="#ffffff" strokeWidth="2"/>
                </svg>
              </div>

              {/* Water status container */}
              <div className="w-full text-center mt-2">
                <div className="flex items-center gap-2 justify-center">
                  <span className={`text-[11px] uppercase tracking-wider font-extrabold ${isDayMode ? "text-blue-800" : "text-[#00bfff]"}`}>
                    Water Level Status
                  </span>
                  
                  {trendDirection === "Raising" ? (
                    <span className="px-2 py-0.5 rounded bg-red-600 text-white font-extrabold text-[10px] uppercase tracking-wider animate-pulse flex items-center">
                      ▲ Raising
                    </span>
                  ) : trendDirection === "Reducing" ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-500 text-black font-extrabold text-[10px] uppercase tracking-wider flex items-center">
                      ▼ Reducing
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-white/10 text-white/60 font-bold text-[10px] uppercase tracking-wider flex items-center">
                      ■ Stable
                    </span>
                  )}
                </div>

                {/* Massive Level Numbers and Unit */}
                <p className={`text-6xl sm:text-7xl md:text-8xl font-black tracking-tighter leading-none mt-2 ${levelColorClass}`}>
                  {hasGaugeThresholds ? `${waterLevel.toFixed(2)}` : "N/G"}
                  {hasGaugeThresholds && (
                    <span className="text-xl sm:text-2xl font-serif italic text-white/50 ml-1.5 font-normal">
                      {latest.alertpull ? "m" : ""}
                    </span>
                  )}
                </p>
                <div className="text-[9px] uppercase tracking-widest text-white/30 font-mono mt-2">
                  Live Water Column Metrics
                </div>
              </div>
            </div>

            {/* COLUMN 2: THE ADDED SMALL MAP VIEW (width: 28%) */}
            <div className={`lg:col-span-3 flex flex-col justify-between bg-black/25 rounded-2xl border border-white/5 overflow-hidden min-h-0`}>
              {/* Header and indicator */}
              <div className="bg-black/40 border-b border-white/5 py-3 px-4 flex justify-between items-center shrink-0">
                <span className="text-[10px] uppercase tracking-wider font-bold text-[#D4AF37] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#D4AF37]" />
                  GEO-SPATIAL MAP PORT
                </span>
                <span className="text-[8px] font-mono uppercase bg-white/5 px-1.5 py-0.5 rounded text-white/40">
                  GIS Live
                </span>
              </div>

              {/* Map Container widget centering current gauge coords */}
              <div className="flex-1 w-full min-h-[180px] relative">
                <MiniStationMap gauge={activeGauge} />
              </div>

              {/* Geo Info Footer inside card */}
              <div className="bg-black/25 py-2 px-3 border-t border-white/5 text-[10px] font-mono text-white/50 flex flex-col shrink-0">
                <div className="flex justify-between">
                  <span>GPS LAT:</span>
                  <span className="text-[#D4AF37] font-semibold">{activeGauge.coordinates[0].toFixed(5)}</span>
                </div>
                <div className="flex justify-between mt-1">
                  <span>GPS LNG:</span>
                  <span className="text-[#D4AF37] font-semibold">{activeGauge.coordinates[1].toFixed(5)}</span>
                </div>
              </div>
            </div>

            {/* COLUMN 3: COMBINED GRAPH & PRECIPITATION (width: 40%) */}
            <div className="lg:col-span-5 flex flex-col justify-between min-h-0 gap-4">
              
              {/* Curved double-axis graph holding Rainfall and Water Level in One Graph */}
              <div className="flex-1 bg-black/25 rounded-2xl border border-white/5 p-4 flex flex-col min-h-0">
                <div className="flex justify-between items-center border-b border-white/5 pb-2 mb-3 shrink-0">
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#11dfff] flex items-center gap-1.5">
                      Combined Hydrology Timeline
                    </span>
                    <span className="text-[8px] text-white/40 font-serif italic mt-0.5">
                      Water Level (Left y-axis) vs Precipitation Rates (Right y-axis)
                    </span>
                  </div>
                  <span className="text-[8px] font-mono font-bold text-emerald-400 bg-emerald-900/20 px-2 py-0.5 border border-emerald-900/40 rounded uppercase">
                    Combined
                  </span>
                </div>

                {/* React Recharts Dual-axis display */}
                <div className="flex-1 w-full min-h-[140px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData} margin={{ top: 10, right: -5, left: -25, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis dataKey="timeLabel" tick={{ fontSize: 9, fill: "#e0e0e0" }} stroke="rgba(255,255,255,0.08)" />
                      
                      {/* Left Y Axis: Water level in meters */}
                      <YAxis
                        yAxisId="left"
                        domain={["auto", "auto"]}
                        tick={{ fontSize: 9, fill: "#11dfff" }}
                        stroke="rgba(17, 223, 255, 0.4)"
                        unit="m"
                      />

                      {/* Right Y Axis: Precipitation in mm */}
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        domain={[0, "auto"]}
                        tick={{ fontSize: 9, fill: "#ffd400" }}
                        stroke="rgba(255, 212, 0, 0.4)"
                        unit="mm"
                      />

                      <ChartTooltip
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const data = payload[0].payload;
                            const wlVal = payload.find((p) => p.name === "Water Level")?.value;
                            const rainVal = payload.find((p) => p.name === "Rainfall")?.value;
                            return (
                              <div className="bg-[#051b39] border border-[#1f8fff] text-[#e0e0e0] rounded p-2.5 text-xs font-sans shadow-lg">
                                <p className="font-bold border-b border-white/5 pb-1 mb-1 font-serif italic">{data.fullDate}</p>
                                <p className="text-[#11dfff] font-mono">Water: {wlVal !== undefined ? Number(wlVal).toFixed(2) : "0.00"}m</p>
                                <p className="text-[#ffd400] font-mono">Rain: {rainVal !== undefined ? Number(rainVal).toFixed(1) : "0.0"}mm</p>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />

                      {/* Plot thresholds directly */}
                      {hasGaugeThresholds && alertVal && (
                        <ReferenceLine yAxisId="left" y={alertVal} stroke="#ffd400" strokeDasharray="3 3" />
                      )}
                      {hasGaugeThresholds && minorVal && (
                        <ReferenceLine yAxisId="left" y={minorVal} stroke="rgb(251, 146, 60)" strokeDasharray="3 3" />
                      )}
                      {hasGaugeThresholds && majorVal && (
                        <ReferenceLine yAxisId="left" y={majorVal} stroke="rgb(248, 113, 113)" strokeDasharray="3 3" />
                      )}

                      {/* Hourly Rain Column Bars on Right axis */}
                      <Bar yAxisId="right" dataKey="Rainfall" name="Rainfall" fill="#ffd400" fillOpacity={0.85} radius={[2, 2, 0, 0]} maxBarSize={14} />

                      {/* Water Level curves on Left axis */}
                      <Line yAxisId="left" type="monotone" dataKey="Water Level" name="Water Level" stroke="#11dfff" strokeWidth={3.5} dot={{ r: 2.5, fill: "#ffffff", stroke: "#11dfff" }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Two Horizontal rainfall panels */}
              <div className="grid grid-cols-2 gap-4 shrink-0 h-[15vh]">
                
                {/* 1. Hourly Precipitation */}
                <div className="bg-black/25 rounded-2xl border border-white/5 p-3 flex justify-between items-center">
                  <div className="flex flex-col select-none">
                    <span className={`font-black uppercase text-xs tracking-wider ${isDayMode ? "text-blue-800" : "text-[#11dfff]"}`}>
                      Rainfall
                    </span>
                    <span className="text-[9px] uppercase tracking-wide text-white/55 font-semibold">
                      Hourly Intensity
                    </span>
                  </div>
                  
                  <div className="text-right">
                    <p className={`text-4xl sm:text-5xl font-black tracking-tighter ${isDayMode ? "text-black" : "text-[#11dfff]"}`}>
                      {latest.rain_fall !== null && latest.rain_fall >= 0 ? latest.rain_fall.toFixed(1) : "0.0"}
                      <span className="text-xs font-bold text-white/45 ml-1">mm</span>
                    </p>
                  </div>
                </div>

                {/* 2. 24-Hours Precipitation */}
                <div className="bg-black/25 rounded-2xl border border-white/5 p-3 flex justify-between items-center">
                  <div className="flex flex-col select-none">
                    <span className={`font-black uppercase text-xs tracking-wider ${isDayMode ? "text-blue-800" : "text-[#11dfff]"}`}>
                      Rainfall
                    </span>
                    <span className="text-[9px] uppercase tracking-wide text-white/55 font-semibold">
                      Last 24 Hours
                    </span>
                  </div>

                  <div className="text-right">
                    <p className={`text-4xl sm:text-5xl font-black tracking-tighter ${isDayMode ? "text-black" : "text-[#11dfff]"}`}>
                      {rain24HValue.toFixed(1)}
                      <span className="text-xs font-bold text-white/45 ml-1">mm</span>
                    </p>
                  </div>
                </div>

              </div>

            </div>

          </div>

        </div>

      </main>

      {/* Broadcast ticker footer bar */}
      <footer className="h-[3vh] shrink-0 bg-black/90 flex items-center justify-between px-6 text-[10px] font-mono text-[#00bfff]/70 z-10 border-t border-white/10 uppercase">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block animate-ping" />
          SYSTEM LIVE TELEMETRY FLOW ACTIVE
        </span>
        <span>
          Cycled {activeGaugeIndex + 1} of {gauges.length} Active Stations
        </span>
      </footer>

    </div>
  );
}

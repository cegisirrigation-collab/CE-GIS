/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from "react";
import { 
  Droplet, 
  MapPin, 
  RefreshCw, 
  AlertCircle, 
  Layers, 
  ShieldCheck,
  TrendingUp,
  Activity,
  Monitor,
  Play,
  Pause
} from "lucide-react";
import { motion } from "motion/react";
import { ArcGISFeature, UnifiedGauge, FloodStatus } from "./types";
import { processArcGISData } from "./utils";
import MapContainer from "./components/MapContainer";
import GaugeStats from "./components/GaugeStats";
import GaugeDetail from "./components/GaugeDetail";
import KioskView from "./components/KioskView";

export default function App() {
  const [gauges, setGauges] = useState<UnifiedGauge[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedGauge, setSelectedGauge] = useState<UnifiedGauge | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  // Search & Filter state passed to listings sidebar
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedBasin, setSelectedBasin] = useState<string>("ALL");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");

  // Outdoor Video Wall / Auto-Rotation states
  const [isKioskMode, setIsKioskMode] = useState<boolean>(true); // DEFAULT to true so it auto runs on startup!
  const [activeGaugeIndex, setActiveGaugeIndex] = useState<number>(0);
  const [videoWallMode, setVideoWallMode] = useState<boolean>(false);
  const [rotationInterval, setRotationInterval] = useState<number>(10); // in seconds
  const [secondsRemaining, setSecondsRemaining] = useState<number>(10);

  // Synchronize chosen gauge with active loop index
  useEffect(() => {
    if (gauges.length > 0 && selectedGauge) {
      const idx = gauges.findIndex((g) => g.gaugeName === selectedGauge.gaugeName && g.basin === selectedGauge.basin);
      if (idx !== -1 && idx !== activeGaugeIndex) {
        setActiveGaugeIndex(idx);
      }
    }
  }, [selectedGauge, gauges]);

  useEffect(() => {
    if (gauges.length > 0) {
      const currentAtIdx = gauges[activeGaugeIndex];
      if (currentAtIdx && (!selectedGauge || selectedGauge.gaugeName !== currentAtIdx.gaugeName)) {
        setSelectedGauge(currentAtIdx);
      }
    }
  }, [activeGaugeIndex, gauges]);

  // Compute filtered gauges on parent level for synchronized rotation
  const filteredGauges = useMemo(() => {
    return gauges.filter((g) => {
      const matchSearch = g.gaugeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        g.basin.toLowerCase().includes(searchTerm.toLowerCase());
      const matchBasin = selectedBasin === "ALL" || g.basin === selectedBasin;
      const matchStatus = selectedStatus === "ALL" || g.status === selectedStatus;
      return matchSearch && matchBasin && matchStatus;
    });
  }, [gauges, searchTerm, selectedBasin, selectedStatus]);

  // Video Wall Auto-rotation sequence
  useEffect(() => {
    if (!videoWallMode || filteredGauges.length <= 1) {
      return;
    }

    setSecondsRemaining(rotationInterval);

    const intervalId = setInterval(() => {
      setSecondsRemaining((currentRemaining) => {
        if (currentRemaining <= 1) {
          // Time to trigger next rotation
          setSelectedGauge((currentSelected) => {
            if (!currentSelected) return filteredGauges[0];
            const currentIndex = filteredGauges.findIndex(
              (g) => g.gaugeName === currentSelected.gaugeName && g.basin === currentSelected.basin
            );
            if (currentIndex === -1) return filteredGauges[0];
            const nextIndex = (currentIndex + 1) % filteredGauges.length;
            return filteredGauges[nextIndex];
          });
          return rotationInterval;
        }
        return currentRemaining - 1;
      });
    }, 1000);

    return () => clearInterval(intervalId);
  }, [videoWallMode, filteredGauges, rotationInterval]);

  // Reset sequence countdown if the selected gauge changes
  useEffect(() => {
    if (videoWallMode) {
      setSecondsRemaining(rotationInterval);
    }
  }, [selectedGauge, videoWallMode, rotationInterval]);

  // Automated background refresh cycle every 3 minutes for live wall telemetry
  useEffect(() => {
    const backupSync = setInterval(() => {
      fetchTelemetry();
    }, 3 * 60 * 1000);
    return () => clearInterval(backupSync);
  }, []);

  // Fetch ArcGIS Telemetry Layer
  const fetchTelemetry = async () => {
    try {
      setLoading(true);
      setError(null);

      // Query ArcGIS REST Feature Server ordered by CreationDate descending to ensure current data
      const url =
        "https://services3.arcgis.com/J7ZFXmR8rSmQ3FGf/arcgis/rest/services/survey123_72977f4e45c2412f8bc7bcd5d9db0c7a_stakeholder/FeatureServer/0/query?where=1%3D1&outFields=*&f=json&orderByFields=CreationDate+DESC";

      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`ArcGIS FeatureServer service responded with status: ${res.status}`);
      }

      const json = await res.json();
      if (json.error) {
        throw new Error(json.error.message || "Failed parsing ArcGIS response payload");
      }

      const rawFeatures: ArcGISFeature[] = json.features || [];
      const transformedGauges = processArcGISData(rawFeatures);
      
      setGauges(transformedGauges);
      
      // Auto-preselect gauge with highest alert threat to make dashboard immediate
      if (transformedGauges.length > 0) {
        const sortedBySeverity = [...transformedGauges].sort((a, b) => {
          const severityMap = {
            [FloodStatus.MAJOR]: 4,
            [FloodStatus.MINOR]: 3,
            [FloodStatus.ALERT]: 2,
            [FloodStatus.NORMAL]: 1,
            [FloodStatus.UNKNOWN]: 0,
          };
          return severityMap[b.status] - severityMap[a.status];
        });
        
        setSelectedGauge(sortedBySeverity[0]);
      }

      setLastUpdated(new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    } catch (err: any) {
      console.error(err);
      setError(err?.message || "An unexpected error occurred while loading spatial gauge indices.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTelemetry();
  }, []);

  if (isKioskMode && gauges.length > 0) {
    return (
      <KioskView
        gauges={gauges}
        activeGaugeIndex={activeGaugeIndex}
        onSelectIndex={(index) => setActiveGaugeIndex(index)}
        onToggleWorkstation={() => setIsKioskMode(false)}
        fetchTelemetry={fetchTelemetry}
        loading={loading}
        lastUpdated={lastUpdated}
      />
    );
  }

  return (
    <div className="flex flex-col h-screen w-full bg-[#0C0C0E] text-[#E0E0E0] overflow-hidden font-sans">
      {/* 2. Brand Master Header */}
      <header className="px-6 py-5 flex flex-col md:flex-row justify-between items-center border-b border-white/10 shrink-0 gap-4 bg-[#0C0C0E]/95 backdrop-blur-sm">
        <div className="flex items-center gap-4">
          <div className="h-10 w-10 bg-white/[0.05] border border-white/15 rounded-sm flex items-center justify-center text-[#D4AF37] shadow-[0_0_15px_rgba(212,175,55,0.15)]">
            <Activity className="w-5.5 h-5.5" />
          </div>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="font-serif italic text-2xl md:text-3xl text-[#D4AF37] leading-none">
                Spatial Hydro Insights
              </h1>
              <span className="hidden sm:inline px-2.5 py-0.5 rounded-sm text-[8px] tracking-wider uppercase bg-white/5 text-[#D4AF37] font-semibold border border-white/10 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
                Live Network
              </span>
            </div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-white/50 mt-1.5">
              ArcGIS Feature Server • River Gauging and Threat Modeling Dashboard
            </p>
          </div>
        </div>

        {/* Sync Controls */}
        <div className="flex items-center gap-6">
          <button
            onClick={() => setIsKioskMode(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#D4AF37]/10 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/35 text-[#D4AF37] text-xs font-bold uppercase tracking-wider rounded-sm shadow-md transition cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
          >
            <Monitor className="w-4 h-4 animate-pulse mr-1" />
            Launch Kiosk
          </button>
          <div className="h-8 w-[1px] bg-white/10 hidden sm:block"></div>
          {lastUpdated && (
            <div className="flex flex-col text-right">
              <span className="text-[10px] uppercase tracking-widest text-white/40">Last Update</span>
              <span className="text-sm font-mono text-white/90">{lastUpdated}</span>
            </div>
          )}
          <div className="h-8 w-[1px] bg-white/20 hidden sm:block"></div>
          <button
            id="refresh-data-btn"
            onClick={fetchTelemetry}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 disabled:opacity-50 text-xs font-semibold text-[#E0E0E0] rounded-sm border border-white/10 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Feed
          </button>
        </div>
      </header>

      {/* 3. Primary Dashboard Layout Block */}
      <main className="flex-1 overflow-hidden min-h-0 bg-[#0C0C0E] flex flex-col">
        {loading && gauges.length === 0 ? (
          <div className="h-full w-full flex flex-col items-center justify-center bg-[#0C0C0E]">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-[#D4AF37] mb-4" />
            <p className="text-sm font-medium text-white/80 font-serif italic text-lg">
              Querying active telemetry variables from ArcGIS FeatureServer...
            </p>
            <p className="text-[10px] uppercase tracking-[0.15em] text-white/40 mt-2">
              Establishing spatial point mappings for major river basins
            </p>
          </div>
        ) : error && gauges.length === 0 ? (
          <div className="h-full w-full flex flex-col items-center justify-center bg-[#0C0C0E] p-6 text-center">
            <div className="h-16 w-16 bg-white/[0.02] border border-red-500/30 rounded-sm flex items-center justify-center text-red-400 mb-4 shadow-[0_0_15px_rgba(239,68,68,0.1)]">
              <AlertCircle className="w-8 h-8" />
            </div>
            <h3 className="font-serif italic text-xl text-white">Connection Interrupted</h3>
            <p className="text-xs text-white/60 max-w-sm mt-2 leading-relaxed">
              {error}
            </p>
            <button
              id="retry-fetch-btn"
              onClick={fetchTelemetry}
              className="mt-6 px-5 py-2.5 bg-white/5 hover:bg-white/10 text-xs uppercase tracking-wider font-semibold border border-white/15 text-[#D4AF37] rounded-sm shadow-md transition cursor-pointer"
            >
              Retry Database Handshake
            </button>
          </div>
        ) : (
          <>
            {/* Video Wall Broadcast Utility Bar */}
            <div className="bg-[#111113] border-b border-white/10 px-6 py-3.5 flex flex-col md:flex-row items-center justify-between gap-4 font-sans shrink-0 z-10 shadow-[0_4px_20px_rgba(0,0,0,0.3)]">
              {/* Left Column: transmission state */}
              <div className="flex items-center gap-3">
                <div className={`h-8 w-8 rounded-sm border flex items-center justify-center transition-all ${
                  videoWallMode 
                    ? "bg-amber-950/40 border-amber-500/50 text-[#D4AF37] shadow-[0_0_12px_rgba(212,175,55,0.15)] animate-pulse" 
                    : "bg-white/5 border-white/10 text-white/40"
                }`}>
                  <Monitor className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-white">Outdoor Video Wall Broadcast</span>
                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded-sm text-[8px] font-bold uppercase tracking-wider ${
                      videoWallMode 
                        ? "bg-amber-950/50 text-[#D4AF37] border border-amber-900/50" 
                        : "bg-white/5 text-white/40 border border-white/10"
                    }`}>
                      {videoWallMode ? "LIVE AUTO-ROTATION ACTIVE" : "STANDBY"}
                    </span>
                  </div>
                  <p className="text-[10px] text-white/50 mt-0.5 font-mono">
                    {videoWallMode 
                      ? `Cycled ${filteredGauges.findIndex(g => g.gaugeName === selectedGauge?.gaugeName && g.basin === selectedGauge?.basin) + 1} of ${filteredGauges.length} stations • Flit sequence interval: ${rotationInterval} seconds`
                      : "Automatic station slide transitions are currently paused"
                    }
                  </p>
                </div>
              </div>

              {/* Right Column: Broadcast controller buttons */}
              <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                {/* Interval Picker */}
                <div className="flex items-center gap-2">
                  <span className="text-[9px] uppercase font-bold tracking-wider text-white/40 font-mono">Cycle Delay:</span>
                  <div className="flex items-center bg-[#0C0C0E] border border-white/10 rounded-sm p-0.5">
                    {[5, 10, 15, 30].map((sec) => (
                      <button
                        key={sec}
                        onClick={() => {
                          setRotationInterval(sec);
                          setSecondsRemaining(sec);
                        }}
                        className={`px-2 py-1 rounded-sm text-[9px] font-mono font-bold transition cursor-pointer ${
                          rotationInterval === sec
                            ? "bg-[#D4AF37] text-[#0C0C0E] border-0.5 border-[#D4AF37]/40"
                            : "text-white/40 hover:text-white hover:bg-white/5"
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>

                {/* Control state button */}
                <button
                  onClick={() => setVideoWallMode(prev => !prev)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-sm text-xs font-bold uppercase tracking-wider transition cursor-pointer border ${
                    videoWallMode
                      ? "bg-red-550/20 text-red-400 hover:bg-red-500/10 border-red-550/30"
                      : "bg-white/5 hover:bg-white/10 text-white border-white/15"
                  }`}
                >
                  {videoWallMode ? <Pause className="w-3.5 h-3.5 text-red-400 animate-pulse" /> : <Play className="w-3.5 h-3.5 text-[#D4AF37]" />}
                  {videoWallMode ? "Pause Loop" : "Start Live Loop"}
                </button>

                {/* Countdown visual feedback */}
                {videoWallMode && (
                  <div className="flex items-center gap-2.5 pl-2 border-l border-white/10">
                    <div className="flex flex-col text-right">
                      <span className="text-[8px] uppercase tracking-wider text-white/40 font-mono">Next Station</span>
                      <span className="text-xs font-mono font-bold text-[#D4AF37]">{secondsRemaining}s</span>
                    </div>
                    {/* Progress Bar indicator */}
                    <div className="w-14 h-1 bg-white/5 border border-white/10 rounded-sm overflow-hidden relative hidden sm:block">
                      <div 
                        className="h-full bg-[#D4AF37] transition-all duration-1000 ease-linear"
                        style={{ width: `${(secondsRemaining / rotationInterval) * 100}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: "easeOut" }}
              className="flex-1 flex flex-col lg:flex-row p-6 pt-4 gap-6 overflow-hidden"
            >
              {/* Left Sidebar (Gauges Directory with details, search & filters) */}
              <section className="w-full lg:w-[380px] flex-shrink-0 flex flex-col h-1/2 lg:h-full overflow-hidden">
                <GaugeStats
                  gauges={gauges}
                  selectedGauge={selectedGauge}
                  onSelectGauge={(g) => setSelectedGauge(g)}
                  searchTerm={searchTerm}
                  setSearchTerm={setSearchTerm}
                  selectedBasin={selectedBasin}
                  setSelectedBasin={setSelectedBasin}
                  selectedStatus={selectedStatus}
                  setSelectedStatus={setSelectedStatus}
                />
              </section>

              {/* Main Area (Interactive GIS Map and Detailed inspection logs stack) */}
              <section className="flex-1 flex flex-col h-1/2 lg:h-full gap-6 min-w-0">
                {/* Dynamic Interactive Leaflet GIS Map */}
                <div className="flex-1 min-h-[250px]">
                  <MapContainer
                    gauges={gauges}
                    selectedGauge={selectedGauge}
                    onSelectGauge={(g) => setSelectedGauge(g)}
                  />
                </div>

                {/* Inspector Details & Chronology Timeline graph */}
                <div className="h-[460px] flex-shrink-0 overflow-hidden">
                  <GaugeDetail
                    selectedGauge={selectedGauge}
                    onClearSelection={() => setSelectedGauge(null)}
                  />
                </div>
              </section>
            </motion.div>
          </>
        )}
      </main>
    </div>
  );
}

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from "react";
import { Search, Filter, Droplet, AlertTriangle, Layers, CloudRain } from "lucide-react";
import { UnifiedGauge, FloodStatus } from "../types";
import { getStatusStyle, countGaugesByStatus } from "../utils";

interface GaugeStatsProps {
  gauges: UnifiedGauge[];
  selectedGauge: UnifiedGauge | null;
  onSelectGauge: (gauge: UnifiedGauge) => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  selectedBasin: string;
  setSelectedBasin: (basin: string) => void;
  selectedStatus: string;
  setSelectedStatus: (status: string) => void;
}

export default function GaugeStats({
  gauges,
  selectedGauge,
  onSelectGauge,
  searchTerm,
  setSearchTerm,
  selectedBasin,
  setSelectedBasin,
  selectedStatus,
  setSelectedStatus,
}: GaugeStatsProps) {
  // Compute overall KPI summaries
  const stats = useMemo(() => countGaugesByStatus(gauges), [gauges]);

  // Extract unique active basins
  const uniqueBasins = useMemo(() => {
    const list = Array.from(new Set(gauges.map((g) => g.basin || "Unknown Basin")));
    return ["ALL", ...list.sort()];
  }, [gauges]);

  // Extract warning counters
  const totalWarnings = stats.alert + stats.minor + stats.major;

  // Filter gauges based on criteria
  const filteredGauges = useMemo(() => {
    return gauges.filter((g) => {
      const matchSearch = g.gaugeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        g.basin.toLowerCase().includes(searchTerm.toLowerCase());
      const matchBasin = selectedBasin === "ALL" || g.basin === selectedBasin;
      const matchStatus = selectedStatus === "ALL" || g.status === selectedStatus;
      return matchSearch && matchBasin && matchStatus;
    });
  }, [gauges, searchTerm, selectedBasin, selectedStatus]);

  // Dynamic styled helper for Status Pill within the list
  const getCustomPill = (status: FloodStatus) => {
    switch (status) {
      case FloodStatus.MAJOR:
        return "bg-red-950/50 text-red-400 border-red-900/60";
      case FloodStatus.MINOR:
        return "bg-orange-950/50 text-orange-400 border-orange-900/60";
      case FloodStatus.ALERT:
        return "bg-amber-950/50 text-[#D4AF37] border-amber-900/60";
      case FloodStatus.NORMAL:
        return "bg-emerald-950/50 text-emerald-400 border-emerald-900/60";
      case FloodStatus.UNKNOWN:
      default:
        return "bg-white/5 text-white/50 border-white/10";
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#111113] rounded-sm border border-white/10 shadow-lg overflow-hidden">
      {/* 1. Mini Metric Grid */}
      <div className="p-4 bg-transparent border-b border-white/10 grid grid-cols-3 gap-3">
        <div className="p-3 bg-white/[0.02] border border-white/5 rounded-sm flex flex-col justify-between">
          <div className="flex justify-between items-start text-white/50">
            <span className="text-[9px] uppercase tracking-wider font-bold">Total active</span>
            <Layers className="w-3 h-3 text-[#D4AF37]" />
          </div>
          <p className="text-xl font-serif text-white mt-1.5">{gauges.length}</p>
        </div>

        <div className="p-3 bg-white/[0.02] border border-white/5 rounded-sm flex flex-col justify-between">
          <div className="flex justify-between items-start text-red-400/80">
            <span className="text-[9px] uppercase tracking-wider font-bold">Warnings</span>
            <AlertTriangle className="w-3 h-3 text-red-500" />
          </div>
          <div className="flex items-baseline gap-1 mt-1.5">
            <p className="text-xl font-serif text-white">{totalWarnings}</p>
            {stats.major > 0 && (
              <span className="text-[8px] font-mono font-medium text-red-400 px-1 bg-red-950/50 border border-red-900/50 rounded-sm">
                {stats.major}C
              </span>
            )}
          </div>
        </div>

        <div className="p-3 bg-white/[0.02] border border-white/5 rounded-sm flex flex-col justify-between">
          <div className="flex justify-between items-start text-emerald-400/80">
            <span className="text-[9px] uppercase tracking-wider font-bold">Stable rate</span>
            <Droplet className="w-3 h-3 text-emerald-400" />
          </div>
          <p className="text-xl font-serif text-white mt-1.5">
            {gauges.length ? Math.round(((stats.normal + stats.unknown) / gauges.length) * 100) : 0}%
          </p>
        </div>
      </div>

      {/* 2. Unified Search & Filters Panel */}
      <div className="p-4 border-b border-white/10 bg-white/[0.01] space-y-3">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-white/30 pointer-events-none" />
          <input
            id="search-gauges-input"
            type="text"
            className="w-full pl-9 pr-4 py-2 bg-[#0C0C0E]/60 text-sm text-[#E0E0E0] border border-white/10 hover:border-white/15 rounded-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37] focus:border-[#D4AF37] placeholder-white/20 transition"
            placeholder="Search gauges, river systems..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              id="clear-search-btn"
              onClick={() => setSearchTerm("")}
              className="absolute right-3 top-2 text-xs font-medium text-[#D4AF37]/80 hover:text-[#D4AF37] cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {/* Dual Filters */}
        <div className="grid grid-cols-2 gap-2">
          {/* River Basin Filter */}
          <div className="flex flex-col">
            <label htmlFor="basin-filter" className="text-[9px] uppercase tracking-[0.1em] font-bold text-white/40 mb-1">
              River Basin
            </label>
            <select
              id="basin-filter"
              className="w-full px-2 py-1.5 bg-[#0C0C0E] text-xs text-[#E0E0E0] border border-white/10 hover:border-white/15 rounded-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37] cursor-pointer"
              value={selectedBasin}
              onChange={(e) => setSelectedBasin(e.target.value)}
            >
              <option value="ALL">All Basins</option>
              {uniqueBasins.filter((b) => b !== "ALL").map((basin) => {
                const count = gauges.filter((g) => g.basin === basin).length;
                return (
                  <option key={basin} value={basin} className="bg-[#111113]">
                    {basin} ({count})
                  </option>
                );
              })}
            </select>
          </div>

          {/* Threat Status Filter */}
          <div className="flex flex-col">
            <label htmlFor="threat-filter" className="text-[9px] uppercase tracking-[0.1em] font-bold text-white/40 mb-1">
              Warning Severity
            </label>
            <select
              id="threat-filter"
              className="w-full px-2 py-1.5 bg-[#0C0C0E] text-xs text-[#E0E0E0] border border-white/10 hover:border-white/15 rounded-sm focus:outline-none focus:ring-1 focus:ring-[#D4AF37] cursor-pointer"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
            >
              <option value="ALL" className="bg-[#111113]">All Levels</option>
              <option value={FloodStatus.NORMAL} className="bg-[#111113]">Normal Level</option>
              <option value={FloodStatus.ALERT} className="bg-[#111113]">Alert Warnings</option>
              <option value={FloodStatus.MINOR} className="bg-[#111113]">Minor Floods</option>
              <option value={FloodStatus.MAJOR} className="bg-[#111113]">Major Floods</option>
              <option value={FloodStatus.UNKNOWN} className="bg-[#111113]">Telemetry Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* 3. List Section */}
      <div className="flex-1 overflow-y-auto divide-y divide-white/5 space-y-1 bg-[#0C0C0E]/40">
        <div className="p-3 flex justify-between items-center bg-white/[0.01]">
          <span className="text-[10px] uppercase tracking-wider text-white/40 font-mono">
            {filteredGauges.length} OF {gauges.length} STATIONS ONLINE
          </span>
          {(searchTerm || selectedBasin !== "ALL" || selectedStatus !== "ALL") && (
            <button
              id="reset-all-filters"
              onClick={() => {
                setSearchTerm("");
                setSelectedBasin("ALL");
                setSelectedStatus("ALL");
              }}
              className="text-[9px] uppercase tracking-wider font-semibold text-[#D4AF37] hover:text-white transition cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>

        {filteredGauges.length === 0 ? (
          <div className="p-8 text-center bg-[#111113] border border-white/5 rounded-sm mx-2 mt-2">
            <p className="text-xs font-medium text-white/40">No telemetry stations match your filters.</p>
            <p className="text-[10px] text-white/30 mt-1">Try relaxing your search terms or selecting 'All Levels'.</p>
          </div>
        ) : (
          filteredGauges.map((gauge) => {
            const isSelected = selectedGauge && selectedGauge.gaugeName === gauge.gaugeName && selectedGauge.basin === gauge.basin;
            const style = getStatusStyle(gauge.status);
            const statusClass = getCustomPill(gauge.status);

            return (
              <button
                key={`${gauge.basin}_${gauge.gaugeName}`}
                id={`gauge-item-${gauge.gaugeName.replace(/\s+/g, "-")}`}
                onClick={() => onSelectGauge(gauge)}
                className={`w-full text-left p-4 transition-all duration-200 cursor-pointer flex flex-col justify-between border-b border-white/5 ${
                  isSelected
                    ? "bg-white/[0.05] border-l-2 border-l-[#D4AF37] shadow-lg"
                    : "bg-transparent hover:bg-white/[0.02]"
                }`}
              >
                {/* Gauge Title Block */}
                <div className="flex justify-between items-start gap-4 w-full">
                  <div>
                    <h4 className="font-sans font-medium text-white text-sm leading-tight hover:text-[#D4AF37] transition">
                      {gauge.gaugeName}
                    </h4>
                    <p className="text-[10px] font-serif italic text-white/40 mt-0.5">
                      {gauge.basin}
                    </p>
                  </div>
                  {/* Status Pill */}
                  <span className={`px-2 py-0.5 rounded-sm text-[8px] font-bold uppercase tracking-wider border-0.5 ${statusClass}`}>
                    {gauge.status.replace(" Warning", "")}
                  </span>
                </div>

                {/* Key Attributes Indicators */}
                <div className="mt-4 flex items-center justify-between pt-2 border-t border-white/5 w-full">
                  <div className="flex items-center gap-1.5">
                    <Droplet className="w-3 h-3 text-[#D4AF37] shrink-0" />
                    <span className="text-xs font-mono font-medium text-white/90">
                      {gauge.latestReading.water_level !== null ? `${gauge.latestReading.water_level.toFixed(2)}m` : "0.00m"}
                    </span>
                    <span className="text-[9px] uppercase font-bold tracking-tight text-white/30">Level</span>
                  </div>

                  {gauge.latestReading.rain_fall !== null && gauge.latestReading.rain_fall > 0 && (
                    <div className="flex items-center gap-1.5">
                      <CloudRain className="w-3 h-3 text-blue-400 shrink-0" />
                      <span className="text-xs font-mono font-medium text-white/90">
                        {gauge.latestReading.rain_fall.toFixed(1)}mm
                      </span>
                      <span className="text-[9px] uppercase font-bold tracking-tight text-white/30">Rain</span>
                    </div>
                  )}

                  {gauge.latestReading.alertpull && (
                    <span className="text-[10px] font-mono text-white/20">
                      Lim: {gauge.latestReading.alertpull}m
                    </span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

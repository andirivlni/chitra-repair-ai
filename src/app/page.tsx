"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  HardHat,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Wrench,
  Zap,
} from "lucide-react";
import { CctvCanvas } from "@/components/CctvCanvas";
import { useWorkshop } from "@/context/WorkshopContext";

export default function OverviewPage() {
  const {
    zones,
    cameras,
    detectionsByCamera,
    events,
    activeModel,
    selectedShift,
    selectedCameraId,
    setSelectedCameraId,
  } = useWorkshop();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [clockText, setClockText] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const currentCamera =
    cameras.find((c) => c.id === selectedCameraId) ?? cameras[0];

  // Clock format for TV header
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, "0");
      const mm = String(now.getMonth() + 1).padStart(2, "0");
      const yyyy = now.getFullYear();
      const time = now.toTimeString().slice(0, 8);
      setClockText(`${dd}/${mm}/${yyyy}  ${time}`);
    };
    updateTime();
    const id = setInterval(updateTime, 1000);
    return () => clearInterval(id);
  }, []);

  // Listen for fullscreen change
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const cameraDetections = useMemo(() => {
    const raw = detectionsByCamera[currentCamera.id] ?? [];
    return raw.filter((d) => d.confidence >= activeModel.confidenceThreshold);
  }, [detectionsByCamera, currentCamera.id, activeModel.confidenceThreshold]);

  const kpis = useMemo(() => {
    const total = cameraDetections.length;
    const repairing = cameraDetections.filter(
      (d) => d.label === "Repairing"
    ).length;
    const movingTire = cameraDetections.filter(
      (d) => d.label === "Moving Tire"
    ).length;
    const sweeping = cameraDetections.filter(
      (d) => d.label === "Sweeping"
    ).length;
    const notWorking = cameraDetections.filter(
      (d) => d.label === "Not Working" || d.label === "Not Repairing"
    ).length;
    const ratio = total > 0 ? Math.round((repairing / total) * 100) : 0;
    return { total, repairing, movingTire, sweeping, notWorking, ratio };
  }, [cameraDetections]);

  const latestEvent = events[0] ?? {
    timestamp: "10:10:42",
    zoneLabel: "Z1 • Repair Bay A",
    label: "Repairing",
  };

  return (
    <div
      ref={containerRef}
      className="h-screen w-screen overflow-hidden bg-[#071326] text-white flex flex-col font-sans select-none"
    >
      {/* 1. TV Header Bar (Corporate & Clean) */}
      <header className="h-16 px-6 bg-[#0b1f3a] border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-4">
          <div className="bg-white px-2.5 py-1 rounded-md shadow-xs">
            <img
              src="/chitra-logo.png"
              alt="Chitra Paratama Logo"
              className="h-7 w-auto object-contain"
            />
          </div>
          <div className="h-6 w-px bg-white/20" />
          <div>
            <div className="text-sm font-extrabold uppercase tracking-wider text-white">
              Workshop Repair Monitoring
            </div>
            <div className="text-[11px] text-sky-300 font-medium tracking-wide">
              {currentCamera.name} • {currentCamera.location}
            </div>
          </div>
        </div>

        {/* Center: Camera Switcher Tabs & Live Indicator */}
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-[#071326]/80 p-1 rounded-lg border border-white/10 text-xs">
            {cameras
              .filter((c) => c.status === "online")
              .map((cam) => {
                const isActive = cam.id === currentCamera.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setSelectedCameraId(cam.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold transition-all cursor-pointer ${
                      isActive
                        ? "bg-[#0089b6] text-white shadow-xs"
                        : "text-slate-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isActive ? "bg-white animate-pulse" : "bg-emerald-400"
                      }`}
                    />
                    <span>
                      {cam.name} • {cam.location}
                    </span>
                  </button>
                );
              })}
          </div>

          <Link
            href="/live-cctv"
            title="Lihat Semua CCTV Bersamaan (Dual View)"
            className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-xs text-sky-300 font-semibold transition-colors"
          >
            <span>Dual View</span>
          </Link>
        </div>

        {/* Right Info & Actions */}
        <div className="flex items-center gap-4">
          <div className="text-right font-mono text-xs text-slate-300 hidden sm:block">
            <div>{clockText}</div>
            <div className="text-[11px] text-sky-400 font-bold uppercase">
              {selectedShift}
            </div>
          </div>

          <Link
            href="/cv-config"
            title="Buka Pengaturan AI"
            className="p-2 rounded-lg bg-white/5 border border-white/10 hover:bg-white/15 text-slate-300 hover:text-white transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </Link>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar Fullscreen" : "Layar Penuh (TV)"}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0089b6] hover:bg-[#007399] text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-4 h-4" />
                <span>Normal</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-4 h-4" />
                <span>Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* 2. Main Workspace: CCTV Stream (80%) + Essential Side Stats (20%) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row p-3 gap-3">
        {/* Left: Giant CCTV Video Monitor */}
        <div className="flex-1 min-h-0 bg-slate-950 rounded-xl border border-white/10 overflow-hidden relative shadow-lg">
          <CctvCanvas
            cameraId={currentCamera.id}
            cameraName={currentCamera.name}
            streamUrl={currentCamera.streamUrl}
            zones={zones.filter((z) => z.cameraId === currentCamera.id)}
            detections={cameraDetections}
            confidenceThreshold={activeModel.confidenceThreshold}
            showZones={false}
            showDetections={true}
            compact
            fillContainer
          />
        </div>

        {/* Right: Clean, High-Contrast Executive Sidebar */}
        <div className="w-full lg:w-80 shrink-0 flex flex-col justify-between gap-3">
          {/* Card 1: Total Teknisi */}
          <div className="bg-[#0b1f3a]/80 backdrop-blur rounded-xl border border-white/10 p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
              <span>Teknisi Terdeteksi</span>
              <HardHat className="w-4 h-4 text-sky-400" />
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-4xl font-extrabold text-white tabular-nums">
                {kpis.total}
              </span>
              <span className="text-xs text-sky-300 font-semibold bg-sky-500/20 px-2 py-0.5 rounded">
                Aktif
              </span>
            </div>
          </div>

          {/* Card 2: Aktivitas Repairing Utama */}
          <div className="bg-[#0b1f3a]/80 backdrop-blur rounded-xl border border-white/10 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
              <span>Sedang Repairing</span>
              <Wrench className="w-4 h-4 text-[#0089b6]" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-4xl font-extrabold text-[#38bdf8] tabular-nums">
                {kpis.repairing}
              </span>
              <span className="text-sm font-bold text-slate-300">
                Teknisi
              </span>
            </div>
            <div className="text-xs text-slate-400 flex items-center justify-between pt-1 border-t border-white/10">
              <span>Aktivitas Lain:</span>
              <span className="font-semibold text-purple-300">
                {kpis.movingTire > 0 ? `${kpis.movingTire} Moving Tire` : "0 Moving"}
              </span>
            </div>
          </div>

          {/* Card 3: Rasio Produktivitas & Target */}
          <div className="bg-[#0b1f3a]/80 backdrop-blur rounded-xl border border-white/10 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
              <span>Rasio Aktivitas</span>
              <Activity className="w-4 h-4 text-[#6fb43f]" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-4xl font-extrabold text-[#a3e635] tabular-nums">
                {kpis.ratio}%
              </span>
              <span className="text-[11px] font-bold text-[#a3e635] bg-[#6fb43f]/20 px-2 py-0.5 rounded">
                Target ≥ 75%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden mt-1">
              <div
                className="h-full bg-gradient-to-r from-[#0089b6] to-[#6fb43f] transition-all duration-500"
                style={{ width: `${Math.min(100, kpis.ratio)}%` }}
              />
            </div>
          </div>

          {/* Card 4: Model AI Legend Singkat */}
          <div className="bg-[#0b1f3a]/80 backdrop-blur rounded-xl border border-white/10 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between text-slate-400 font-bold uppercase text-[11px]">
              <span>Legenda Model</span>
              <span className="text-sky-300 font-mono">mod2.pt</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-slate-300 font-medium text-[11px]">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0089b6]" />
                <span>Repairing</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#8b5cf6]" />
                <span>Moving Tire</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#eab308]" />
                <span>Sweeping</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]" />
                <span>Not Working</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Bottom Live Event Status Bar (Subtle 1-Line Ticker) */}
      <footer className="h-9 px-6 bg-[#0b1f3a]/90 border-t border-white/10 flex items-center justify-between text-xs text-slate-300 shrink-0">
        <div className="flex items-center gap-2 truncate">
          <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-slate-400">Deteksi Terbaru:</span>
          <span className="font-mono text-white">[{latestEvent.timestamp}]</span>
          <span className="font-semibold text-sky-300">{latestEvent.zoneLabel}</span>
          <span className="text-slate-400">• Status:</span>
          <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-200 font-semibold">
            {latestEvent.label}
          </span>
        </div>
        <div className="text-[11px] text-slate-400 hidden sm:block">
          PT Chitra Paratama — Total Tire Solution
        </div>
      </footer>
    </div>
  );
}

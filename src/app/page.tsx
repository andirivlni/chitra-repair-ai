"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRightLeft,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  HardHat,
  Maximize2,
  Minimize2,
  Radio,
  Scan,
  ShieldCheck,
  SlidersHorizontal,
  Users,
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
  const secondaryCamera =
    cameras.find((c) => c.id !== currentCamera.id && c.status === "online");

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
    timestamp: "15:42:10",
    zoneLabel: "Z1 • Repair Bay A",
    label: "Repairing",
  };

  return (
    <div
      ref={containerRef}
      className="h-screen w-screen overflow-hidden bg-[#060f1e] text-white flex flex-col font-sans select-none"
    >
      {/* 1. Futuristic Corporate TV Header Bar */}
      <header className="h-16 px-6 bg-[#0a182e]/95 backdrop-blur-md border-b border-cyan-500/20 flex items-center justify-between shrink-0 shadow-lg relative z-30">
        {/* Brand & Workshop Identification */}
        <div className="flex items-center gap-4">
          <div className="bg-white/95 px-3 py-1 rounded-md shadow-[0_0_15px_rgba(0,137,182,0.35)] border border-white/40 flex items-center">
            <img
              src="/chitra-logo.png"
              alt="Chitra Paratama Logo"
              className="h-7 w-auto object-contain"
            />
          </div>
          <div className="h-7 w-px bg-cyan-500/25 hidden sm:block" />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-black tracking-wider uppercase bg-gradient-to-r from-white via-slate-100 to-sky-300 bg-clip-text text-transparent">
                CHITRA REPAIR AI COMMAND CENTER
              </span>
              <span className="hidden lg:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-mono text-cyan-300 font-bold">
                ENTERPRISE
              </span>
            </div>
            <div className="text-[11px] text-cyan-400 font-semibold tracking-wide flex items-center gap-2">
              <span>{currentCamera.name} • {currentCamera.location}</span>
              <span className="text-slate-500">•</span>
              <span className="text-emerald-400 flex items-center gap-1 font-mono text-[10px]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                ONLINE 30FPS
              </span>
            </div>
          </div>
        </div>

        {/* Center: Interactive Segmented Camera Selector */}
        <div className="hidden md:flex items-center gap-3">
          <div className="flex items-center bg-[#071326] p-1 rounded-xl border border-cyan-500/25 shadow-inner text-xs">
            {cameras
              .filter((c) => c.status === "online")
              .map((cam) => {
                const isActive = cam.id === currentCamera.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setSelectedCameraId(cam.id)}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                      isActive
                        ? "bg-gradient-to-r from-[#0089b6] to-[#02698c] text-white shadow-[0_0_12px_rgba(0,137,182,0.5)] border border-cyan-300/30"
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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/15 border border-cyan-500/25 text-xs text-sky-300 font-semibold shadow-xs transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-400" />
            <span>Dual View</span>
          </Link>
        </div>

        {/* Right Info & Actions */}
        <div className="flex items-center gap-4">
          <div className="text-right font-mono text-xs hidden sm:block">
            <div className="text-white font-semibold tracking-wider">{clockText}</div>
            <div className="text-[11px] text-cyan-400 font-bold uppercase tracking-wider flex items-center justify-end gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
              <span>{selectedShift}</span>
            </div>
          </div>

          <Link
            href="/cv-config"
            title="Buka Vision Studio"
            className="p-2.5 rounded-xl bg-white/5 border border-cyan-500/25 hover:bg-white/15 text-slate-300 hover:text-cyan-300 transition-colors shadow-xs"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </Link>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar Fullscreen" : "Layar Penuh (TV)"}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#0089b6] to-[#007399] hover:from-[#009bd0] hover:to-[#0085b3] text-white text-xs font-bold shadow-[0_0_15px_rgba(0,137,182,0.4)] cursor-pointer transition-all border border-cyan-300/30"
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

      {/* 2. Main Workspace: Live CCTV Telemetry Screen (76%) + Executive Sidebar (24%) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row p-3 gap-3">
        {/* Left: Giant High-Tech CCTV Monitor Container */}
        <div className="flex-1 min-h-0 bg-slate-950 rounded-2xl border border-cyan-500/20 overflow-hidden relative shadow-[0_0_25px_rgba(0,0,0,0.6)] flex flex-col">
          <div className="relative w-full h-full">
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

            {/* Interactive Picture-in-Picture (PiP) Thumbnail for Other Camera */}
            {secondaryCamera && (
              <div
                onClick={() => setSelectedCameraId(secondaryCamera.id)}
                title={`Klik untuk beralih layar ke ${secondaryCamera.name} • ${secondaryCamera.location}`}
                className="absolute bottom-3 right-3 w-48 sm:w-56 aspect-video rounded-xl overflow-hidden border-2 border-cyan-400/50 shadow-[0_0_20px_rgba(0,0,0,0.8)] bg-slate-950 cursor-pointer group hover:border-cyan-300 hover:scale-[1.03] transition-all z-20 backdrop-blur-md"
              >
                <video
                  src={secondaryCamera.streamUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-transparent pointer-events-none" />
                
                {/* PiP Badge */}
                <div className="absolute top-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-950/85 border border-white/10 text-[10px] font-mono text-cyan-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                  <span>{secondaryCamera.name}</span>
                </div>

                <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[11px] font-bold text-white">
                  <span className="truncate">{secondaryCamera.location}</span>
                  <span className="text-[10px] font-mono text-cyan-300 bg-cyan-950/80 px-1.5 py-0.5 rounded border border-cyan-500/40 flex items-center gap-1 group-hover:bg-cyan-500 group-hover:text-slate-950 transition-colors">
                    <ArrowRightLeft className="w-2.5 h-2.5" />
                    <span>SWAP</span>
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: High-End Industrial Corporate Telemetry Panel */}
        <div className="w-full lg:w-88 xl:w-96 shrink-0 flex flex-col justify-between gap-3 overflow-y-auto pr-0.5">
          {/* Card 1: Executive Circular Operational Gauge */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0c213d]/90 to-[#07152b]/95 border border-cyan-500/20 p-4 shadow-xl backdrop-blur-md">
            <div className="absolute -top-10 -right-10 w-28 h-28 bg-cyan-500/10 rounded-full blur-2xl pointer-events-none" />
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-300">
              <span className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                Efisiensi Workshop
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                LIVE METRIC
              </span>
            </div>

            <div className="mt-3.5 flex items-center gap-4">
              {/* Radial Meter */}
              <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                  <circle cx="18" cy="18" r="15.5" fill="none" stroke="#13243d" strokeWidth="3.2" />
                  <circle
                    cx="18"
                    cy="18"
                    r="15.5"
                    fill="none"
                    stroke="url(#efficiencyGradient)"
                    strokeWidth="3.2"
                    strokeDasharray="97.4"
                    strokeDashoffset={97.4 - (97.4 * Math.min(100, kpis.ratio)) / 100}
                    strokeLinecap="round"
                    className="transition-all duration-1000 ease-out"
                  />
                  <defs>
                    <linearGradient id="efficiencyGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#0089b6" />
                      <stop offset="100%" stopColor="#6fb43f" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute flex flex-col items-center justify-center text-center">
                  <span className="text-xl font-black text-white tabular-nums leading-none">
                    {kpis.ratio}%
                  </span>
                </div>
              </div>

              {/* Gauge Context Details */}
              <div className="flex-1 min-w-0 space-y-1">
                <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      kpis.ratio >= 75 ? "bg-[#6fb43f] animate-pulse" : "bg-amber-400"
                    }`}
                  />
                  <span>{kpis.ratio >= 75 ? "Optimal Output" : "Perlu Penyesuaian"}</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">
                  {kpis.repairing} dari {kpis.total} mekanik aktif mereparasi ban saat ini.
                </p>
                <div className="text-[10px] font-mono text-cyan-400 font-semibold pt-0.5">
                  Target Standar: ≥ 75.0%
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Live Workforce Activity Distribution Bar & Breakdown */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0c213d]/90 to-[#07152b]/95 border border-white/10 p-4 shadow-xl backdrop-blur-md space-y-3">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-300">
              <span className="flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-400" />
                Distribusi Kerja
              </span>
              <span className="text-xs font-mono font-extrabold text-white bg-slate-800/80 px-2 py-0.5 rounded-md border border-white/10">
                {kpis.total} Mekanik
              </span>
            </div>

            {/* Segmented Distribution Bar */}
            <div className="w-full h-3 rounded-full bg-slate-900/80 p-0.5 border border-white/10 flex gap-0.5 overflow-hidden">
              {kpis.total > 0 ? (
                <>
                  {kpis.repairing > 0 && (
                    <div
                      title={`Repairing: ${kpis.repairing}`}
                      style={{ width: `${(kpis.repairing / kpis.total) * 100}%` }}
                      className="h-full bg-[#0089b6] rounded-xs shadow-xs transition-all duration-500"
                    />
                  )}
                  {kpis.movingTire > 0 && (
                    <div
                      title={`Moving Tire: ${kpis.movingTire}`}
                      style={{ width: `${(kpis.movingTire / kpis.total) * 100}%` }}
                      className="h-full bg-[#8b5cf6] rounded-xs shadow-xs transition-all duration-500"
                    />
                  )}
                  {kpis.sweeping > 0 && (
                    <div
                      title={`Sweeping: ${kpis.sweeping}`}
                      style={{ width: `${(kpis.sweeping / kpis.total) * 100}%` }}
                      className="h-full bg-[#eab308] rounded-xs shadow-xs transition-all duration-500"
                    />
                  )}
                  {kpis.notWorking > 0 && (
                    <div
                      title={`Idle / Not Working: ${kpis.notWorking}`}
                      style={{ width: `${(kpis.notWorking / kpis.total) * 100}%` }}
                      className="h-full bg-[#ef4444] rounded-xs shadow-xs transition-all duration-500"
                    />
                  )}
                </>
              ) : (
                <div className="w-full h-full bg-slate-800/50" />
              )}
            </div>

            {/* Status Grid Chips */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-900/70 border border-[#0089b6]/35">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium text-[11px]">
                  <span className="w-2 h-2 rounded-full bg-[#0089b6]" />
                  Repairing
                </span>
                <span className="font-mono font-bold text-cyan-300 text-sm">{kpis.repairing}</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-900/70 border border-[#8b5cf6]/35">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium text-[11px]">
                  <span className="w-2 h-2 rounded-full bg-[#8b5cf6]" />
                  Moving Tire
                </span>
                <span className="font-mono font-bold text-purple-300 text-sm">{kpis.movingTire}</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-900/70 border border-[#eab308]/35">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium text-[11px]">
                  <span className="w-2 h-2 rounded-full bg-[#eab308]" />
                  Sweeping
                </span>
                <span className="font-mono font-bold text-yellow-300 text-sm">{kpis.sweeping}</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-900/70 border border-[#ef4444]/35">
                <span className="flex items-center gap-1.5 text-slate-300 font-medium text-[11px]">
                  <span className="w-2 h-2 rounded-full bg-[#ef4444]" />
                  Not Working
                </span>
                <span className="font-mono font-bold text-rose-300 text-sm">{kpis.notWorking}</span>
              </div>
            </div>
          </div>

          {/* Card 3: Multi-Zone Telemetry Matrix */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0c213d]/90 to-[#07152b]/95 border border-white/10 p-4 shadow-xl backdrop-blur-md space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-300">
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Okupansi Area ({currentCamera.name})
              </span>
              <span className="text-[10px] font-mono text-cyan-400 font-bold">3 ZONA</span>
            </div>

            <div className="space-y-1.5">
              {zones
                .filter((z) => z.cameraId === currentCamera.id)
                .map((z) => {
                  const inZone = cameraDetections.filter((d) => d.zoneId === z.id);
                  const isOccupied = inZone.length > 0;
                  return (
                    <div
                      key={z.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/70 border border-white/5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: z.color }}
                        />
                        <span className="font-semibold text-slate-200">
                          {z.code} • {z.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-[11px]">
                        {isOccupied ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-bold flex items-center gap-1.5 border border-emerald-500/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                            {inZone[0].label} ({Math.round(inZone[0].confidence * 100)}%)
                          </span>
                        ) : (
                          <span className="text-slate-500 font-medium">Standby</span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Card 4: Live Telemetry Event Feed */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0c213d]/90 to-[#07152b]/95 border border-cyan-500/20 p-3.5 shadow-xl backdrop-blur-md space-y-2">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-300">
              <span className="flex items-center gap-2">
                <Radio className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
                Live Detection Feed
              </span>
              <span className="text-[10px] text-cyan-400 font-mono font-bold">REAL-TIME</span>
            </div>
            <div className="space-y-1.5 text-xs">
              {events.slice(0, 2).map((evt) => (
                <div
                  key={evt.id}
                  className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-slate-900/60 text-[11px] font-mono border border-white/5"
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className="text-slate-400">[{evt.timestamp}]</span>
                    <span className="text-slate-200 font-semibold truncate">{evt.zoneLabel}</span>
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-bold shrink-0 border border-cyan-500/30">
                    {evt.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Bottom Industrial Command Status Bar */}
      <footer className="h-9 px-6 bg-[#0a182e]/95 backdrop-blur-md border-t border-cyan-500/20 flex items-center justify-between text-xs text-slate-300 shrink-0 relative z-30 font-mono">
        <div className="flex items-center gap-3 truncate">
          <div className="flex items-center gap-1.5 text-amber-400">
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold">AI TELEMETRY:</span>
          </div>
          <span className="text-slate-400">Terbaru:</span>
          <span className="text-white font-bold">[{latestEvent.timestamp}]</span>
          <span className="text-cyan-300 font-semibold">{latestEvent.zoneLabel}</span>
          <span className="text-slate-500">•</span>
          <span className="px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-200 font-bold">
            {latestEvent.label}
          </span>
        </div>
        <div className="text-[11px] text-slate-400 hidden sm:flex items-center gap-3">
          <span>MODEL: mod2.pt (4 Classes)</span>
          <span className="text-slate-600">|</span>
          <span>PT CHITRA PARATAMA — TOTAL TIRE SOLUTION</span>
        </div>
      </footer>
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRightLeft,
  Camera,
  Eye,
  Layers,
  Maximize2,
  Minimize2,
  Radio,
  Scan,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { CctvCanvas } from "@/components/CctvCanvas";
import { useWorkshop } from "@/context/WorkshopContext";
import { DetectionBox, Zone } from "@/types/workshop";

function isPointInPolygon(
  x: number,
  y: number,
  points: { x: number; y: number }[]
): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x;
    const yi = points[i].y;
    const xj = points[j].x;
    const yj = points[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function resolveBoxZone(box: DetectionBox, cameraZones: Zone[]): Zone | undefined {
  if (box.zoneId) {
    const explicit = cameraZones.find((z) => z.id === box.zoneId);
    if (explicit) return explicit;
  }
  const cx = box.x + box.w / 2;
  const footY = box.y + box.h * 0.75;
  const centerY = box.y + box.h / 2;
  return (
    cameraZones.find((z) => isPointInPolygon(cx, footY, z.points)) ??
    cameraZones.find((z) => isPointInPolygon(cx, centerY, z.points))
  );
}

function getLabelBadgeClasses(label: string): { badge: string; dot: string } {
  switch (label) {
    case "Repairing":
      return {
        badge: "bg-sky-950/70 text-sky-300 border-sky-800/80",
        dot: "bg-[#0089b6]",
      };
    case "Moving Tire":
      return {
        badge: "bg-violet-950/70 text-violet-300 border-violet-800/80",
        dot: "bg-violet-400",
      };
    case "Sweeping":
      return {
        badge: "bg-amber-950/70 text-amber-300 border-amber-800/80",
        dot: "bg-amber-400",
      };
    default:
      return {
        badge: "bg-rose-950/70 text-rose-300 border-rose-800/80",
        dot: "bg-rose-400",
      };
  }
}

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
  const [showPip, setShowPip] = useState(true);
  const [showZones, setShowZones] = useState(false);
  const [showDetections, setShowDetections] = useState(true);
  const [sourceMode, setSourceMode] = useState<"video" | "mobile">("video");
  const [mobileStream, setMobileStream] = useState<{
    active: boolean;
    deviceName: string | null;
    boxes: DetectionBox[];
    updatedAt: string | null;
  }>({ active: false, deviceName: null, boxes: [], updatedAt: null });
  const [clockText, setClockText] = useState("");
  const [liveFrameDetections, setLiveFrameDetections] = useState<DetectionBox[] | null>(
    null
  );
  const [liveFeedEvents, setLiveFeedEvents] = useState<
    Array<{ id: string; timestamp: string; zoneLabel: string; label: string }>
  >([]);
  const lastFeedPushRef = useRef<{ ts: number; signature: string; cameraId: string }>({
    ts: 0,
    signature: "",
    cameraId: "",
  });
  const containerRef = useRef<HTMLDivElement>(null);

  const currentCamera =
    cameras.find((c) => c.id === selectedCameraId) ?? cameras[0];
  const secondaryCamera =
    cameras.find((c) => c.id !== currentCamera.id && c.status === "online");
  const currentCameraZones = useMemo(
    () => zones.filter((z) => z.cameraId === currentCamera.id),
    [zones, currentCamera.id]
  );

  useEffect(() => {
    setLiveFrameDetections(null);
  }, [currentCamera.id, sourceMode]);

  useEffect(() => {
    let cancelled = false;
    const pollMobile = async () => {
      try {
        const res = await fetch(
          `/api/mobile-telemetry?cameraId=${encodeURIComponent(currentCamera.id)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data.ok) return;
        const incomingBoxes: DetectionBox[] = Array.isArray(data.boxes)
          ? data.boxes
          : [];
        setMobileStream({
          active: Boolean(data.active),
          deviceName: data.deviceName ?? null,
          boxes: incomingBoxes,
          updatedAt: data.updatedAt ?? null,
        });

        if (sourceMode === "mobile" && data.active && incomingBoxes.length > 0) {
          const sorted = [...incomingBoxes].sort((a, b) => {
            if (a.label === "Repairing" && b.label !== "Repairing") return -1;
            if (b.label === "Repairing" && a.label !== "Repairing") return 1;
            return b.confidence - a.confidence;
          });
          const primary = sorted[0];
          const matchedZone = resolveBoxZone(primary, currentCameraZones);
          const zoneLabel = matchedZone
            ? `${matchedZone.code} • ${matchedZone.name}`
            : `${currentCamera.name} • Live HP`;
          const signature = `mob|${currentCamera.id}|${zoneLabel}|${primary.label}|${incomingBoxes.length}`;
          const now = Date.now();
          if (
            lastFeedPushRef.current.signature !== signature ||
            now - lastFeedPushRef.current.ts >= 4000
          ) {
            lastFeedPushRef.current = {
              ts: now,
              signature,
              cameraId: currentCamera.id,
            };
            const nowStr = new Date().toTimeString().slice(0, 8);
            setLiveFeedEvents((prev) => [
              {
                id: `mob-${now}-${Math.random().toString(36).slice(2, 6)}`,
                timestamp: nowStr,
                zoneLabel,
                label: primary.label,
              },
              ...prev.slice(0, 9),
            ]);
          }
        }
      } catch {
        // Ignore transient network errors
      }
    };

    pollMobile();
    const intervalMs = sourceMode === "mobile" ? 1200 : 5000;
    const id = setInterval(pollMobile, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [currentCamera.id, currentCamera.name, currentCameraZones, sourceMode]);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, "0");
      const mm = String(now.getMonth() + 1).padStart(2, "0");
      const yyyy = now.getFullYear();
      const time = now.toTimeString().slice(0, 8);
      setClockText(`${dd}/${mm}/${yyyy} ${time}`);
    };
    updateTime();
    const id = setInterval(updateTime, 1000);
    return () => clearInterval(id);
  }, []);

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

  const handleLiveDetections = useCallback(
    (boxes: DetectionBox[]) => {
      setLiveFrameDetections(boxes);

      const visible = boxes.filter(
        (d) => d.confidence >= activeModel.confidenceThreshold
      );
      if (visible.length === 0) return;

      const sorted = [...visible].sort((a, b) => {
        if (a.label === "Repairing" && b.label !== "Repairing") return -1;
        if (b.label === "Repairing" && a.label !== "Repairing") return 1;
        return b.confidence - a.confidence;
      });
      const primary = sorted[0];
      const matchedZone = resolveBoxZone(primary, currentCameraZones);
      const zoneLabel = matchedZone
        ? `${matchedZone.code} • ${matchedZone.name}`
        : `${currentCamera.name} • Area Workshop`;

      const signature = `${currentCamera.id}|${zoneLabel}|${primary.label}|${visible.length}`;
      const now = Date.now();
      const cameraSwitched = lastFeedPushRef.current.cameraId !== currentCamera.id;
      const changed = lastFeedPushRef.current.signature !== signature;
      const elapsed = now - lastFeedPushRef.current.ts;

      if (cameraSwitched || (changed && elapsed >= 1500) || elapsed >= 4000) {
        lastFeedPushRef.current = { ts: now, signature, cameraId: currentCamera.id };
        const nowStr = new Date().toTimeString().slice(0, 8);
        setLiveFeedEvents((prev) => [
          {
            id: `live-${now}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: nowStr,
            zoneLabel,
            label: primary.label,
          },
          ...prev.slice(0, 9),
        ]);
      }
    },
    [
      activeModel.confidenceThreshold,
      currentCamera.id,
      currentCamera.name,
      currentCameraZones,
    ]
  );

  const cameraDetections = useMemo(() => {
    const raw =
      sourceMode === "mobile"
        ? mobileStream.boxes
        : liveFrameDetections ?? (detectionsByCamera[currentCamera.id] ?? []);
    return raw.filter((d) => d.confidence >= activeModel.confidenceThreshold);
  }, [
    sourceMode,
    mobileStream.boxes,
    liveFrameDetections,
    detectionsByCamera,
    currentCamera.id,
    activeModel.confidenceThreshold,
  ]);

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

  const displayedEvents = liveFeedEvents.length > 0 ? liveFeedEvents : events;

  const latestEvent = displayedEvents[0] ?? {
    timestamp: "15:42:10",
    zoneLabel: "Z1 • Repair Bay A",
    label: "Repairing",
  };

  const gaugeColor =
    kpis.ratio >= 75 ? "#6fb43f" : kpis.ratio >= 40 ? "#0089b6" : "#d97706";

  return (
    <div
      ref={containerRef}
      className="h-screen w-screen overflow-hidden bg-[#0b0f17] text-slate-100 flex flex-col font-sans select-none"
    >
      {/* Top Operations Header Bar */}
      <header className="h-14 px-4 sm:px-5 bg-[#111827] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0 relative z-30">
        {/* Brand & Active Camera */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="bg-white px-2.5 py-1 rounded border border-slate-200 flex items-center shrink-0">
            <img
              src="/chitra-logo.png"
              alt="Chitra Paratama Logo"
              className="h-6 w-auto object-contain"
            />
          </div>
          <div className="h-6 w-px bg-slate-800 hidden sm:block" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-100 tracking-tight truncate">
              Workshop Repair Monitoring
            </div>
            <div className="text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
              <span className="text-slate-300 font-medium">
                {currentCamera.name} • {currentCamera.location}
              </span>
              <span className="text-slate-600">•</span>
              <span className="text-emerald-400 font-mono text-[10px]">
                {sourceMode === "mobile"
                  ? mobileStream.active
                    ? "LIVE HP • SYNCED"
                    : "LIVE HP • STANDBY"
                  : "ONLINE 10FPS"}
              </span>
            </div>
          </div>
        </div>

        {/* Center Controls: Camera Selector + Overlay Toggles + Dual View */}
        <div className="hidden md:flex items-center gap-2">
          <div className="flex items-center bg-[#0b0f17] p-0.5 rounded-md border border-slate-800 text-xs">
            {cameras
              .filter((c) => c.status === "online")
              .map((cam) => {
                const isActive = cam.id === currentCamera.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setSelectedCameraId(cam.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[#0089b6] text-white"
                        : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/60"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isActive ? "bg-white" : "bg-emerald-500"
                      }`}
                    />
                    <span>
                      {cam.name} • {cam.location}
                    </span>
                  </button>
                );
              })}
          </div>

          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            title="Tampilkan atau sembunyikan area zona deteksi"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
              showZones
                ? "bg-[#0089b6]/20 text-sky-300 border-[#0089b6]/60"
                : "bg-[#0b0f17] text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Zona {showZones ? "ON" : "OFF"}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDetections((v) => !v)}
            title="Tampilkan atau sembunyikan bounding box deteksi"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
              showDetections
                ? "bg-emerald-950/60 text-emerald-300 border-emerald-700/70"
                : "bg-[#0b0f17] text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700"
            }`}
          >
            <Scan className="w-3.5 h-3.5" />
            <span>Deteksi {showDetections ? "ON" : "OFF"}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setSourceMode((m) => (m === "video" ? "mobile" : "video"))
            }
            title="Beralih antara Video Rekaman dan Live Kamera HP Android (ultralytics_yolo)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
              sourceMode === "mobile"
                ? "bg-[#6fb43f]/20 text-emerald-300 border-[#6fb43f]/70"
                : "bg-[#0b0f17] text-slate-300 border-slate-800 hover:text-white hover:border-slate-700"
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{sourceMode === "mobile" ? "Live HP ON" : "Live HP"}</span>
            {mobileStream.active && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            )}
          </button>

          <Link
            href="/live-cctv"
            title="Lihat Semua CCTV Bersamaan (Dual View)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#0b0f17] hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-xs text-slate-300 font-medium transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-slate-400" />
            <span>Dual View</span>
          </Link>
        </div>

        {/* Right Info & Actions */}
        <div className="flex items-center gap-2.5">
          <div className="text-right font-mono text-xs hidden xl:block mr-1">
            <div className="text-slate-200 font-medium">{clockText}</div>
            <div className="text-[11px] text-slate-400">{selectedShift}</div>
          </div>

          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            title="Tampilkan atau sembunyikan zona"
            className={`md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
              showZones
                ? "bg-[#0089b6]/20 text-sky-300 border-[#0089b6]/60"
                : "bg-[#0b0f17] text-slate-400 border-slate-800"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Zona</span>
          </button>

          <Link
            href="/cv-config"
            title="Buka Vision Studio & Pengaturan"
            className="p-2 rounded-md bg-[#0b0f17] border border-slate-800 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </Link>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar Fullscreen" : "Layar Penuh (TV)"}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0089b6] hover:bg-[#00749b] text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Normal</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row p-3 gap-3">
        {/* Left: Primary CCTV Monitor */}
        <div className="flex-1 min-h-0 bg-black rounded-lg border border-slate-800 overflow-hidden relative flex flex-col">
          <div className="relative w-full h-full">
            <CctvCanvas
              cameraId={currentCamera.id}
              cameraName={currentCamera.name}
              streamUrl={currentCamera.streamUrl}
              zones={currentCameraZones}
              detections={cameraDetections}
              confidenceThreshold={activeModel.confidenceThreshold}
              showZones={showZones}
              showDetections={showDetections}
              compact
              fillContainer
              useExternalDetections={sourceMode === "mobile"}
              externalBadge={
                sourceMode === "mobile"
                  ? `${mobileStream.deviceName ?? "Android YOLO"} • mod2.tflite`
                  : undefined
              }
              onDetectionsChange={handleLiveDetections}
            />

            {/* Status banner when Live HP mode is waiting for Android stream */}
            {sourceMode === "mobile" && !mobileStream.active && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center z-20 px-4">
                <div className="px-3.5 py-2 rounded-md bg-slate-950/90 border border-slate-700 text-xs text-slate-300 font-mono">
                  Menunggu stream dari aplikasi Android Chitra Repair AI ({currentCamera.name})...
                </div>
              </div>
            )}

            {/* Picture-in-Picture Thumbnail for Secondary Camera */}
            {sourceMode === "video" && secondaryCamera && showPip && (
              <div
                onClick={() => setSelectedCameraId(secondaryCamera.id)}
                title={`Klik untuk beralih ke ${secondaryCamera.name} • ${secondaryCamera.location}`}
                className="absolute bottom-3 right-3 w-48 sm:w-56 aspect-video rounded-lg overflow-hidden border border-slate-700 shadow-lg bg-slate-950 cursor-pointer group hover:border-slate-500 transition-colors z-20"
              >
                <video
                  src={secondaryCamera.streamUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />

                <div className="absolute top-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-950/85 border border-slate-700/80 text-[10px] font-mono text-slate-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>{secondaryCamera.name}</span>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowPip(false);
                  }}
                  title="Tutup preview PiP"
                  aria-label="Tutup preview PiP"
                  className="absolute top-2 right-2 p-1 rounded bg-slate-950/85 hover:bg-rose-600 border border-slate-700/80 hover:border-rose-500 text-slate-300 hover:text-white transition-colors cursor-pointer z-10"
                >
                  <X className="w-3 h-3" />
                </button>

                <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[11px] font-semibold text-white">
                  <span className="truncate">{secondaryCamera.location}</span>
                  <span className="text-[10px] font-mono text-slate-200 bg-slate-900/90 px-1.5 py-0.5 rounded border border-slate-700 flex items-center gap-1 group-hover:bg-[#0089b6] group-hover:border-[#0089b6] transition-colors">
                    <ArrowRightLeft className="w-2.5 h-2.5" />
                    <span>SWAP</span>
                  </span>
                </div>
              </div>
            )}

            {sourceMode === "video" && secondaryCamera && !showPip && (
              <button
                type="button"
                onClick={() => setShowPip(true)}
                title={`Tampilkan preview ${secondaryCamera.name}`}
                className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-slate-200 shadow-md cursor-pointer transition-colors"
              >
                <Camera className="w-3.5 h-3.5 text-slate-400" />
                <span>PiP • {secondaryCamera.name}</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Operations Telemetry Sidebar */}
        <div className="w-full lg:w-88 xl:w-96 shrink-0 flex flex-col justify-between gap-2.5 overflow-y-auto pr-0.5">
          {/* Card 1: Efisiensi Workshop */}
          <div className="rounded-lg bg-[#111827] border border-slate-800 p-4">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-2 text-slate-200">
                <Activity className="w-4 h-4 text-[#0089b6]" />
                Efisiensi Workshop
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                Target ≥ 75%
              </span>
            </div>

            <div className="mt-3.5 flex items-center gap-4">
              <div className="relative w-18 h-18 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                  <circle
                    cx="18"
                    cy="18"
                    r="15.5"
                    fill="none"
                    stroke="#1e293b"
                    strokeWidth="3.2"
                  />
                  {kpis.ratio > 0 && (
                    <circle
                      cx="18"
                      cy="18"
                      r="15.5"
                      fill="none"
                      stroke={gaugeColor}
                      strokeWidth="3.2"
                      strokeDasharray="97.39"
                      strokeDashoffset={
                        97.39 - (97.39 * Math.min(100, kpis.ratio)) / 100
                      }
                      strokeLinecap="butt"
                      className="transition-all duration-500 ease-out"
                    />
                  )}
                </svg>
                <div className="absolute flex flex-col items-center justify-center text-center">
                  <span className="text-lg font-bold text-white tabular-nums leading-none">
                    {kpis.ratio}%
                  </span>
                </div>
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                <div className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      kpis.total === 0
                        ? "bg-slate-500"
                        : kpis.ratio >= 75
                        ? "bg-[#6fb43f]"
                        : "bg-amber-500"
                    }`}
                  />
                  <span>
                    {kpis.total === 0
                      ? "Menunggu Deteksi"
                      : kpis.ratio >= 75
                      ? "Optimal Output"
                      : "Perlu Penyesuaian"}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-snug">
                  {kpis.repairing} dari {kpis.total} mekanik aktif mereparasi ban saat ini.
                </p>
              </div>
            </div>
          </div>

          {/* Card 2: Distribusi Kerja */}
          <div className="rounded-lg bg-[#111827] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-2 text-slate-200">
                <Users className="w-4 h-4 text-[#0089b6]" />
                Distribusi Kerja
              </span>
              <span className="text-xs font-mono font-semibold text-slate-200 bg-[#0b0f17] px-2 py-0.5 rounded border border-slate-800">
                {kpis.total} Mekanik
              </span>
            </div>

            <div className="w-full h-2.5 rounded bg-[#0b0f17] border border-slate-800 flex gap-0.5 overflow-hidden">
              {kpis.total > 0 ? (
                <>
                  {kpis.repairing > 0 && (
                    <div
                      title={`Repairing: ${kpis.repairing}`}
                      style={{ width: `${(kpis.repairing / kpis.total) * 100}%` }}
                      className="h-full bg-[#0089b6] transition-all duration-500"
                    />
                  )}
                  {kpis.movingTire > 0 && (
                    <div
                      title={`Moving Tire: ${kpis.movingTire}`}
                      style={{ width: `${(kpis.movingTire / kpis.total) * 100}%` }}
                      className="h-full bg-violet-600 transition-all duration-500"
                    />
                  )}
                  {kpis.sweeping > 0 && (
                    <div
                      title={`Sweeping: ${kpis.sweeping}`}
                      style={{ width: `${(kpis.sweeping / kpis.total) * 100}%` }}
                      className="h-full bg-amber-500 transition-all duration-500"
                    />
                  )}
                  {kpis.notWorking > 0 && (
                    <div
                      title={`Idle / Not Working: ${kpis.notWorking}`}
                      style={{ width: `${(kpis.notWorking / kpis.total) * 100}%` }}
                      className="h-full bg-rose-600 transition-all duration-500"
                    />
                  )}
                </>
              ) : (
                <div className="w-full h-full bg-slate-900" />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between px-2.5 py-2 rounded-md bg-[#0b0f17] border border-slate-800">
                <span className="flex items-center gap-1.5 text-slate-300 text-[11px]">
                  <span className="w-2 h-2 rounded-xs bg-[#0089b6]" />
                  Repairing
                </span>
                <span className="font-mono font-bold text-slate-100 text-sm">
                  {kpis.repairing}
                </span>
              </div>
              <div className="flex items-center justify-between px-2.5 py-2 rounded-md bg-[#0b0f17] border border-slate-800">
                <span className="flex items-center gap-1.5 text-slate-300 text-[11px]">
                  <span className="w-2 h-2 rounded-xs bg-violet-500" />
                  Moving Tire
                </span>
                <span className="font-mono font-bold text-slate-100 text-sm">
                  {kpis.movingTire}
                </span>
              </div>
              <div className="flex items-center justify-between px-2.5 py-2 rounded-md bg-[#0b0f17] border border-slate-800">
                <span className="flex items-center gap-1.5 text-slate-300 text-[11px]">
                  <span className="w-2 h-2 rounded-xs bg-amber-500" />
                  Sweeping
                </span>
                <span className="font-mono font-bold text-slate-100 text-sm">
                  {kpis.sweeping}
                </span>
              </div>
              <div className="flex items-center justify-between px-2.5 py-2 rounded-md bg-[#0b0f17] border border-slate-800">
                <span className="flex items-center gap-1.5 text-slate-300 text-[11px]">
                  <span className="w-2 h-2 rounded-xs bg-rose-500" />
                  Not Working
                </span>
                <span className="font-mono font-bold text-slate-100 text-sm">
                  {kpis.notWorking}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Okupansi Area */}
          <div className="rounded-lg bg-[#111827] border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-2 text-slate-200">
                <ShieldCheck className="w-4 h-4 text-[#6fb43f]" />
                Okupansi Area ({currentCamera.name})
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                {currentCameraZones.length} ZONA
              </span>
            </div>

            <div className="space-y-1.5">
              {currentCameraZones.map((z) => {
                const inZone = cameraDetections.filter(
                  (d) => resolveBoxZone(d, currentCameraZones)?.id === z.id
                );
                const sortedInZone = [...inZone].sort((a, b) => {
                  if (a.label === "Repairing" && b.label !== "Repairing") return -1;
                  if (b.label === "Repairing" && a.label !== "Repairing") return 1;
                  return b.confidence - a.confidence;
                });
                const primary = sortedInZone[0];
                const badgeStyle = primary ? getLabelBadgeClasses(primary.label) : null;

                return (
                  <div
                    key={z.id}
                    className="flex items-center justify-between px-3 py-2 rounded-md bg-[#0b0f17] border border-slate-800 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: z.color }}
                      />
                      <span className="font-medium text-slate-200">
                        {z.code} • {z.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      {primary && badgeStyle ? (
                        <span
                          className={`px-2 py-0.5 rounded font-semibold flex items-center gap-1.5 border ${badgeStyle.badge}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${badgeStyle.dot}`} />
                          {primary.label} ({Math.round(primary.confidence * 100)}%)
                        </span>
                      ) : (
                        <span className="text-slate-500">Standby</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card 4: Live Detection Feed */}
          <div className="rounded-lg bg-[#111827] border border-slate-800 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-2 text-slate-200">
                <Radio className="w-3.5 h-3.5 text-emerald-500" />
                Live Detection Feed
              </span>
              <span className="text-[10px] text-slate-400 font-mono">REAL-TIME</span>
            </div>
            <div className="space-y-1.5 text-xs">
              {displayedEvents.slice(0, 2).map((evt) => {
                const badgeStyle = getLabelBadgeClasses(evt.label);
                return (
                  <div
                    key={evt.id}
                    className="flex items-center justify-between py-1.5 px-2.5 rounded-md bg-[#0b0f17] text-[11px] font-mono border border-slate-800"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-slate-500">[{evt.timestamp}]</span>
                      <span className="text-slate-200 font-medium truncate">
                        {evt.zoneLabel}
                      </span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded font-semibold shrink-0 border ${badgeStyle.badge}`}
                    >
                      {evt.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Status Bar */}
      <footer className="h-8 px-4 sm:px-5 bg-[#111827] border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 shrink-0 relative z-30 font-mono">
        <div className="flex items-center gap-2.5 truncate">
          <span className="text-slate-300 font-semibold">DETEKSI TERBARU:</span>
          <span className="text-slate-400">[{latestEvent.timestamp}]</span>
          <span className="text-slate-200">{latestEvent.zoneLabel}</span>
          <span className="text-slate-600">•</span>
          <span className="px-1.5 py-0.2 rounded bg-slate-800 text-slate-200 font-semibold">
            {latestEvent.label}
          </span>
        </div>
        <div className="text-[11px] text-slate-500 hidden sm:flex items-center gap-3">
          <span>Model: mod2.pt (4 Classes)</span>
          <span>|</span>
          <span>PT CHITRA PARATAMA — TOTAL TIRE SOLUTION</span>
        </div>
      </footer>
    </div>
  );
}

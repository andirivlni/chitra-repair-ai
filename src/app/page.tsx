"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRightLeft,
  Camera,
  Eye,
  Layers,
  LogOut,
  Maximize2,
  Minimize2,
  Scan,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { CctvCanvas } from "@/components/CctvCanvas";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import { getRoleLabel } from "@/lib/rbac-shared";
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
        badge: "bg-[#0089b6]/15 text-[#7dd3fc] border-[#0089b6]/30",
        dot: "bg-[#0089b6]",
      };
    case "Moving Tire":
      return {
        badge: "bg-violet-500/15 text-violet-300 border-violet-500/30",
        dot: "bg-violet-400",
      };
    case "Sweeping":
      return {
        badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
        dot: "bg-amber-400",
      };
    default:
      return {
        badge: "bg-[#e5484d]/15 text-[#f28b8e] border-[#e5484d]/30",
        dot: "bg-[#e5484d]",
      };
  }
}

export default function OverviewPage() {
  const { user, role, can, isAuthenticated, logout } = useAuth();
  const {
    zones,
    cameras,
    detectionsByCamera,
    events,
    activeModel,
    settings,
    selectedShift,
    selectedCameraId,
    setSelectedCameraId,
  } = useWorkshop();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPip, setShowPip] = useState(true);
  const [showZones, setShowZones] = useState(false);
  const [showDetections, setShowDetections] = useState(true);
  const [clockText, setClockText] = useState("");
  const [liveFrameDetections, setLiveFrameDetections] = useState<{
    cameraId: string;
    boxes: DetectionBox[];
  } | null>(null);
  const [mobileTelemetry, setMobileTelemetry] = useState<{
    active: boolean;
    cameraId: string;
    deviceName: string | null;
    boxes: DetectionBox[];
  } | null>(null);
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

  // Poll Mobile Telemetry for the active camera
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    const camId = currentCamera.id;

    const fetchTelemetry = () => {
      fetch(`/api/mobile-telemetry?cameraId=${encodeURIComponent(camId)}`, {
        cache: "no-store",
        credentials: "include",
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data?.ok) return;
          setMobileTelemetry({
            active: Boolean(data.active),
            cameraId: camId,
            deviceName: data.deviceName ?? null,
            boxes: Array.isArray(data.boxes) ? data.boxes : [],
          });
        })
        .catch(() => {});
    };

    fetchTelemetry();
    const id = setInterval(fetchTelemetry, 2500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [isAuthenticated, currentCamera.id]);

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

  const isMobileFeedActive = Boolean(
    mobileTelemetry?.active && mobileTelemetry.cameraId === currentCamera.id
  );
  const activeModelLabel = activeModel.fileName ?? activeModel.name;

  const handleLiveDetections = useCallback(
    (boxes: DetectionBox[]) => {
      setLiveFrameDetections({ cameraId: currentCamera.id, boxes });

      if (settings.dataMode === "afi_vision") return;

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
      settings.dataMode,
    ]
  );

  const cameraDetections = useMemo(() => {
    const frameBoxes =
      liveFrameDetections?.cameraId === currentCamera.id
        ? liveFrameDetections.boxes
        : null;
    const raw = isMobileFeedActive
      ? mobileTelemetry?.boxes ?? []
      : frameBoxes ?? (detectionsByCamera[currentCamera.id] ?? []);
    return raw.filter((d) => d.confidence >= activeModel.confidenceThreshold);
  }, [
    isMobileFeedActive,
    mobileTelemetry,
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

  const displayedEvents =
    settings.dataMode === "afi_vision"
      ? events
      : liveFeedEvents.length > 0
      ? liveFeedEvents
      : events;

  const latestEvent = displayedEvents[0] ?? {
    timestamp: "15:42:10",
    zoneLabel: "Z1 • Repair Bay A",
    label: "Repairing",
  };

  const gaugeColor =
    kpis.ratio >= 75 ? "#4cc38a" : kpis.ratio >= 40 ? "#f18f38" : "#e5484d";

  return (
    <div
      ref={containerRef}
      className="h-screen w-screen overflow-hidden bg-[#0f0f11] text-[#ededed] flex flex-col font-sans select-none"
    >
      {/* Top Operations Header Bar */}
      <header className="h-14 px-4 sm:px-5 bg-[#141416] border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0 relative z-30">
        {/* Brand & Active Camera */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <div className="bg-[#17181d] h-8 px-2.5 rounded-lg border border-white/[0.08] flex items-center shrink-0">
            <img
              src="/rayip-logo.png"
              alt="RAYIP"
              className="h-5 w-auto object-contain"
            />
          </div>
          <div className="h-4 w-px bg-white/[0.08] hidden sm:block" />
          <div className="min-w-0 leading-tight">
            <div className="text-[13px] font-medium text-[#ededed] truncate">
              Workshop Repair Monitoring
            </div>
            <div className="text-xs text-[#76767d] flex items-center gap-1.5 truncate mt-0.5 tabular-nums">
              <span className="text-[#a1a1a6]">
                {currentCamera.name} · {currentCamera.location}
              </span>
              <span className="inline-flex items-center gap-1 text-[#4cc38a]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#4cc38a]" />
                {isMobileFeedActive
                  ? "Mobile Live"
                  : settings.dataMode === "afi_vision"
                  ? "Afi Vision API"
                  : "10 fps"}
              </span>
            </div>
          </div>
        </div>

        {/* Center Controls: Camera Selector + Overlay Toggles + Dual View */}
        <div className="hidden lg:flex items-center gap-2">
          <div className="h-8 flex items-center bg-[#0f0f11] p-0.5 rounded-lg border border-white/[0.08] text-xs gap-0.5">
            {cameras
              .filter((c) => c.status === "online")
              .map((cam) => {
                const isActive = cam.id === currentCamera.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setSelectedCameraId(cam.id)}
                    className={`h-7 flex items-center gap-1.5 px-3 rounded-md font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                      isActive
                        ? "bg-[#f18f38] text-[#141416]"
                        : "text-[#a1a1a6] hover:text-[#ededed] hover:bg-white/[0.04]"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isActive ? "bg-[#141416]" : "bg-[#4cc38a]"
                      }`}
                    />
                    <span>{cam.name}</span>
                  </button>
                );
              })}
          </div>

          <div className="h-8 flex items-center bg-[#0f0f11] p-0.5 rounded-lg border border-white/[0.08] text-xs gap-0.5">
            <button
              type="button"
              onClick={() => setShowZones((v) => !v)}
              title="Tampilkan atau sembunyikan area zona deteksi"
              className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md font-medium cursor-pointer transition-colors duration-150 whitespace-nowrap ${
                showZones
                  ? "bg-[#202024] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                  : "text-[#76767d] hover:text-[#ededed] hover:bg-white/[0.04]"
              }`}
            >
              <Layers
                className={`w-3.5 h-3.5 ${
                  showZones ? "text-[#f18f38]" : "text-[#76767d]"
                }`}
                strokeWidth={1.5}
              />
              <span>Zona</span>
            </button>

            <button
              type="button"
              onClick={() => setShowDetections((v) => !v)}
              title="Tampilkan atau sembunyikan bounding box deteksi"
              className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md font-medium cursor-pointer transition-colors duration-150 whitespace-nowrap ${
                showDetections
                  ? "bg-[#202024] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                  : "text-[#76767d] hover:text-[#ededed] hover:bg-white/[0.04]"
              }`}
            >
              <Scan
                className={`w-3.5 h-3.5 ${
                  showDetections ? "text-[#4cc38a]" : "text-[#76767d]"
                }`}
                strokeWidth={1.5}
              />
              <span>Deteksi</span>
            </button>

            <Link
              href="/live-cctv"
              prefetch={true}
              title="Lihat semua CCTV bersamaan"
              className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md text-[#a1a1a6] hover:text-[#ededed] hover:bg-white/[0.04] font-medium transition-colors duration-150 whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5 text-[#76767d]" strokeWidth={1.5} />
              <span>Dual View</span>
            </Link>
          </div>
        </div>

        {/* Right Info & Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right font-mono text-xs leading-tight hidden xl:block mr-1 tabular-nums">
            <div className="text-[#ededed]">{clockText}</div>
            <div className="text-[11px] text-[#76767d]">{selectedShift}</div>
          </div>

          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            title="Tampilkan atau sembunyikan zona"
            className={`lg:hidden h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors duration-150 ${
              showZones
                ? "bg-[#202024] text-[#ededed] border-white/[0.14]"
                : "bg-[#0f0f11] text-[#a1a1a6] border-white/[0.08]"
            }`}
          >
            <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Zona</span>
          </button>

          <Link
            href={can("cv:configure") ? "/cv-config" : "/laporan"}
            prefetch={true}
            title={can("cv:configure") ? "Pengaturan & Studio" : "Laporan"}
            className="h-8 w-8 flex items-center justify-center rounded-lg bg-[#0f0f11] border border-white/[0.08] hover:bg-[#202024] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150"
          >
            <SlidersHorizontal className="w-4 h-4" strokeWidth={1.5} />
          </Link>

          {user && (
            <div className="h-8 hidden sm:flex items-center gap-2 px-2.5 rounded-lg bg-[#0f0f11] border border-white/[0.08] text-xs">
              <span className="text-[#ededed] max-w-[100px] truncate">
                {user.name}
              </span>
              <span className="text-[11px] font-mono text-[#cfb28a]">
                {getRoleLabel(role)}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={logout}
            title="Logout"
            className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-[#0f0f11] hover:bg-[#202024] border border-white/[0.08] text-[#a1a1a6] hover:text-[#ededed] text-xs font-medium cursor-pointer transition-colors duration-150"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">Logout</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar fullscreen" : "Layar penuh"}
            className="h-8 flex items-center gap-1.5 px-3 rounded-lg bg-[#ededed] hover:bg-white text-[#141416] text-xs font-medium cursor-pointer transition-colors duration-150"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Normal</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row p-3 gap-3">
        {/* Left: Primary CCTV Monitor */}
        <div className="flex-1 min-h-0 bg-black rounded-xl border border-white/[0.08] overflow-hidden relative flex flex-col">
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
              useExternalDetections={isMobileFeedActive}
              externalBadge={
                isMobileFeedActive
                  ? mobileTelemetry?.deviceName ?? "Mobile YOLO"
                  : undefined
              }
              modelLabel={activeModelLabel}
              onDetectionsChange={handleLiveDetections}
            />

            {/* Picture-in-Picture Thumbnail for Secondary Camera */}
            {secondaryCamera && showPip && (
              <div
                onClick={() => setSelectedCameraId(secondaryCamera.id)}
                title={`Beralih ke ${secondaryCamera.name} · ${secondaryCamera.location}`}
                className="absolute bottom-3 right-3 w-48 sm:w-56 aspect-video rounded-lg overflow-hidden border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.45)] bg-[#141416] cursor-pointer group hover:border-white/30 transition-colors duration-150 z-20"
              >
                <video
                  src={secondaryCamera.streamUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity duration-150"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />

                <div className="absolute top-2 left-2 flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#141416]/85 border border-white/[0.1] text-[11px] font-mono text-[#ededed]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#4cc38a]" />
                  <span>{secondaryCamera.name}</span>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowPip(false);
                  }}
                  title="Tutup preview"
                  aria-label="Tutup preview"
                  className="absolute top-2 right-2 p-1 rounded bg-[#141416]/85 hover:bg-[#232328] border border-white/[0.1] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 cursor-pointer z-10"
                >
                  <X className="w-3 h-3" strokeWidth={1.5} />
                </button>

                <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-medium text-[#ededed]">
                  <span className="truncate">{secondaryCamera.location}</span>
                  <span className="text-[11px] text-[#ededed] bg-[#141416]/90 px-2 py-0.5 rounded border border-white/15 flex items-center gap-1 group-hover:bg-[#f18f38] group-hover:text-[#141416] group-hover:border-[#f18f38] transition-colors duration-150">
                    <ArrowRightLeft className="w-3 h-3" strokeWidth={1.5} />
                    <span>Tukar</span>
                  </span>
                </div>
              </div>
            )}

            {secondaryCamera && !showPip && (
              <button
                type="button"
                onClick={() => setShowPip(true)}
                title={`Tampilkan preview ${secondaryCamera.name}`}
                className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#141416]/90 hover:bg-[#202024] border border-white/[0.12] text-xs font-mono text-[#ededed] cursor-pointer transition-colors duration-150"
              >
                <Camera className="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.5} />
                <span>{secondaryCamera.name}</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Operations Telemetry Sidebar */}
        <div className="w-full lg:w-[348px] xl:w-[372px] shrink-0 flex flex-col justify-between gap-3 overflow-y-auto">
          {/* Card 1: Efisiensi workshop */}
          <div className="rounded-xl bg-[#17171a] border border-white/[0.08] p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#ededed]">
                Efisiensi workshop
              </span>
              <span className="font-mono text-[#76767d] tabular-nums">
                Target ≥ 75%
              </span>
            </div>

            <div className="mt-4 flex items-center gap-4">
              <div className="relative w-18 h-18 shrink-0 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                  <circle
                    cx="18"
                    cy="18"
                    r="15.5"
                    fill="none"
                    stroke="#26262b"
                    strokeWidth="3"
                  />
                  {kpis.ratio > 0 && (
                    <circle
                      cx="18"
                      cy="18"
                      r="15.5"
                      fill="none"
                      stroke={gaugeColor}
                      strokeWidth="3"
                      strokeDasharray="97.39"
                      strokeDashoffset={
                        97.39 - (97.39 * Math.min(100, kpis.ratio)) / 100
                      }
                      strokeLinecap="butt"
                      className="transition-[stroke-dashoffset] duration-300 ease-out"
                    />
                  )}
                </svg>
                <div className="absolute flex flex-col items-center justify-center text-center">
                  <span className="text-xl font-medium text-[#ededed] tabular-nums leading-none">
                    {kpis.ratio}%
                  </span>
                </div>
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                <div className="text-xs font-medium text-[#ededed] flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      kpis.total === 0
                        ? "bg-[#76767d]"
                        : kpis.ratio >= 75
                        ? "bg-[#4cc38a]"
                        : "bg-[#f18f38]"
                    }`}
                  />
                  <span>
                    {kpis.total === 0
                      ? "Menunggu deteksi"
                      : kpis.ratio >= 75
                      ? "Optimal"
                      : "Perlu penyesuaian"}
                  </span>
                </div>
                <p className="text-xs text-[#a1a1a6] leading-snug tabular-nums">
                  {kpis.repairing} dari {kpis.total} mekanik aktif mereparasi ban
                </p>
              </div>
            </div>
          </div>

          {/* Card 2: Distribusi kerja */}
          <div className="rounded-xl bg-[#17171a] border border-white/[0.08] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#ededed]">
                Distribusi kerja
              </span>
              <span className="font-mono text-[#a1a1a6] tabular-nums">
                {kpis.total} mekanik
              </span>
            </div>

            <svg
              className="w-full h-2 rounded bg-[#202024] block"
              viewBox="0 0 100 10"
              preserveAspectRatio="none"
              role="img"
              aria-label={`Distribusi aktivitas ${kpis.total} mekanik`}
            >
              {kpis.total > 0 ? (
                (() => {
                  const wRep = (kpis.repairing / kpis.total) * 100;
                  const wMov = (kpis.movingTire / kpis.total) * 100;
                  const wSwp = (kpis.sweeping / kpis.total) * 100;
                  const wNot = (kpis.notWorking / kpis.total) * 100;
                  return (
                    <>
                      {kpis.repairing > 0 && (
                        <rect x={0} y={0} width={wRep} height={10} fill="#0089b6">
                          <title>{`Repairing: ${kpis.repairing}`}</title>
                        </rect>
                      )}
                      {kpis.movingTire > 0 && (
                        <rect x={wRep} y={0} width={wMov} height={10} fill="#7c3aed">
                          <title>{`Moving Tire: ${kpis.movingTire}`}</title>
                        </rect>
                      )}
                      {kpis.sweeping > 0 && (
                        <rect
                          x={wRep + wMov}
                          y={0}
                          width={wSwp}
                          height={10}
                          fill="#f59e0b"
                        >
                          <title>{`Sweeping: ${kpis.sweeping}`}</title>
                        </rect>
                      )}
                      {kpis.notWorking > 0 && (
                        <rect
                          x={wRep + wMov + wSwp}
                          y={0}
                          width={wNot}
                          height={10}
                          fill="#e5484d"
                        >
                          <title>{`Idle / Not Working: ${kpis.notWorking}`}</title>
                        </rect>
                      )}
                    </>
                  );
                })()
              ) : (
                <rect x={0} y={0} width={100} height={10} fill="#202024" />
              )}
            </svg>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#202024] border border-white/[0.06]">
                <span className="flex items-center gap-2 text-[#a1a1a6]">
                  <span className="w-2 h-2 rounded-xs bg-[#0089b6]" />
                  Repairing
                </span>
                <span className="font-mono font-medium text-[#ededed] tabular-nums">
                  {kpis.repairing}
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#202024] border border-white/[0.06]">
                <span className="flex items-center gap-2 text-[#a1a1a6]">
                  <span className="w-2 h-2 rounded-xs bg-violet-500" />
                  Moving Tire
                </span>
                <span className="font-mono font-medium text-[#ededed] tabular-nums">
                  {kpis.movingTire}
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#202024] border border-white/[0.06]">
                <span className="flex items-center gap-2 text-[#a1a1a6]">
                  <span className="w-2 h-2 rounded-xs bg-amber-500" />
                  Sweeping
                </span>
                <span className="font-mono font-medium text-[#ededed] tabular-nums">
                  {kpis.sweeping}
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#202024] border border-white/[0.06]">
                <span className="flex items-center gap-2 text-[#a1a1a6]">
                  <span className="w-2 h-2 rounded-xs bg-[#e5484d]" />
                  Not Working
                </span>
                <span className="font-mono font-medium text-[#ededed] tabular-nums">
                  {kpis.notWorking}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Okupansi area */}
          <div className="rounded-xl bg-[#17171a] border border-white/[0.08] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#ededed]">
                Okupansi area · {currentCamera.name}
              </span>
              <span className="font-mono text-[#76767d] tabular-nums">
                {currentCameraZones.length} zona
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
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#202024] border border-white/[0.06] text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <svg
                        className="w-2 h-2 rounded-xs shrink-0"
                        viewBox="0 0 10 10"
                        aria-hidden="true"
                      >
                        <rect width="10" height="10" rx="2" fill={z.color} />
                      </svg>
                      <span className="text-[#ededed] truncate">
                        {z.code} · {z.name}
                      </span>
                    </div>
                    <div className="flex items-center font-mono text-[11px] tabular-nums shrink-0 ml-2">
                      {primary && badgeStyle ? (
                        <span
                          className={`px-2 py-0.5 rounded-md font-medium flex items-center gap-1.5 border ${badgeStyle.badge}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${badgeStyle.dot}`} />
                          {primary.label} {Math.round(primary.confidence * 100)}%
                        </span>
                      ) : (
                        <span className="text-[#76767d]">Standby</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card 4: Log deteksi */}
          <div className="rounded-xl bg-[#17171a] border border-white/[0.08] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#ededed]">
                Log deteksi
              </span>
              <span className="text-[#76767d] tabular-nums">
                Terbaru
              </span>
            </div>
            <div className="space-y-1.5 text-xs">
              {displayedEvents.slice(0, 2).map((evt) => {
                const badgeStyle = getLabelBadgeClasses(evt.label);
                return (
                  <div
                    key={evt.id}
                    className="flex items-center justify-between py-1.5 px-3 rounded-lg bg-[#202024] text-[11px] font-mono tabular-nums border border-white/[0.06]"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-[#76767d]">{evt.timestamp}</span>
                      <span className="text-[#ededed] truncate">
                        {evt.zoneLabel}
                      </span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded font-medium shrink-0 border ${badgeStyle.badge}`}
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
      <footer className="h-8 px-4 sm:px-5 bg-[#141416] border-t border-white/[0.08] flex items-center justify-between text-xs text-[#76767d] shrink-0 relative z-30 font-mono tabular-nums">
        <div className="flex items-center gap-2 truncate">
          <span className="text-[#a1a1a6]">Terbaru</span>
          <span>{latestEvent.timestamp}</span>
          <span className="text-[#ededed]">{latestEvent.zoneLabel}</span>
          <span className="text-[#a1a1a6]">· {latestEvent.label}</span>
        </div>
        <div className="text-[11px] text-[#76767d] hidden sm:flex items-center gap-2">
          <span>{activeModelLabel}</span>
          <span>·</span>
          <span>RAYIP</span>
        </div>
      </footer>
    </div>
  );
}

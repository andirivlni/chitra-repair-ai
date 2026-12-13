"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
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
import {
  formatLocalDateKey,
  formatLocalDateTimeClock,
  formatLocalTimeString,
} from "@/lib/date-utils";
import {
  getLabelTextColor,
  resolveBoxZone,
  summarizeDetections,
} from "@/lib/detection-utils";
import { DetectionBox } from "@/types/workshop";

export default function OverviewClient() {
  const { user, role, can, canMenu, isAuthenticated, logout } = useAuth();
  const {
    isLoading,
    zones,
    cameras,
    detectionsByCamera,
    events,
    logDetectionToDb,
    recordZoneDuration,
    activeModel,
    settings,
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
    Array<{
      id: string;
      timestamp: string;
      timestampIso?: string;
      zoneLabel: string;
      label: string;
    }>
  >([]);
  const [smartAlert, setSmartAlert] = useState<{
    key: string;
    title: string;
    detail: string;
    severity: "critical" | "warning";
    triggeredAt: string;
  } | null>(null);
  const [alertDismissedKey, setAlertDismissedKey] = useState<string | null>(
    null
  );
  const idleStreakByZoneRef = useRef<Map<string, number>>(new Map());
  const lowEffStreakRef = useRef<number>(0);
  const lastFeedPushRef = useRef<{
    ts: number;
    signature: string;
    cameraId: string;
  }>({
    ts: 0,
    signature: "",
    cameraId: "",
  });
  const lastDbPersistedRef = useRef<{
    ts: number;
    signature: string;
    cameraId: string;
  }>({
    ts: 0,
    signature: "",
    cameraId: "",
  });
  const zoneAccumRef = useRef<
    Map<string, { repairingSec: number; notRepairingSec: number }>
  >(new Map());
  const containerRef = useRef<HTMLDivElement>(null);

  const currentCamera =
    cameras.find((c) => c.id === selectedCameraId) ?? cameras[0];
  const secondaryCamera = cameras.find(
    (c) => c.id !== currentCamera.id && c.status === "online"
  );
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
      setClockText(formatLocalDateTimeClock());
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
  const activeModelLabel = activeModel.name;
  const canPersistTelemetry =
    canMenu("overview", "edit") &&
    isAuthenticated &&
    !isMobileFeedActive &&
    settings.dataMode !== "afi_vision";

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

      if (cameraSwitched || (changed && elapsed >= 1500)) {
        lastFeedPushRef.current = {
          ts: now,
          signature,
          cameraId: currentCamera.id,
        };
        const nowDate = new Date();
        setLiveFeedEvents((prev) => [
          {
            id: `live-${now}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: formatLocalTimeString(nowDate),
            timestampIso: nowDate.toISOString(),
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

  // Persist live detections to PostgreSQL as soon as auth & detections are ready
  useEffect(() => {
    if (isLoading || !canPersistTelemetry || cameraDetections.length === 0) {
      return;
    }

    const sorted = [...cameraDetections].sort((a, b) => {
      if (a.label === "Repairing" && b.label !== "Repairing") return -1;
      if (b.label === "Repairing" && a.label !== "Repairing") return 1;
      return b.confidence - a.confidence;
    });
    const primary = sorted[0];
    const matchedZone = resolveBoxZone(primary, currentCameraZones);
    const signature = `${currentCamera.id}|${matchedZone?.id ?? "none"}|${primary.label}|${cameraDetections.length}`;
    const now = Date.now();
    const prev = lastDbPersistedRef.current;
    const cameraSwitched = prev.cameraId !== currentCamera.id;
    const changed = prev.signature !== signature;
    const elapsed = now - prev.ts;

    if (cameraSwitched || (changed && elapsed >= 8000) || elapsed >= 30_000) {
      lastDbPersistedRef.current = {
        ts: now,
        signature,
        cameraId: currentCamera.id,
      };
      logDetectionToDb({
        cameraId: currentCamera.id,
        zoneId: matchedZone?.id,
        label: primary.label,
        confidence: primary.confidence,
        trackId: primary.trackId,
        durationSec: 10,
      });
    }
  }, [
    isLoading,
    canPersistTelemetry,
    cameraDetections,
    currentCamera.id,
    currentCameraZones,
    logDetectionToDb,
  ]);

  const latestDetectionsRef = useRef(cameraDetections);
  const latestZonesRef = useRef(currentCameraZones);
  useEffect(() => {
    latestDetectionsRef.current = cameraDetections;
    latestZonesRef.current = currentCameraZones;
  }, [cameraDetections, currentCameraZones]);

  // Periodically accumulate zone activity seconds and flush completed minutes to ShiftDuration
  useEffect(() => {
    if (isLoading || !canPersistTelemetry) return;

    const timer = setInterval(() => {
      const boxes = latestDetectionsRef.current;
      const camZones = latestZonesRef.current;
      if (boxes.length === 0 || camZones.length === 0) return;

      for (const z of camZones) {
        const inZone = boxes.filter(
          (d) => resolveBoxZone(d, camZones)?.id === z.id
        );
        if (inZone.length === 0) continue;

        const hasRepairing = inZone.some((d) => d.label === "Repairing");
        const bucket = zoneAccumRef.current.get(z.id) ?? {
          repairingSec: 0,
          notRepairingSec: 0,
        };
        if (hasRepairing) {
          bucket.repairingSec += 15;
        } else {
          bucket.notRepairingSec += 15;
        }

        const repMins = Math.floor(bucket.repairingSec / 60);
        const notRepMins = Math.floor(bucket.notRepairingSec / 60);
        if (repMins > 0 || notRepMins > 0) {
          bucket.repairingSec -= repMins * 60;
          bucket.notRepairingSec -= notRepMins * 60;
          recordZoneDuration({
            zoneId: z.id,
            cameraId: currentCamera.id,
            date: formatLocalDateKey(),
            repairingMinutes: repMins,
            notRepairingMinutes: notRepMins,
          });
        }
        zoneAccumRef.current.set(z.id, bucket);
      }
    }, 15_000);

    return () => clearInterval(timer);
  }, [isLoading, canPersistTelemetry, currentCamera.id, recordZoneDuration]);

  const kpis = useMemo(
    () => summarizeDetections(cameraDetections),
    [cameraDetections]
  );

  const displayedEvents = useMemo(() => {
    const base =
      settings.dataMode === "afi_vision"
        ? events
        : events.length > 0 && canPersistTelemetry
        ? events
        : liveFeedEvents.length > 0
        ? liveFeedEvents
        : events;

    return base.map((evt) => ({
      ...evt,
      displayTime: evt.timestampIso
        ? formatLocalTimeString(new Date(evt.timestampIso))
        : evt.timestamp,
    }));
  }, [settings.dataMode, events, canPersistTelemetry, liveFeedEvents]);

  const latestEvent = displayedEvents[0] ?? null;

  const gaugeColor =
    kpis.ratio >= 75 ? "#4cc38a" : kpis.ratio >= 40 ? "#f18f38" : "#e5484d";

  // Smart Alert monitor: detect continuous idle zone (>= 20s) or sustained low efficiency (< 40% for >= 14s)
  useEffect(() => {
    if (isLoading) return;

    const timer = setInterval(() => {
      const boxes = latestDetectionsRef.current;
      const camZones = latestZonesRef.current;
      const streaks = idleStreakByZoneRef.current;

      let alertedZone: { label: string; sec: number } | null = null;
      for (const z of camZones) {
        const inZone = boxes.filter(
          (d) => resolveBoxZone(d, camZones)?.id === z.id
        );
        const hasIdle = inZone.some(
          (d) => d.label === "Not Working" || d.label === "Not Repairing"
        );
        const hasRepairing = inZone.some((d) => d.label === "Repairing");
        const nextSec = hasIdle && !hasRepairing ? (streaks.get(z.id) ?? 0) + 2 : 0;
        streaks.set(z.id, nextSec);
        if (nextSec >= 20 && (!alertedZone || nextSec > alertedZone.sec)) {
          alertedZone = { label: `${z.code} • ${z.name}`, sec: nextSec };
        }
      }

      const summary = summarizeDetections(boxes);
      if (summary.total >= 2 && summary.ratio < 40) {
        lowEffStreakRef.current += 2;
      } else {
        lowEffStreakRef.current = 0;
      }

      if (alertedZone) {
        const key = `idle-${alertedZone.label}`;
        if (alertDismissedKey !== key) {
          setSmartAlert({
            key,
            title: `Idle Terdeteksi · ${alertedZone.label}`,
            detail: `Aktivitas Not Working berlangsung ${alertedZone.sec} detik berturut-turut.`,
            severity: "critical",
            triggeredAt: formatLocalTimeString(),
          });
        }
      } else if (lowEffStreakRef.current >= 14) {
        const key = `eff-${currentCamera.id}`;
        if (alertDismissedKey !== key) {
          setSmartAlert({
            key,
            title: `Efisiensi Rendah · ${currentCamera.name}`,
            detail: `Rasio repairing berada di ${summary.ratio}% (di bawah ambang 40%).`,
            severity: "warning",
            triggeredAt: formatLocalTimeString(),
          });
        }
      } else {
        setSmartAlert(null);
        if (alertDismissedKey !== null) {
          setAlertDismissedKey(null);
        }
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [isLoading, currentCamera.id, currentCamera.name, alertDismissedKey]);

  const hasLiveFrameOrDbData = !isLoading;

  return (
    <div
      ref={containerRef}
      className="min-h-screen lg:h-screen w-full overflow-x-hidden lg:overflow-hidden bg-[#0f0f11] text-[#ededed] flex flex-col font-sans select-none"
    >
      {/* Top Operations Header Bar */}
      <header className="sticky top-0 lg:relative z-40 h-14 px-3 lg:px-4 bg-[#141416] border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
        {/* Brand & Active Camera */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="bg-[#17181d] h-8 px-2.5 rounded-lg border border-white/[0.08] flex items-center shrink-0">
            <img
              src="/rayip-logo.png"
              alt="RAYIP"
              className="h-5 w-auto object-contain"
            />
          </div>
          <div className="h-4 w-px bg-white/[0.08] hidden sm:block shrink-0" />
          <div className="min-w-0 leading-tight">
            <div className="text-[13px] font-medium text-[#ededed] truncate max-w-[160px] xl:max-w-[210px]">
              Workshop Repair Monitoring
            </div>
            <div className="text-xs text-[#76767d] flex items-center gap-1.5 truncate mt-0.5 tabular-nums">
              <span className="text-[#a1a1a6] truncate">
                {currentCamera.name} · {currentCamera.location}
              </span>
              <span className="inline-flex items-center gap-1 text-[#4cc38a] shrink-0">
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

        {/* Center Controls: Camera Selector + Overlay Toggles + Dual View (visible from lg / 1024px) */}
        <div className="hidden lg:flex items-center gap-1.5 shrink-0">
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
                    className={`h-7 flex items-center gap-1.5 px-2.5 rounded-md font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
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
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right font-mono text-xs leading-tight hidden 2xl:block mr-1 tabular-nums">
            <div className="text-[#ededed]">{clockText}</div>
            <div className="text-[11px] text-[#76767d]">Real-time</div>
          </div>

          {can("cv:configure") && (
            <Link
              href="/cv-config"
              prefetch={true}
              title="Pengaturan & Studio"
              className="h-8 w-8 flex items-center justify-center rounded-lg bg-[#0f0f11] border border-white/[0.08] hover:bg-[#202024] text-[#a1a1a6] hover:text-[#ededed] transition-colors duration-150 shrink-0"
            >
              <SlidersHorizontal className="w-4 h-4" strokeWidth={1.5} />
            </Link>
          )}

          {user && (
            <div className="h-8 hidden xl:flex items-center gap-2 px-2.5 rounded-lg bg-[#0f0f11] border border-white/[0.08] text-xs shrink-0">
              <span className="text-[#ededed] max-w-[84px] truncate">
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
            className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-[#0f0f11] hover:bg-[#202024] border border-white/[0.08] text-[#a1a1a6] hover:text-[#ededed] text-xs font-medium cursor-pointer transition-colors duration-150 shrink-0 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
            <span className="hidden xl:inline">Logout</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Keluar fullscreen" : "Layar penuh"}
            className="h-8 flex items-center gap-1.5 px-2.5 xl:px-3 rounded-lg bg-[#ededed] hover:bg-white text-[#141416] text-xs font-medium cursor-pointer transition-colors duration-150 shrink-0 whitespace-nowrap"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                <span className="hidden xl:inline">Normal</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                <span className="hidden xl:inline">Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Mobile / Narrow Tablet Control Strip (< 1024px) */}
      <div className="flex lg:hidden flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#141416] border-b border-white/[0.08] sticky top-14 z-30 shrink-0">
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
                  className={`h-7 flex items-center gap-1.5 px-2.5 rounded-md font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                    isActive
                      ? "bg-[#f18f38] text-[#141416]"
                      : "text-[#a1a1a6] hover:text-[#ededed]"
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

        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setShowZones((v) => !v)}
            className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border cursor-pointer transition-colors ${
              showZones
                ? "bg-[#202024] text-[#ededed] border-white/[0.14]"
                : "bg-[#0f0f11] text-[#a1a1a6] border-white/[0.08]"
            }`}
          >
            <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Zona</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDetections((v) => !v)}
            className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border cursor-pointer transition-colors ${
              showDetections
                ? "bg-[#202024] text-[#ededed] border-white/[0.14]"
                : "bg-[#0f0f11] text-[#a1a1a6] border-white/[0.08]"
            }`}
          >
            <Scan className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Deteksi</span>
          </button>

          <Link
            href="/live-cctv"
            prefetch={true}
            className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-[#0f0f11] border border-white/[0.08] text-[#a1a1a6] hover:text-[#ededed]"
          >
            <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Dual View</span>
          </Link>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row p-3 gap-3 relative z-10">
        {/* Left: Primary CCTV Monitor */}
        <div className="flex-1 min-w-0 min-h-[260px] lg:min-h-0 bg-black rounded-xl border border-white/[0.08] overflow-hidden relative flex flex-col">
          <div className="relative w-full h-full flex-1 min-h-0">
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
              modelLabel={isLoading ? "Memuat..." : activeModelLabel}
              onDetectionsChange={handleLiveDetections}
            />

            {/* Picture-in-Picture Thumbnail for Secondary Camera */}
            {secondaryCamera && showPip && (
              <div
                onClick={() => setSelectedCameraId(secondaryCamera.id)}
                title={`Beralih ke ${secondaryCamera.name} · ${secondaryCamera.location}`}
                className="absolute bottom-3 right-3 w-40 sm:w-48 xl:w-52 aspect-video rounded-lg overflow-hidden border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.45)] bg-[#141416] cursor-pointer group hover:border-white/30 transition-colors duration-150 z-20"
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

                <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-1.5 text-[11px] font-medium text-[#ededed]">
                  <span className="truncate">{secondaryCamera.location}</span>
                  <span className="text-[11px] text-[#ededed] bg-[#141416]/90 px-2 py-0.5 rounded border border-white/15 flex items-center gap-1 group-hover:bg-[#f18f38] group-hover:text-[#141416] group-hover:border-[#f18f38] transition-colors duration-150 shrink-0">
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

        {/* Right: Unified Operations Telemetry Panel */}
        <aside className="w-full lg:w-[300px] xl:w-[336px] 2xl:w-[364px] shrink-0 rounded-xl bg-[#141416] border border-white/[0.08] flex flex-col divide-y divide-white/[0.08] lg:overflow-y-auto">
          {/* Section 1: Efisiensi workshop */}
          <section className="p-4 space-y-3">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[#76767d]">
              <span className="font-medium">Efisiensi workshop</span>
              <span className="font-mono tabular-nums">Target ≥ 75%</span>
            </div>

            {!hasLiveFrameOrDbData ? (
              <div className="space-y-3 animate-pulse">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="h-8 w-24 rounded bg-white/[0.06]" />
                  <div className="h-4 w-16 rounded bg-white/[0.06]" />
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/[0.06]" />
              </div>
            ) : (
              <>
                <div className="flex items-baseline justify-between gap-3">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-[32px] font-semibold tracking-tight text-[#ededed] tabular-nums leading-none">
                      {kpis.ratio}%
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        kpis.total === 0
                          ? "text-[#76767d]"
                          : kpis.ratio >= 75
                          ? "text-[#4cc38a]"
                          : kpis.ratio >= 40
                          ? "text-[#f18f38]"
                          : "text-[#e5484d]"
                      }`}
                    >
                      {kpis.total === 0
                        ? "Menunggu"
                        : kpis.ratio >= 75
                        ? "Di atas target"
                        : "Di bawah target"}
                    </span>
                  </div>
                  <span className="text-xs text-[#a1a1a6] font-mono tabular-nums">
                    {kpis.repairing}/{kpis.total} aktif
                  </span>
                </div>

                <div className="relative h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full transition-[width] duration-300 ease-out"
                    style={{
                      width: `${Math.min(100, kpis.ratio)}%`,
                      backgroundColor: gaugeColor,
                    }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-px bg-white/35"
                    style={{ left: "75%" }}
                    title="Target 75%"
                  />
                </div>

                {smartAlert && (
                  <div
                    className={`rounded-lg border p-2.5 text-xs flex items-start justify-between gap-2 ${
                      smartAlert.severity === "critical"
                        ? "bg-rose-500/10 border-rose-500/30 text-rose-200"
                        : "bg-amber-500/10 border-amber-500/30 text-amber-200"
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          smartAlert.severity === "critical"
                            ? "text-rose-400"
                            : "text-amber-400"
                        }`}
                        strokeWidth={1.75}
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-medium truncate">
                          {smartAlert.title}
                        </div>
                        <div className="text-[11px] opacity-85 leading-snug">
                          {smartAlert.detail}{" "}
                          <span className="font-mono opacity-75">
                            ({smartAlert.triggeredAt})
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAlertDismissedKey(smartAlert.key);
                        setSmartAlert(null);
                      }}
                      title="Tutup peringatan"
                      className="p-0.5 rounded hover:bg-white/10 shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Section 2: Distribusi aktivitas */}
          <section className="p-4 space-y-3">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[#76767d]">
              <span className="font-medium">Aktivitas mekanik</span>
              <span className="font-mono text-[#a1a1a6] tabular-nums normal-case">
                {!hasLiveFrameOrDbData ? "..." : `${kpis.total} terdeteksi`}
              </span>
            </div>

            {!hasLiveFrameOrDbData ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-1.5 w-full rounded-full bg-white/[0.06]" />
                <div className="grid grid-cols-2 gap-x-5 gap-y-2">
                  <div className="h-4 rounded bg-white/[0.06]" />
                  <div className="h-4 rounded bg-white/[0.06]" />
                  <div className="h-4 rounded bg-white/[0.06]" />
                  <div className="h-4 rounded bg-white/[0.06]" />
                </div>
              </div>
            ) : (
              <>
                <svg
                  className="w-full h-1.5 rounded-full bg-white/[0.06] block overflow-hidden"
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
                            <rect
                              x={wRep}
                              y={0}
                              width={wMov}
                              height={10}
                              fill="#7c3aed"
                            >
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
                    <rect x={0} y={0} width={100} height={10} fill="transparent" />
                  )}
                </svg>

                <div className="grid grid-cols-2 gap-x-5 gap-y-2 text-xs pt-0.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[#a1a1a6]">
                      <span className="w-1.5 h-1.5 rounded-xs bg-[#0089b6]" />
                      Repairing
                    </span>
                    <span className="font-mono font-medium text-[#ededed] tabular-nums">
                      {kpis.repairing}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[#a1a1a6]">
                      <span className="w-1.5 h-1.5 rounded-xs bg-violet-500" />
                      Moving Tire
                    </span>
                    <span className="font-mono font-medium text-[#ededed] tabular-nums">
                      {kpis.movingTire}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[#a1a1a6]">
                      <span className="w-1.5 h-1.5 rounded-xs bg-amber-500" />
                      Sweeping
                    </span>
                    <span className="font-mono font-medium text-[#ededed] tabular-nums">
                      {kpis.sweeping}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[#a1a1a6]">
                      <span className="w-1.5 h-1.5 rounded-xs bg-[#e5484d]" />
                      Not Working
                    </span>
                    <span className="font-mono font-medium text-[#ededed] tabular-nums">
                      {kpis.notWorking}
                    </span>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* Section 3: Okupansi area */}
          <section className="p-4 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[#76767d]">
              <span className="font-medium">
                Okupansi area · {currentCamera.name}
              </span>
              <span className="font-mono tabular-nums normal-case">
                {isLoading ? "..." : `${currentCameraZones.length} zona`}
              </span>
            </div>

            {isLoading ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-6 rounded bg-white/[0.06]" />
                <div className="h-6 rounded bg-white/[0.06]" />
              </div>
            ) : currentCameraZones.length === 0 ? (
              <div className="flex items-center justify-between py-2 text-xs text-[#76767d]">
                <span>Belum ada zona pada {currentCamera.name}</span>
                {can("zones:edit") && (
                  <Link
                    href="/zona"
                    className="text-[#f18f38] hover:underline font-medium"
                  >
                    Atur zona
                  </Link>
                )}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {currentCameraZones.map((z) => {
                  const inZone = cameraDetections.filter(
                    (d) => resolveBoxZone(d, currentCameraZones)?.id === z.id
                  );
                  const sortedInZone = [...inZone].sort((a, b) => {
                    if (a.label === "Repairing" && b.label !== "Repairing")
                      return -1;
                    if (b.label === "Repairing" && a.label !== "Repairing")
                      return 1;
                    return b.confidence - a.confidence;
                  });
                  const primary = sortedInZone[0];

                  return (
                    <div
                      key={z.id}
                      className="flex items-center justify-between py-2 first:pt-0.5 last:pb-0.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-1 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: z.color }}
                        />
                        <span className="text-[#ededed] truncate">
                          {z.code} · {z.name}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums shrink-0 ml-2">
                        {primary ? (
                          <span className={getLabelTextColor(primary.label)}>
                            {primary.label} {Math.round(primary.confidence * 100)}
                            %
                          </span>
                        ) : (
                          <span className="text-[#52525b]">Standby</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section 4: Log deteksi */}
          <section className="p-4 flex-1 min-h-0 flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[#76767d]">
              <span className="font-medium">Log deteksi</span>
              <Link
                href="/laporan"
                className="font-mono normal-case text-[#76767d] hover:text-[#ededed] transition-colors"
              >
                Riwayat →
              </Link>
            </div>
            {isLoading ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-5 rounded bg-white/[0.06]" />
                <div className="h-5 rounded bg-white/[0.06]" />
                <div className="h-5 rounded bg-white/[0.06]" />
              </div>
            ) : displayedEvents.length === 0 ? (
              <div className="py-2 text-xs text-[#76767d]">
                Menunggu log deteksi...
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] text-[11px] font-mono tabular-nums">
                {displayedEvents.slice(0, 5).map((evt) => (
                  <div
                    key={evt.id}
                    className="flex items-center justify-between py-1.5 first:pt-0.5 gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[#76767d] shrink-0">
                        {evt.displayTime}
                      </span>
                      <span className="text-[#a1a1a6] truncate">
                        {evt.zoneLabel}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 font-medium ${getLabelTextColor(evt.label)}`}
                    >
                      {evt.label}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* Bottom Status Bar */}
      <footer className="h-8 px-4 sm:px-5 bg-[#141416] border-t border-white/[0.08] flex items-center justify-between text-xs text-[#76767d] shrink-0 relative z-30 font-mono tabular-nums">
        <div className="flex items-center gap-2 truncate">
          <span className="text-[#a1a1a6]">Terbaru</span>
          {isLoading ? (
            <span className="text-[#76767d]">Memuat data...</span>
          ) : latestEvent ? (
            <>
              <span>{latestEvent.displayTime}</span>
              <span className="text-[#ededed]">{latestEvent.zoneLabel}</span>
              <span className="text-[#a1a1a6]">· {latestEvent.label}</span>
            </>
          ) : (
            <span className="text-[#76767d]">Menunggu deteksi</span>
          )}
        </div>
        <div className="text-[11px] text-[#76767d] hidden sm:flex items-center gap-2">
          <span>{isLoading ? "..." : activeModelLabel}</span>
          <span>·</span>
          <span>RAYIP</span>
        </div>
      </footer>
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Columns2,
  Layers,
  Maximize2,
  Minimize2,
  Scan,
  WifiOff,
  X,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { CctvCanvas } from "@/components/CctvCanvas";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import { formatLocalTimeString } from "@/lib/date-utils";
import {
  getLabelTextColor,
  resolveBoxZone,
  summarizeDetections,
} from "@/lib/detection-utils";
import { DetectionBox } from "@/types/workshop";

interface TelemetryEntry {
  active: boolean;
  deviceName: string | null;
  boxes: DetectionBox[];
}

export default function LiveCctvClient() {
  const { isAuthenticated } = useAuth();
  const { isLoading, cameras, zones, detectionsByCamera, events, activeModel } =
    useWorkshop();
  const wallRef = useRef<HTMLDivElement>(null);

  const [showZones, setShowZones] = useState(false);
  const [showDetections, setShowDetections] = useState(true);
  const [focusedCamId, setFocusedCamId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [telemetryByCam, setTelemetryByCam] = useState<
    Record<string, TelemetryEntry>
  >({});
  const [liveBoxesByCam, setLiveBoxesByCam] = useState<
    Record<string, DetectionBox[]>
  >({});
  const [smartAlert, setSmartAlert] = useState<{
    key: string;
    title: string;
    detail: string;
    triggeredAt: string;
  } | null>(null);
  const [alertDismissedKey, setAlertDismissedKey] = useState<string | null>(
    null
  );
  const idleStreakByZoneRef = useRef<Map<string, number>>(new Map());

  const activeCameras = useMemo(
    () => cameras.filter((c) => c.id !== "cctv-03"),
    [cameras]
  );
  const activeCameraIdsKey = activeCameras.map((c) => c.id).join(",");
  const onlineCount = activeCameras.filter((c) => c.status === "online").length;
  const activeModelLabel = activeModel.name;

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!wallRef.current) return;
    if (!document.fullscreenElement) {
      await wallRef.current.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  };

  useEffect(() => {
    if (!isAuthenticated || !activeCameraIdsKey) return;
    let cancelled = false;
    const camIds = activeCameraIdsKey.split(",").filter(Boolean);

    const pollAll = () => {
      Promise.all(
        camIds.map(async (id) => {
          try {
            const res = await fetch(
              `/api/mobile-telemetry?cameraId=${encodeURIComponent(id)}`,
              { cache: "no-store", credentials: "include" }
            );
            if (!res.ok) return null;
            const data = await res.json();
            if (!data?.ok) return null;
            return {
              id,
              entry: {
                active: Boolean(data.active),
                deviceName: data.deviceName ?? null,
                boxes: Array.isArray(data.boxes) ? data.boxes : [],
              } as TelemetryEntry,
            };
          } catch {
            return null;
          }
        })
      ).then((results) => {
        if (cancelled) return;
        const next: Record<string, TelemetryEntry> = {};
        for (const r of results) {
          if (r) next[r.id] = r.entry;
        }
        setTelemetryByCam(next);
      });
    };

    pollAll();
    const timer = setInterval(pollAll, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isAuthenticated, activeCameraIdsKey]);

  const handleCamDetections = useCallback(
    (cameraId: string, boxes: DetectionBox[]) => {
      setLiveBoxesByCam((prev) => {
        if (prev[cameraId] === boxes) return prev;
        return { ...prev, [cameraId]: boxes };
      });
    },
    []
  );

  const visibleDetectionsByCam = useMemo(() => {
    const out: Record<string, DetectionBox[]> = {};
    for (const cam of activeCameras) {
      if (cam.status !== "online") {
        out[cam.id] = [];
        continue;
      }
      const telemetry = telemetryByCam[cam.id];
      const raw = telemetry?.active
        ? telemetry.boxes
        : liveBoxesByCam[cam.id] ?? detectionsByCamera[cam.id] ?? [];
      out[cam.id] = raw.filter(
        (b) => b.confidence >= activeModel.confidenceThreshold
      );
    }
    return out;
  }, [
    activeCameras,
    telemetryByCam,
    liveBoxesByCam,
    detectionsByCamera,
    activeModel.confidenceThreshold,
  ]);

  const combinedKpis = useMemo(() => {
    const allBoxes = activeCameras.flatMap(
      (cam) => visibleDetectionsByCam[cam.id] ?? []
    );
    return summarizeDetections(allBoxes);
  }, [activeCameras, visibleDetectionsByCam]);

  const latestVisibleRef = useRef(visibleDetectionsByCam);
  const latestCamerasRef = useRef(activeCameras);
  const latestZonesRef = useRef(zones);
  useEffect(() => {
    latestVisibleRef.current = visibleDetectionsByCam;
    latestCamerasRef.current = activeCameras;
    latestZonesRef.current = zones;
  }, [visibleDetectionsByCam, activeCameras, zones]);

  useEffect(() => {
    if (isLoading) return;
    const timer = setInterval(() => {
      const streaks = idleStreakByZoneRef.current;
      let triggered: { key: string; label: string; sec: number } | null = null;

      for (const cam of latestCamerasRef.current) {
        const camZones = latestZonesRef.current.filter(
          (z) => z.cameraId === cam.id
        );
        const boxes = latestVisibleRef.current[cam.id] ?? [];
        for (const z of camZones) {
          const inZone = boxes.filter(
            (b) => resolveBoxZone(b, camZones)?.id === z.id
          );
          const hasIdle = inZone.some(
            (b) => b.label === "Not Working" || b.label === "Not Repairing"
          );
          const hasRepairing = inZone.some((b) => b.label === "Repairing");
          const nextSec =
            hasIdle && !hasRepairing ? (streaks.get(z.id) ?? 0) + 2 : 0;
          streaks.set(z.id, nextSec);
          if (nextSec >= 20 && (!triggered || nextSec > triggered.sec)) {
            triggered = {
              key: z.id,
              label: `${cam.name} · ${z.code} (${z.name})`,
              sec: nextSec,
            };
          }
        }
      }

      if (triggered) {
        if (alertDismissedKey !== triggered.key) {
          setSmartAlert({
            key: triggered.key,
            title: `Smart Alert Idle · ${triggered.label}`,
            detail: `Status Not Working berlangsung ${triggered.sec} detik berturut-turut.`,
            triggeredAt: formatLocalTimeString(),
          });
        }
      } else {
        setSmartAlert(null);
        if (alertDismissedKey !== null) setAlertDismissedKey(null);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [isLoading, alertDismissedKey]);

  const zoneOccupancyRows = useMemo(() => {
    return activeCameras.flatMap((cam) => {
      const camZones = zones.filter((z) => z.cameraId === cam.id);
      const boxes = visibleDetectionsByCam[cam.id] ?? [];
      return camZones.map((zone) => ({
        cameraName: cam.name,
        zone,
        count: boxes.filter((b) => resolveBoxZone(b, camZones)?.id === zone.id)
          .length,
      }));
    });
  }, [activeCameras, zones, visibleDetectionsByCam]);

  const displayedCameras = useMemo(() => {
    if (!focusedCamId) return activeCameras;
    const found = activeCameras.filter((c) => c.id === focusedCamId);
    return found.length > 0 ? found : activeCameras;
  }, [activeCameras, focusedCamId]);

  const isFocusMode = Boolean(focusedCamId && displayedCameras.length === 1);

  const shellCard = isFullscreen
    ? "bg-[#141416] border-white/[0.08] text-[#ededed]"
    : "bg-white border-black/[0.08] text-[#171717]";
  const mutedText = isFullscreen ? "text-[#76767d]" : "text-[#737373]";
  const subText = isFullscreen ? "text-[#a1a1a6]" : "text-[#525252]";
  const hairline = isFullscreen ? "border-white/[0.08]" : "border-black/[0.06]";
  const divider = isFullscreen ? "divide-white/[0.06]" : "divide-black/[0.06]";
  const skeletonBg = isFullscreen ? "bg-white/[0.06]" : "bg-[#f4f4f5]";

  const ratioTone = (ratio: number) => {
    if (isFullscreen) {
      return ratio >= 75
        ? "text-[#4cc38a]"
        : ratio >= 40
        ? "text-[#f18f38]"
        : "text-[#f87171]";
    }
    return ratio >= 75
      ? "text-emerald-600"
      : ratio >= 40
      ? "text-[#c26213]"
      : "text-rose-600";
  };

  return (
    <DashboardShell>
      <div
        ref={wallRef}
        className={
          isFullscreen
            ? "h-screen w-screen overflow-hidden flex flex-col gap-3 bg-[#0f0f11] p-4 text-[#ededed]"
            : "space-y-4"
        }
      >
        {/* Top Controls Bar */}
        <div
          className={`rounded-lg border px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${shellCard}`}
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h2 className="text-base font-medium tracking-[-0.01em]">
              Live Dual CCTV Monitoring
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-xs font-medium tabular-nums ${
                isFullscreen
                  ? "bg-[#1b1b1f] border-white/[0.08] text-[#ededed]"
                  : "bg-[#f4f4f5] border-black/[0.08] text-[#525252]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  onlineCount > 0 ? "bg-emerald-500" : "bg-[#a3a3a3]"
                }`}
              />
              {isLoading ? "..." : `${onlineCount}/${activeCameras.length} online`}
            </span>
            {isLoading ? (
              <span
                className={`h-4 w-32 rounded animate-pulse hidden sm:inline-block ${skeletonBg}`}
              />
            ) : (
              <span
                className={`text-xs font-mono hidden sm:inline tabular-nums ${mutedText}`}
              >
                {activeModelLabel} · conf{" "}
                {Math.round(activeModel.confidenceThreshold * 100)}%
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Dual / Focus Camera Switcher */}
            <div
              className={`h-8 flex items-center p-0.5 rounded-md border text-xs gap-0.5 ${
                isFullscreen
                  ? "bg-[#0f0f11] border-white/[0.08]"
                  : "bg-[#f4f4f5] border-black/[0.08]"
              }`}
            >
              <button
                type="button"
                onClick={() => setFocusedCamId(null)}
                className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded font-medium transition-colors duration-150 cursor-pointer ${
                  !focusedCamId
                    ? isFullscreen
                      ? "bg-[#202024] text-[#ededed]"
                      : "bg-white text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    : `${subText} hover:opacity-80`
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Dual</span>
              </button>
              {activeCameras.map((cam) => {
                const active = focusedCamId === cam.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => setFocusedCamId(cam.id)}
                    className={`h-7 px-2.5 rounded font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                      active
                        ? isFullscreen
                          ? "bg-[#202024] text-[#ededed]"
                          : "bg-white text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                        : `${subText} hover:opacity-80`
                    }`}
                  >
                    {cam.name}
                  </button>
                );
              })}
            </div>

            {/* Overlay Toggles */}
            <button
              type="button"
              onClick={() => setShowZones((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border transition-colors duration-150 cursor-pointer ${
                showZones
                  ? isFullscreen
                    ? "bg-[#202024] text-[#ededed] border-white/[0.16]"
                    : "bg-[#171717] text-white border-[#171717]"
                  : isFullscreen
                  ? "bg-[#141416] text-[#a1a1a6] border-white/[0.08] hover:bg-white/[0.04]"
                  : "bg-white text-[#525252] border-black/[0.08] hover:bg-[#f4f4f5]"
              }`}
            >
              <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Zona {showZones ? "ON" : "OFF"}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowDetections((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border transition-colors duration-150 cursor-pointer ${
                showDetections
                  ? isFullscreen
                    ? "bg-[#202024] text-[#ededed] border-white/[0.16]"
                    : "bg-[#171717] text-white border-[#171717]"
                  : isFullscreen
                  ? "bg-[#141416] text-[#a1a1a6] border-white/[0.08] hover:bg-white/[0.04]"
                  : "bg-white text-[#525252] border-black/[0.08] hover:bg-[#f4f4f5]"
              }`}
            >
              <Scan className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Deteksi {showDetections ? "ON" : "OFF"}</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title={
                isFullscreen ? "Keluar fullscreen" : "Mode TV Wall Fullscreen"
              }
              className={`h-8 w-8 flex items-center justify-center rounded-md border transition-colors duration-150 cursor-pointer ${
                isFullscreen
                  ? "bg-[#141416] border-white/[0.08] text-[#a1a1a6] hover:bg-white/[0.06]"
                  : "bg-white border-black/[0.08] text-[#525252] hover:bg-[#f4f4f5]"
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
            </button>
          </div>
        </div>

        {/* Camera Feeds Grid */}
        <div
          className={`grid gap-4 ${
            isFocusMode
              ? isFullscreen
                ? "grid-cols-1 flex-1 min-h-0"
                : "grid-cols-1"
              : "grid-cols-1 lg:grid-cols-2"
          }`}
        >
          {isLoading
            ? [0, 1].map((idx) => (
                <div
                  key={idx}
                  className={`rounded-lg border overflow-hidden flex flex-col animate-pulse ${shellCard}`}
                >
                  <div className={`px-3.5 py-2.5 border-b ${hairline}`}>
                    <div className={`h-4 w-44 rounded ${skeletonBg}`} />
                  </div>
                  <div className="p-2.5">
                    <div
                      className={`aspect-video rounded-md ${skeletonBg}`}
                    />
                  </div>
                  <div className={`px-3.5 py-2.5 border-t ${hairline}`}>
                    <div className={`h-3.5 w-60 rounded ${skeletonBg}`} />
                  </div>
                </div>
              ))
            : displayedCameras.map((cam) => {
                const camZones = zones.filter((z) => z.cameraId === cam.id);
                const telemetry = telemetryByCam[cam.id];
                const isMobile = Boolean(telemetry?.active);
                const camDetections = visibleDetectionsByCam[cam.id] ?? [];
                const kpi = summarizeDetections(camDetections);

                return (
                  <div
                    key={cam.id}
                    className={`rounded-lg border overflow-hidden flex flex-col ${shellCard} ${
                      isFullscreen && isFocusMode ? "h-full min-h-0" : ""
                    }`}
                  >
                    {/* Card Header */}
                    <div
                      className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0 ${hairline}`}
                    >
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            cam.status === "online"
                              ? "bg-emerald-500"
                              : "bg-[#a3a3a3]"
                          }`}
                        />
                        <span className="font-medium truncate">
                          {cam.name} · {cam.location}
                        </span>
                        <span
                          className={`text-[11px] font-mono shrink-0 ${mutedText}`}
                        >
                          {isMobile
                            ? "Mobile Live"
                            : cam.status === "online"
                            ? "Online"
                            : "Offline"}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-mono tabular-nums hidden sm:inline ${subText}`}
                        >
                          {kpi.total} mekanik ·{" "}
                          <span
                            className={`font-medium ${ratioTone(kpi.ratio)}`}
                          >
                            {kpi.ratio}%
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFocusedCamId(isFocusMode ? null : cam.id)
                          }
                          title={
                            isFocusMode
                              ? "Kembali ke Dual View"
                              : `Perbesar ${cam.name}`
                          }
                          className={`h-7 w-7 flex items-center justify-center rounded border transition-colors cursor-pointer ${
                            isFullscreen
                              ? "border-white/[0.08] text-[#a1a1a6] hover:bg-white/[0.06]"
                              : "border-black/[0.08] text-[#525252] hover:bg-[#f4f4f5]"
                          }`}
                        >
                          {isFocusMode ? (
                            <Minimize2
                              className="w-3.5 h-3.5"
                              strokeWidth={1.5}
                            />
                          ) : (
                            <Maximize2
                              className="w-3.5 h-3.5"
                              strokeWidth={1.5}
                            />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Video Frame */}
                    <div
                      className={`${
                        isFullscreen && isFocusMode
                          ? "flex-1 min-h-0 p-2 bg-black"
                          : "p-2.5"
                      }`}
                    >
                      {cam.status === "online" ? (
                        <CctvCanvas
                          cameraId={cam.id}
                          cameraName={cam.name}
                          streamUrl={cam.streamUrl}
                          zones={camZones}
                          detections={camDetections}
                          confidenceThreshold={activeModel.confidenceThreshold}
                          showZones={showZones}
                          showDetections={showDetections}
                          useExternalDetections={isMobile}
                          externalBadge={
                            isMobile
                              ? telemetry?.deviceName ?? "Mobile YOLO"
                              : undefined
                          }
                          modelLabel={activeModelLabel}
                          onDetectionsChange={(boxes) =>
                            handleCamDetections(cam.id, boxes)
                          }
                          fillContainer={isFullscreen && isFocusMode}
                          compact={!isFocusMode}
                        />
                      ) : (
                        <div className="aspect-video rounded-md bg-[#111113] text-[#a1a1a6] flex flex-col items-center justify-center text-xs gap-1.5 border border-black/[0.08]">
                          <WifiOff className="w-5 h-5" strokeWidth={1.5} />
                          <span>Kamera offline / belum terhubung ke stream</span>
                        </div>
                      )}
                    </div>

                    {/* Per-Camera Live Breakdown */}
                    <div
                      className={`px-3.5 py-2 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0 ${hairline} ${
                        isFullscreen ? "bg-[#141416]" : "bg-[#fafafa]"
                      }`}
                    >
                      <div
                        className={`flex flex-wrap items-center gap-3 font-mono tabular-nums ${subText}`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                          Repairing{" "}
                          <strong className="font-semibold">
                            {kpi.repairing}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                          Moving{" "}
                          <strong className="font-semibold">
                            {kpi.movingTire}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          Sweeping{" "}
                          <strong className="font-semibold">
                            {kpi.sweeping}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          Idle{" "}
                          <strong className="font-semibold">
                            {kpi.notWorking}
                          </strong>
                        </span>
                      </div>

                      <span className={`font-mono tabular-nums ${mutedText}`}>
                        {camZones.length} zona
                      </span>
                    </div>
                  </div>
                );
              })}
        </div>

        {/* Smart Alert Banner (Idle / Zona) */}
        {smartAlert && (
          <div
            className={`rounded-lg border px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${
              isFullscreen
                ? "bg-rose-500/10 border-rose-500/30 text-rose-200"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${
                  isFullscreen ? "text-rose-400" : "text-rose-600"
                }`}
                strokeWidth={1.75}
              />
              <div className="truncate">
                <span className="font-medium">{smartAlert.title}</span>
                <span className="mx-1.5 opacity-60">·</span>
                <span>{smartAlert.detail}</span>
                <span className="ml-1.5 font-mono opacity-75">
                  ({smartAlert.triggeredAt})
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setAlertDismissedKey(smartAlert.key);
                setSmartAlert(null);
              }}
              className="p-1 rounded hover:bg-black/5 cursor-pointer shrink-0"
              title="Tutup peringatan"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          </div>
        )}

        {/* Bottom Operations Summary (Dual Mode) */}
        {!isFocusMode && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Combined Summary */}
            <div
              className={`lg:col-span-4 rounded-lg border p-4 space-y-3 ${shellCard}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium inline-flex items-center gap-1.5">
                  <Activity
                    className="w-3.5 h-3.5 text-[#f18f38]"
                    strokeWidth={1.5}
                  />
                  Ringkasan Gabungan (2 Bay)
                </span>
                <span
                  className={`text-xs font-mono tabular-nums ${mutedText}`}
                >
                  {isLoading ? "..." : `${combinedKpis.total} mekanik`}
                </span>
              </div>

              {isLoading ? (
                <div className="space-y-3 animate-pulse">
                  <div className={`h-7 w-28 rounded ${skeletonBg}`} />
                  <div className={`h-2 w-full rounded-full ${skeletonBg}`} />
                  <div className="grid grid-cols-2 gap-2">
                    <div className={`h-4 rounded ${skeletonBg}`} />
                    <div className={`h-4 rounded ${skeletonBg}`} />
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`text-2xl font-semibold font-mono tabular-nums ${ratioTone(
                        combinedKpis.ratio
                      )}`}
                    >
                      {combinedKpis.ratio}%
                    </span>
                    <span className={`text-xs ${mutedText}`}>
                      rasio repairing aktif
                    </span>
                  </div>

                  <div
                    className={`h-2 rounded-full overflow-hidden flex ${
                      isFullscreen ? "bg-[#202024]" : "bg-[#f4f4f5]"
                    }`}
                  >
                    {combinedKpis.total > 0 ? (
                      <>
                        <div
                          className="h-full bg-sky-500 transition-all duration-300"
                          style={{
                            width: `${
                              (combinedKpis.repairing / combinedKpis.total) * 100
                            }%`,
                          }}
                        />
                        <div
                          className="h-full bg-violet-500 transition-all duration-300"
                          style={{
                            width: `${
                              (combinedKpis.movingTire / combinedKpis.total) *
                              100
                            }%`,
                          }}
                        />
                        <div
                          className="h-full bg-amber-500 transition-all duration-300"
                          style={{
                            width: `${
                              (combinedKpis.sweeping / combinedKpis.total) * 100
                            }%`,
                          }}
                        />
                        <div
                          className="h-full bg-rose-500 transition-all duration-300"
                          style={{
                            width: `${
                              (combinedKpis.notWorking / combinedKpis.total) *
                              100
                            }%`,
                          }}
                        />
                      </>
                    ) : null}
                  </div>

                  <div
                    className={`grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono tabular-nums ${subText}`}
                  >
                    <div className="flex justify-between">
                      <span>Repairing</span>
                      <span className="font-medium">
                        {combinedKpis.repairing}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Moving Tire</span>
                      <span className="font-medium">
                        {combinedKpis.movingTire}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Sweeping</span>
                      <span className="font-medium">
                        {combinedKpis.sweeping}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Not Working</span>
                      <span className="font-medium">
                        {combinedKpis.notWorking}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Active Zone Occupancy */}
            <div
              className={`lg:col-span-4 rounded-lg border p-4 space-y-2.5 ${shellCard}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Okupansi Zona Aktif</span>
                <span
                  className={`text-[11px] font-mono tabular-nums ${mutedText}`}
                >
                  {isLoading ? "..." : `${zoneOccupancyRows.length} zona`}
                </span>
              </div>

              {isLoading ? (
                <div className="space-y-2 animate-pulse">
                  <div className={`h-5 rounded ${skeletonBg}`} />
                  <div className={`h-5 rounded ${skeletonBg}`} />
                  <div className={`h-5 rounded ${skeletonBg}`} />
                </div>
              ) : (
                <div className={`divide-y ${divider}`}>
                  {zoneOccupancyRows.length === 0 ? (
                    <div className={`text-xs py-2 ${mutedText}`}>
                      Belum ada zona terkonfigurasi.
                    </div>
                  ) : (
                    zoneOccupancyRows
                      .slice(0, 5)
                      .map(({ cameraName, zone, count }) => (
                        <div
                          key={zone.id}
                          className="py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: zone.color }}
                            />
                            <span
                              className={`text-[11px] font-mono shrink-0 ${mutedText}`}
                            >
                              {cameraName}
                            </span>
                            <span className="truncate">{zone.name}</span>
                          </div>
                          <span
                            className={`font-mono text-[11px] tabular-nums shrink-0 ${subText}`}
                          >
                            {count} org
                          </span>
                        </div>
                      ))
                  )}
                </div>
              )}
            </div>

            {/* Recent Cross-Camera Detection Events */}
            <div
              className={`lg:col-span-4 rounded-lg border p-4 space-y-2.5 ${shellCard}`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Log Deteksi Terbaru</span>
                <span className={`text-[11px] ${mutedText}`}>Lintas kamera</span>
              </div>

              {isLoading ? (
                <div className="space-y-2 animate-pulse">
                  <div className={`h-5 rounded ${skeletonBg}`} />
                  <div className={`h-5 rounded ${skeletonBg}`} />
                  <div className={`h-5 rounded ${skeletonBg}`} />
                </div>
              ) : (
                <div className={`divide-y ${divider}`}>
                  {events.length === 0 ? (
                    <div className={`text-xs py-2 ${mutedText}`}>
                      Menunggu event deteksi masuk...
                    </div>
                  ) : (
                    events.slice(0, 5).map((evt) => {
                      const displayTime = evt.timestampIso
                        ? formatLocalTimeString(new Date(evt.timestampIso))
                        : evt.timestamp;
                      return (
                        <div
                          key={evt.id}
                          className="py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`font-mono text-[11px] tabular-nums shrink-0 ${mutedText}`}
                            >
                              {displayTime}
                            </span>
                            <span className={`truncate ${subText}`}>
                              {evt.cameraName ?? evt.cameraId ?? "CCTV"} ·{" "}
                              {evt.zoneLabel}
                            </span>
                          </div>
                          <span
                            className={`text-[11px] font-medium shrink-0 ${getLabelTextColor(
                              evt.label,
                              isFullscreen ? "dark" : "light"
                            )}`}
                          >
                            {evt.label}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}

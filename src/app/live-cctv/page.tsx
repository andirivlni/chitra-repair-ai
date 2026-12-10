"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Columns2,
  Layers,
  Maximize2,
  Minimize2,
  Scan,
  WifiOff,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { CctvCanvas } from "@/components/CctvCanvas";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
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

export default function LiveCctvPage() {
  const { isAuthenticated } = useAuth();
  const { cameras, zones, detectionsByCamera, events, activeModel } =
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

  const activeCameras = useMemo(
    () => cameras.filter((c) => c.id !== "cctv-03"),
    [cameras]
  );
  const activeCameraIdsKey = activeCameras.map((c) => c.id).join(",");
  const onlineCount = activeCameras.filter((c) => c.status === "online").length;
  const activeModelLabel = activeModel.fileName ?? activeModel.name;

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
  const combinedGaugeColor =
    combinedKpis.ratio >= 75
      ? "text-[#4cc38a]"
      : combinedKpis.ratio >= 40
      ? "text-[#f18f38]"
      : "text-[#f87171]";

  return (
    <DashboardShell tvFit>
      <div
        ref={wallRef}
        className={`h-full min-h-0 flex flex-col gap-3 bg-[#0f0f11] text-[#ededed] ${
          isFullscreen
            ? "p-4"
            : "rounded-xl border border-black/[0.12] p-3 lg:overflow-hidden"
        }`}
      >
        {/* Dark Operations Toolbar */}
        <div className="px-3.5 py-2.5 rounded-lg bg-[#141416] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h2 className="text-sm font-medium text-[#ededed] tracking-[-0.01em]">
              Dual CCTV Operations
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#1b1b1f] border border-white/[0.08] text-[11px] font-medium text-[#ededed] tabular-nums">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  onlineCount > 0 ? "bg-[#4cc38a]" : "bg-[#76767d]"
                }`}
              />
              {onlineCount}/{activeCameras.length} online
            </span>
            <span className="text-[11px] text-[#76767d] font-mono hidden sm:inline tabular-nums">
              {activeModelLabel} · conf{" "}
              {Math.round(activeModel.confidenceThreshold * 100)}%
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Dual / Focus Camera Selector */}
            <div className="h-8 flex items-center bg-[#0f0f11] p-0.5 rounded-lg border border-white/[0.08] text-xs gap-0.5">
              <button
                type="button"
                onClick={() => setFocusedCamId(null)}
                className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md font-medium transition-colors duration-150 cursor-pointer ${
                  !focusedCamId
                    ? "bg-[#f18f38] text-[#141416]"
                    : "text-[#a1a1a6] hover:text-[#ededed] hover:bg-white/[0.04]"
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
                    className={`h-7 px-2.5 rounded-md font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-[#f18f38] text-[#141416]"
                        : "text-[#a1a1a6] hover:text-[#ededed] hover:bg-white/[0.04]"
                    }`}
                  >
                    {cam.name}
                  </button>
                );
              })}
            </div>

            {/* Overlay Toggles */}
            <div className="h-8 flex items-center bg-[#0f0f11] p-0.5 rounded-lg border border-white/[0.08] text-xs gap-0.5">
              <button
                type="button"
                onClick={() => setShowZones((v) => !v)}
                className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md font-medium cursor-pointer transition-colors duration-150 ${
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
                className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md font-medium cursor-pointer transition-colors duration-150 ${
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
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? "Keluar fullscreen" : "Layar penuh TV Wall"}
              className="h-8 w-8 flex items-center justify-center rounded-lg border border-white/[0.08] bg-[#141416] text-[#a1a1a6] hover:text-[#ededed] hover:bg-white/[0.06] cursor-pointer transition-colors duration-150"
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
          className={`grid gap-3 min-h-0 ${
            isFocusMode ? "grid-cols-1 flex-1" : "grid-cols-1 lg:grid-cols-2 shrink-0"
          }`}
        >
          {displayedCameras.map((cam) => {
            const camZones = zones.filter((z) => z.cameraId === cam.id);
            const telemetry = telemetryByCam[cam.id];
            const isMobile = Boolean(telemetry?.active);
            const camDetections = visibleDetectionsByCam[cam.id] ?? [];
            const kpi = summarizeDetections(camDetections);

            return (
              <div
                key={cam.id}
                className={`bg-[#141416] rounded-lg border border-white/[0.08] overflow-hidden flex flex-col min-h-0 ${
                  isFocusMode ? "h-full" : ""
                }`}
              >
                {/* Monitor Top Bar */}
                <div className="h-9 px-3 bg-[#17171a] border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0 text-xs">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        cam.status === "online" ? "bg-[#4cc38a]" : "bg-[#76767d]"
                      }`}
                    />
                    <span className="font-medium text-[#ededed] truncate">
                      {cam.name} · {cam.location}
                    </span>
                    <span className="text-[11px] font-mono text-[#76767d] shrink-0">
                      {isMobile
                        ? "Mobile Live"
                        : cam.status === "online"
                        ? "Online"
                        : "Offline"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono text-[#a1a1a6] tabular-nums hidden sm:inline">
                      {kpi.total} mekanik ·{" "}
                      <span
                        className={
                          kpi.ratio >= 75
                            ? "text-[#4cc38a]"
                            : kpi.ratio >= 40
                            ? "text-[#f18f38]"
                            : "text-[#f87171]"
                        }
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
                          : `Fokus ke ${cam.name}`
                      }
                      className="h-6 w-6 flex items-center justify-center rounded border border-white/[0.08] text-[#a1a1a6] hover:text-[#ededed] hover:bg-white/[0.06] cursor-pointer transition-colors"
                    >
                      {isFocusMode ? (
                        <Minimize2 className="w-3 h-3" strokeWidth={1.5} />
                      ) : (
                        <Maximize2 className="w-3 h-3" strokeWidth={1.5} />
                      )}
                    </button>
                  </div>
                </div>

                {/* Video Stage */}
                <div
                  className={`bg-black ${
                    isFocusMode ? "flex-1 min-h-0" : ""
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
                      fillContainer={isFocusMode}
                      compact={!isFocusMode}
                    />
                  ) : (
                    <div
                      className={`${
                        isFocusMode ? "h-full min-h-[240px]" : "aspect-video"
                      } bg-[#111113] text-[#76767d] flex flex-col items-center justify-center text-xs gap-1.5`}
                    >
                      <WifiOff className="w-5 h-5" strokeWidth={1.5} />
                      <span>Kamera offline / belum terhubung ke stream</span>
                    </div>
                  )}
                </div>

                {/* Per-Camera Live Telemetry Strip */}
                <div className="px-3 py-2 bg-[#141416] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                  <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[#a1a1a6]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]" />
                      Repairing{" "}
                      <strong className="text-[#ededed] font-medium">
                        {kpi.repairing}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
                      Moving{" "}
                      <strong className="text-[#ededed] font-medium">
                        {kpi.movingTire}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      Sweeping{" "}
                      <strong className="text-[#ededed] font-medium">
                        {kpi.sweeping}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#f87171]" />
                      Idle{" "}
                      <strong className="text-[#ededed] font-medium">
                        {kpi.notWorking}
                      </strong>
                    </span>
                  </div>

                  <span className="font-mono text-[#76767d] tabular-nums">
                    {camZones.length} zona
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Operations Telemetry Strip (Dual Mode) */}
        {!isFocusMode && (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Combined Efficiency & Activity Breakdown */}
            <div className="lg:col-span-4 rounded-lg bg-[#141416] border border-white/[0.08] p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#ededed] inline-flex items-center gap-1.5">
                  <Activity
                    className="w-3.5 h-3.5 text-[#f18f38]"
                    strokeWidth={1.5}
                  />
                  Ringkasan Gabungan (2 Bay)
                </span>
                <span className="text-xs font-mono text-[#76767d] tabular-nums">
                  {combinedKpis.total} mekanik
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-2xl font-semibold font-mono tabular-nums ${combinedGaugeColor}`}
                  >
                    {combinedKpis.ratio}%
                  </span>
                  <span className="text-xs text-[#76767d]">
                    rasio repairing aktif
                  </span>
                </div>
              </div>

              <div className="h-2 rounded-full bg-[#202024] overflow-hidden flex">
                {combinedKpis.total > 0 ? (
                  <>
                    <div
                      className="h-full bg-[#38bdf8] transition-all duration-300"
                      style={{
                        width: `${
                          (combinedKpis.repairing / combinedKpis.total) * 100
                        }%`,
                      }}
                    />
                    <div
                      className="h-full bg-violet-400 transition-all duration-300"
                      style={{
                        width: `${
                          (combinedKpis.movingTire / combinedKpis.total) * 100
                        }%`,
                      }}
                    />
                    <div
                      className="h-full bg-amber-400 transition-all duration-300"
                      style={{
                        width: `${
                          (combinedKpis.sweeping / combinedKpis.total) * 100
                        }%`,
                      }}
                    />
                    <div
                      className="h-full bg-[#f87171] transition-all duration-300"
                      style={{
                        width: `${
                          (combinedKpis.notWorking / combinedKpis.total) * 100
                        }%`,
                      }}
                    />
                  </>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-[#a1a1a6]">
                <div className="flex justify-between">
                  <span>Repairing</span>
                  <span className="text-[#ededed]">{combinedKpis.repairing}</span>
                </div>
                <div className="flex justify-between">
                  <span>Moving Tire</span>
                  <span className="text-[#ededed]">
                    {combinedKpis.movingTire}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Sweeping</span>
                  <span className="text-[#ededed]">{combinedKpis.sweeping}</span>
                </div>
                <div className="flex justify-between">
                  <span>Not Working</span>
                  <span className="text-[#ededed]">
                    {combinedKpis.notWorking}
                  </span>
                </div>
              </div>
            </div>

            {/* Real-time Zone Occupancy Across Both Cameras */}
            <div className="lg:col-span-4 rounded-lg bg-[#141416] border border-white/[0.08] p-3.5 flex flex-col min-h-0">
              <div className="flex items-center justify-between mb-2 shrink-0">
                <span className="text-xs font-medium text-[#ededed]">
                  Okupansi Zona Aktif
                </span>
                <span className="text-[11px] font-mono text-[#76767d] tabular-nums">
                  {zoneOccupancyRows.length} zona
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-white/[0.06] pr-1">
                {zoneOccupancyRows.length === 0 ? (
                  <div className="text-xs text-[#76767d] py-3">
                    Belum ada zona terkonfigurasi.
                  </div>
                ) : (
                  zoneOccupancyRows.map(({ cameraName, zone, count }) => (
                    <div
                      key={zone.id}
                      className="py-1.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: zone.color }}
                        />
                        <span className="text-[11px] font-mono text-[#76767d] shrink-0">
                          {cameraName}
                        </span>
                        <span className="text-[#ededed] truncate">
                          {zone.name}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[#a1a1a6] tabular-nums shrink-0">
                        {count} org
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Recent Cross-Camera Detection Feed */}
            <div className="lg:col-span-4 rounded-lg bg-[#141416] border border-white/[0.08] p-3.5 flex flex-col min-h-0">
              <div className="flex items-center justify-between mb-2 shrink-0">
                <span className="text-xs font-medium text-[#ededed]">
                  Log Deteksi Terbaru
                </span>
                <span className="text-[11px] text-[#76767d]">Lintas kamera</span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-white/[0.06] pr-1">
                {events.length === 0 ? (
                  <div className="text-xs text-[#76767d] py-3">
                    Menunggu event deteksi masuk...
                  </div>
                ) : (
                  events.slice(0, 6).map((evt) => (
                    <div
                      key={evt.id}
                      className="py-1.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-[#76767d] tabular-nums shrink-0">
                          {evt.timestamp}
                        </span>
                        <span className="text-[#a1a1a6] truncate">
                          {evt.cameraName ?? evt.cameraId ?? "CCTV"} ·{" "}
                          {evt.zoneLabel}
                        </span>
                      </div>
                      <span
                        className={`text-[11px] font-medium shrink-0 ${getLabelTextColor(
                          evt.label
                        )}`}
                      >
                        {evt.label}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}

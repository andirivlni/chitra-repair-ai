"use client";

import React, { useEffect, useState } from "react";
import { Camera, Layers, Scan, Wifi, WifiOff } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { CctvCanvas } from "@/components/CctvCanvas";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import { DetectionBox } from "@/types/workshop";

interface TelemetryEntry {
  active: boolean;
  deviceName: string | null;
  boxes: DetectionBox[];
}

export default function LiveCctvPage() {
  const { isAuthenticated } = useAuth();
  const { cameras, zones, detectionsByCamera, activeModel } = useWorkshop();
  const [showZones, setShowZones] = useState(false);
  const [showDetections, setShowDetections] = useState(true);
  const [telemetryByCam, setTelemetryByCam] = useState<
    Record<string, TelemetryEntry>
  >({});

  const activeCameras = cameras.filter((c) => c.id !== "cctv-03");
  const activeCameraIdsKey = activeCameras.map((c) => c.id).join(",");
  const onlineCount = activeCameras.filter((c) => c.status === "online").length;
  const activeModelLabel = activeModel.fileName ?? activeModel.name;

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

  return (
    <DashboardShell>
      <div className="space-y-4">
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em]">
                Live Dual CCTV Monitoring
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#f4f4f5] text-[#525252] border border-black/[0.08] text-xs font-medium tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {onlineCount} kamera aktif
              </span>
            </div>
            <p className="text-xs text-[#737373] mt-0.5">
              Pantau {activeCameras.map((c) => c.name).join(" dan ")} secara bersamaan dengan model {activeModelLabel}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowZones((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border transition-colors duration-150 cursor-pointer ${
                showZones
                  ? "bg-[#171717] text-white border-[#171717]"
                  : "bg-white text-[#525252] border-black/[0.08] hover:bg-[#f4f4f5]"
              }`}
            >
              <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
              Zona {showZones ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              onClick={() => setShowDetections((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border transition-colors duration-150 cursor-pointer ${
                showDetections
                  ? "bg-[#171717] text-white border-[#171717]"
                  : "bg-white text-[#525252] border-black/[0.08] hover:bg-[#f4f4f5]"
              }`}
            >
              <Scan className="w-3.5 h-3.5" strokeWidth={1.5} />
              Deteksi {showDetections ? "ON" : "OFF"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {activeCameras.map((cam) => {
            const camZones = zones.filter((z) => z.cameraId === cam.id);
            const telemetry = telemetryByCam[cam.id];
            const isMobile = Boolean(telemetry?.active);
            const camDetections = isMobile
              ? telemetry.boxes
              : detectionsByCamera[cam.id] ?? [];
            return (
              <div
                key={cam.id}
                className="bg-white rounded-lg border border-black/[0.08] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
                    <Camera className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
                    <span>
                      {cam.name} · {cam.location}
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium border ${
                      cam.status === "online"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-[#f4f4f5] text-[#737373] border-black/[0.08]"
                    }`}
                  >
                    {cam.status === "online" ? (
                      <Wifi className="w-3 h-3" strokeWidth={1.5} />
                    ) : (
                      <WifiOff className="w-3 h-3" strokeWidth={1.5} />
                    )}
                    {isMobile
                      ? "Mobile Live"
                      : cam.status === "online"
                      ? "Online"
                      : "Offline"}
                  </span>
                </div>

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
                    compact
                  />
                ) : (
                  <div className="aspect-video rounded-md bg-[#111113] text-[#737373] flex flex-col items-center justify-center text-xs gap-1.5 border border-black/[0.08]">
                    <WifiOff className="w-5 h-5 text-[#737373]" strokeWidth={1.5} />
                    <span>Kamera belum terhubung ke stream</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </DashboardShell>
  );
}

"use client";

import React, { useState } from "react";
import { Camera, Layers, Scan, Wifi, WifiOff } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { CctvCanvas } from "@/components/CctvCanvas";
import { useWorkshop } from "@/context/WorkshopContext";

export default function LiveCctvPage() {
  const { cameras, zones, detectionsByCamera, activeModel } = useWorkshop();
  const [showZones, setShowZones] = useState(false);
  const [showDetections, setShowDetections] = useState(true);

  const activeCameras = cameras.filter((c) => c.id !== "cctv-03");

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
                2 kamera aktif
              </span>
            </div>
            <p className="text-xs text-[#737373] mt-0.5">
              Pantau CCTV 01 (Repair WS 1) dan CCTV 02 (Repair WS 2) secara bersamaan dengan model mod2.pt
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
            const camDetections = detectionsByCamera[cam.id] ?? [];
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
                    {cam.status === "online" ? "Online" : "Offline"}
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


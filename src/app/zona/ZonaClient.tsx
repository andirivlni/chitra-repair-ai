"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Layers,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { CctvCanvas } from "@/components/CctvCanvas";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import {
  insertLongestEdgePoint,
  removePolygonPoint,
} from "@/lib/detection-utils";
import { DEFAULT_ZONES } from "@/lib/mock-data";

export default function ZonaClient() {
  const { canMenu } = useAuth();
  const canEdit = canMenu("zona", "edit");
  const {
    isLoading,
    zones,
    setZones,
    saveZones,
    zonesSyncStatus,
    cameras,
    detectionsByCamera,
    activeModel,
    selectedCameraId,
    setSelectedCameraId,
  } = useWorkshop();
  const currentCamera =
    cameras.find((c) => c.id === selectedCameraId) ?? cameras[0];
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(
    zones[0]?.id ?? null
  );
  const [copiedJson, setCopiedJson] = useState(false);
  const [dirty, setDirty] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cameraZones = zones.filter((z) => z.cameraId === currentCamera.id);
  const effectiveSelectedZoneId =
    selectedZoneId && cameraZones.some((z) => z.id === selectedZoneId)
      ? selectedZoneId
      : cameraZones[0]?.id ?? null;

  useEffect(() => {
    if (!dirty || !canEdit) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveZones(zones).then((ok) => {
        if (ok) setDirty(false);
      });
    }, 700);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [dirty, zones, canEdit, saveZones]);

  const handleManualSave = async () => {
    if (!canEdit) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const ok = await saveZones(zones);
    if (ok) setDirty(false);
  };

  const handleUpdateZonePoints = (
    zoneId: string,
    points: { x: number; y: number }[]
  ) => {
    setDirty(true);
    setZones((prev) =>
      prev.map((z) => (z.id === zoneId ? { ...z, points } : z))
    );
  };

  const handleAddZone = () => {
    const camZones = zones.filter((z) => z.cameraId === currentCamera.id);
    const nextNum = camZones.length + 1;
    const palette = ["#f97316", "#ec4899", "#22c55e", "#3b82f6"];
    const color = palette[nextNum % palette.length];
    const newId = `z${Date.now()}`;
    setDirty(true);
    setZones((prev) => [
      ...prev,
      {
        id: newId,
        code: `Z${nextNum}`,
        name: `Area Baru ${nextNum}`,
        color,
        cameraId: currentCamera.id,
        points: [
          { x: 35, y: 35 },
          { x: 55, y: 35 },
          { x: 55, y: 55 },
          { x: 35, y: 55 },
        ],
      },
    ]);
    setSelectedZoneId(newId);
  };

  const handleDeleteZone = (id: string) => {
    setDirty(true);
    setZones((prev) => prev.filter((z) => z.id !== id));
    if (selectedZoneId === id) setSelectedZoneId(null);
  };

  const handleDownloadJson = () => {
    const jsonText = JSON.stringify(zones, null, 2);
    const blob = new Blob([jsonText], {
      type: "application/json;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "zones-config.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(zones, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em]">
              Editor Zona Workshop
            </h2>
            <p className="text-xs text-[#737373] mt-0.5">
              Seret titik putih untuk atur sudut, klik tanda + di tengah garis untuk menambah titik polygon, atau klik kanan titik untuk menghapus · Tersimpan ke database
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {zonesSyncStatus === "saving" && (
              <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
                Menyimpan...
              </span>
            )}
            {zonesSyncStatus === "saved" && !dirty && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
                <Check className="w-3 h-3" strokeWidth={1.5} />
                Tersimpan
              </span>
            )}
            {zonesSyncStatus === "error" && (
              <span className="px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                Gagal menyimpan
              </span>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={handleManualSave}
                disabled={zonesSyncStatus === "saving"}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171717] text-white hover:bg-[#262626] transition-colors duration-150 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5 text-[#f18f38]" strokeWidth={1.5} />
                <span>Simpan Zona</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={handleAddZone}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#f18f38] text-[#141416] hover:bg-[#df7e29] transition-colors duration-150 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
                Tambah Zona
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-black/[0.08] bg-white text-[#171717] hover:bg-[#f4f4f5] transition-colors duration-150 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={handleCopyJson}
              title="Salin konfigurasi JSON ke clipboard"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-black/[0.08] bg-white text-[#525252] hover:bg-[#f4f4f5] transition-colors duration-150 cursor-pointer"
            >
              {copiedJson ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.5} />
                  <span>Disalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Copy</span>
                </>
              )}
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setDirty(true);
                  setZones(DEFAULT_ZONES);
                }}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-black/[0.08] bg-white text-[#525252] hover:bg-[#f4f4f5] transition-colors duration-150 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                Reset Default
              </button>
            )}
          </div>
        </div>

        {/* Camera Selector Tabs */}
        <div className="flex items-center gap-2">
          {cameras
            .filter((c) => c.status === "online")
            .map((cam) => {
              const isActive = cam.id === currentCamera.id;
              return (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => setSelectedCameraId(cam.id)}
                  className={`flex items-center gap-2 h-8 px-3 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
                    isActive
                      ? "bg-[#171717] text-white"
                      : "bg-white text-[#525252] border border-black/[0.08] hover:bg-[#f4f4f5]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isActive ? "bg-emerald-400" : "bg-[#a3a3a3]"
                    }`}
                  />
                  <span>
                    {cam.name} · {cam.location}
                  </span>
                </button>
              );
            })}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-8 bg-white rounded-lg border border-black/[0.08] p-3.5">
            <CctvCanvas
              cameraId={currentCamera.id}
              cameraName={currentCamera.name}
              streamUrl={currentCamera.streamUrl}
              zones={zones.filter((z) => z.cameraId === currentCamera.id)}
              detections={detectionsByCamera[currentCamera.id] ?? []}
              confidenceThreshold={activeModel.confidenceThreshold}
              showZones={true}
              showDetections={true}
              isEditingZones={canEdit}
              selectedZoneId={effectiveSelectedZoneId}
              modelLabel={isLoading ? "Memuat..." : activeModel.name}
              onSelectZone={setSelectedZoneId}
              onUpdateZonePoints={handleUpdateZonePoints}
            />
          </div>

          <div className="xl:col-span-4 bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
              <Layers className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
              <span className="tabular-nums">
                Daftar Zona · {currentCamera.name} (
                {zones.filter((z) => z.cameraId === currentCamera.id).length})
              </span>
            </div>

            <div className="space-y-2.5">
              {zones
                .filter((z) => z.cameraId === currentCamera.id)
                .map((zone) => {
                  const isSelected = effectiveSelectedZoneId === zone.id;
                  return (
                    <div
                      key={zone.id}
                      onClick={() => setSelectedZoneId(zone.id)}
                      className={`p-3 rounded-lg border transition-colors duration-150 cursor-pointer space-y-2 ${
                        isSelected
                          ? "border-[#f18f38] bg-[#fff7ed]"
                          : "border-black/[0.08] bg-[#fafafa] hover:bg-[#f4f4f5]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={zone.color}
                            disabled={!canEdit}
                            onChange={(e) => {
                              setDirty(true);
                              setZones((prev) =>
                                prev.map((z) =>
                                  z.id === zone.id
                                    ? { ...z, color: e.target.value }
                                    : z
                                )
                              );
                            }}
                            className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                            aria-label={`Warna ${zone.name}`}
                          />
                          <input
                            type="text"
                            value={zone.name}
                            disabled={!canEdit}
                            onChange={(e) => {
                              setDirty(true);
                              setZones((prev) =>
                                prev.map((z) =>
                                  z.id === zone.id
                                    ? { ...z, name: e.target.value }
                                    : z
                                )
                              );
                            }}
                            className="text-xs font-medium text-[#171717] bg-white border border-black/[0.10] rounded-md px-2 h-7 w-36 outline-none focus:border-[#f18f38]"
                          />
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteZone(zone.id);
                            }}
                            className="p-1.5 rounded-md text-[#737373] hover:text-red-600 hover:bg-red-50 transition-colors duration-150 cursor-pointer"
                            title="Hapus zona"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-mono text-[#737373] tabular-nums">
                          {zone.points.length} titik polygon
                        </span>
                        {canEdit && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedZoneId(zone.id);
                                handleUpdateZonePoints(
                                  zone.id,
                                  insertLongestEdgePoint(zone.points)
                                );
                              }}
                              className="inline-flex items-center gap-1 h-6 px-2 rounded border border-black/[0.08] bg-white hover:bg-[#f4f4f5] text-[11px] font-medium text-[#171717] transition-colors cursor-pointer"
                              title="Tambah titik baru pada sisi terpanjang zona"
                            >
                              <Plus className="w-3 h-3" strokeWidth={1.5} />
                              <span>Titik</span>
                            </button>
                            <button
                              type="button"
                              disabled={zone.points.length <= 3}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedZoneId(zone.id);
                                handleUpdateZonePoints(
                                  zone.id,
                                  removePolygonPoint(
                                    zone.points,
                                    zone.points.length - 1
                                  )
                                );
                              }}
                              className="inline-flex items-center gap-1 h-6 px-2 rounded border border-black/[0.08] bg-white hover:bg-[#f4f4f5] text-[11px] font-medium text-[#525252] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              title="Hapus titik terakhir (minimal 3 titik)"
                            >
                              <Minus className="w-3 h-3" strokeWidth={1.5} />
                              <span>Titik</span>
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[#737373] tabular-nums">
                        {zone.points
                          .map((p) => `(${p.x}%, ${p.y}%)`)
                          .join(" → ")}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}

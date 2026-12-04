"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Layers, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { CctvCanvas } from "@/components/CctvCanvas";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import { DEFAULT_ZONES } from "@/lib/mock-data";

export default function ZonaWorkshopPage() {
  const { canMenu } = useAuth();
  const canEdit = canMenu("zona", "edit");
  const {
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

  useEffect(() => {
    if (zones.length > 0 && !zones.some((z) => z.id === selectedZoneId)) {
      setSelectedZoneId(zones[0].id);
    }
  }, [zones, selectedZoneId]);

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

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(zones, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Editor Zona Workshop (Multi-Zone Polygon)
            </h2>
            <p className="text-xs text-slate-500">
              Seret titik sudut polygon langsung pada frame CCTV. Perubahan
              disimpan otomatis ke database.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {zonesSyncStatus === "saving" && (
              <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-700">
                Menyimpan ke DB...
              </span>
            )}
            {zonesSyncStatus === "saved" && !dirty && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-700">
                <Check className="w-3 h-3" />
                Tersimpan di DB
              </span>
            )}
            {zonesSyncStatus === "error" && (
              <span className="px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-medium text-rose-700">
                Gagal menyimpan ke DB
              </span>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={handleManualSave}
                disabled={zonesSyncStatus === "saving"}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#16191e] text-white hover:bg-zinc-800 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5 text-[#f18f38]" />
                <span>Simpan Zona</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={handleAddZone}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#f18f38] text-white hover:bg-[#d97724] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Zona
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {copiedJson ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>JSON Disalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Export JSON Zona</span>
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Default
              </button>
            )}
          </div>
        </div>

        {/* Camera Selector Tabs */}
        <div className="flex items-center gap-2">
          {cameras.filter(c => c.status === "online").map((cam) => {
            const isActive = cam.id === currentCamera.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => setSelectedCameraId(cam.id)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? "bg-[#16191e] text-white shadow-xs"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isActive ? "bg-emerald-400 animate-pulse" : "bg-slate-400"}`} />
                <span>{cam.name} • {cam.location}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-8 bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs">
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
              selectedZoneId={selectedZoneId}
              onSelectZone={setSelectedZoneId}
              onUpdateZonePoints={handleUpdateZonePoints}
            />
          </div>

          <div className="xl:col-span-4 bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Layers className="w-4 h-4 text-slate-600" />
              <span>
                Daftar Zona • {currentCamera.name} (
                {zones.filter((z) => z.cameraId === currentCamera.id).length})
              </span>
            </div>

            <div className="space-y-2.5">
              {zones
                .filter((z) => z.cameraId === currentCamera.id)
                .map((zone) => {
                const isSelected = selectedZoneId === zone.id;
                return (
                  <div
                    key={zone.id}
                    onClick={() => setSelectedZoneId(zone.id)}
                    className={`p-3 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                      isSelected
                        ? "border-[#f18f38] bg-orange-50/50"
                        : "border-slate-200 bg-slate-50/60 hover:bg-slate-50"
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
                          className="text-xs font-bold text-slate-900 bg-white border border-slate-200 rounded px-2 py-1 w-36"
                        />
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteZone(zone.id);
                          }}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Hapus zona"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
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


"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  Database,
  RotateCcw,
  Save,
  Settings,
  Webhook,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import type { CameraFeed } from "@/types/workshop";

const DEFAULT_SIMULATION_STREAMS: Record<string, string> = {
  "cctv-01": "/video/repair-ws-1.mp4",
  "cctv-02": "/video/repair-ws-2.mp4",
};

const STREAM_TYPE_LABELS: Record<CameraFeed["streamType"], string> = {
  simulation: "Video Lokal / Demo",
  hls: "HLS Stream (.m3u8)",
  rtsp_webrtc: "WebRTC / Live Stream",
};

interface CameraConfigRowProps {
  camera: CameraFeed;
  canEdit: boolean;
  onSave: (
    cameraId: string,
    partial: Partial<Omit<CameraFeed, "id">>
  ) => Promise<boolean>;
}

function CameraConfigRow({ camera, canEdit, onSave }: CameraConfigRowProps) {
  const [name, setName] = useState(camera.name);
  const [location, setLocation] = useState(camera.location);
  const [status, setStatus] = useState<CameraFeed["status"]>(camera.status);
  const [streamType, setStreamType] = useState<CameraFeed["streamType"]>(
    camera.streamType
  );
  const [streamUrl, setStreamUrl] = useState(camera.streamUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const isDirty =
    name.trim() !== camera.name ||
    location.trim() !== camera.location ||
    status !== camera.status ||
    streamType !== camera.streamType ||
    streamUrl.trim() !== (camera.streamUrl ?? "");

  const defaultLocalPath =
    DEFAULT_SIMULATION_STREAMS[camera.id] ?? "/video/repair-ws-1.mp4";

  const handleResetRow = () => {
    setName(camera.name);
    setLocation(camera.location);
    setStatus(camera.status);
    setStreamType(camera.streamType);
    setStreamUrl(camera.streamUrl ?? "");
    setFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setFeedback(null);
    const ok = await onSave(camera.id, {
      name: name.trim() || camera.name,
      location: location.trim() || camera.location,
      status,
      streamType,
      streamUrl: streamUrl.trim(),
    });
    setSaving(false);
    setFeedback(
      ok
        ? { type: "ok", text: `${camera.name} berhasil disimpan ke PostgreSQL.` }
        : { type: "err", text: `Gagal menyimpan konfigurasi ${camera.name}.` }
    );
  };

  return (
    <form onSubmit={handleSave} className="p-4 bg-white space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              status === "online" ? "bg-emerald-500" : "bg-[#a3a3a3]"
            }`}
          />
          <span className="font-medium text-[#171717] text-xs truncate">
            {camera.name}
          </span>
          <span className="font-mono text-[11px] text-[#737373]">
            ({camera.id})
          </span>
        </div>

        {isDirty && (
          <span className="text-[11px] font-medium text-[#c26213]">
            Ada perubahan belum disimpan
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <label className="space-y-1 block">
          <span className="text-[11px] font-medium text-[#737373] block">
            Nama Kamera
          </span>
          <input
            type="text"
            value={name}
            disabled={!canEdit}
            onChange={(e) => {
              setName(e.target.value);
              setFeedback(null);
            }}
            className="w-full h-8 px-2.5 rounded-md border border-black/[0.10] text-xs text-[#171717] bg-white outline-none focus:border-[#f18f38] disabled:bg-[#fafafa] disabled:text-[#737373]"
          />
        </label>

        <label className="space-y-1 block">
          <span className="text-[11px] font-medium text-[#737373] block">
            Lokasi / Bay
          </span>
          <input
            type="text"
            value={location}
            disabled={!canEdit}
            onChange={(e) => {
              setLocation(e.target.value);
              setFeedback(null);
            }}
            className="w-full h-8 px-2.5 rounded-md border border-black/[0.10] text-xs text-[#171717] bg-white outline-none focus:border-[#f18f38] disabled:bg-[#fafafa] disabled:text-[#737373]"
          />
        </label>

        <label className="space-y-1 block">
          <span className="text-[11px] font-medium text-[#737373] block">
            Tipe Stream
          </span>
          <select
            value={streamType}
            disabled={!canEdit}
            onChange={(e) => {
              setStreamType(e.target.value as CameraFeed["streamType"]);
              setFeedback(null);
            }}
            className="w-full h-8 px-2 rounded-md border border-black/[0.10] text-xs text-[#171717] bg-white outline-none focus:border-[#f18f38] cursor-pointer disabled:bg-[#fafafa] disabled:text-[#737373] disabled:cursor-default"
          >
            {(
              Object.keys(STREAM_TYPE_LABELS) as CameraFeed["streamType"][]
            ).map((key) => (
              <option key={key} value={key}>
                {STREAM_TYPE_LABELS[key]}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 block">
          <span className="text-[11px] font-medium text-[#737373] block">
            Status
          </span>
          <select
            value={status}
            disabled={!canEdit}
            onChange={(e) => {
              setStatus(e.target.value as CameraFeed["status"]);
              setFeedback(null);
            }}
            aria-label={`Status ${camera.name}`}
            className="w-full h-8 px-2 rounded-md border border-black/[0.10] text-xs text-[#171717] bg-white outline-none focus:border-[#f18f38] cursor-pointer disabled:bg-[#fafafa] disabled:text-[#737373] disabled:cursor-default"
          >
            <option value="online">Online</option>
            <option value="offline">Offline</option>
          </select>
        </label>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-medium text-[#737373]">
            URL / Path Stream
          </label>
          {canEdit &&
            streamType === "simulation" &&
            DEFAULT_SIMULATION_STREAMS[camera.id] && (
              <button
                type="button"
                onClick={() => {
                  setStreamUrl(defaultLocalPath);
                  setFeedback(null);
                }}
                className="text-[11px] text-[#c26213] hover:underline cursor-pointer"
              >
                Pakai path default ({defaultLocalPath})
              </button>
            )}
        </div>
        <input
          type="text"
          value={streamUrl}
          disabled={!canEdit}
          placeholder={
            streamType === "simulation"
              ? defaultLocalPath
              : streamType === "hls"
              ? "https://host/live/stream.m3u8"
              : "https://host/webrtc/stream"
          }
          onChange={(e) => {
            setStreamUrl(e.target.value);
            setFeedback(null);
          }}
          className="w-full h-8 px-2.5 rounded-md border border-black/[0.10] font-mono text-xs text-[#171717] bg-white outline-none focus:border-[#f18f38] disabled:bg-[#fafafa] disabled:text-[#737373]"
        />
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
              : "bg-rose-50 border-rose-200 text-rose-700"
          }`}
        >
          {feedback.type === "ok" ? (
            <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {canEdit && (
        <div className="flex items-center justify-end gap-2 pt-1">
          {isDirty && (
            <button
              type="button"
              onClick={handleResetRow}
              disabled={saving}
              className="h-8 px-3 rounded-md border border-black/[0.08] text-xs font-medium text-[#525252] hover:bg-[#f4f4f5] transition-colors cursor-pointer disabled:opacity-50"
            >
              Reset
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#171717] hover:bg-[#262626] text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 text-[#f18f38]" strokeWidth={1.5} />
            <span>{saving ? "Menyimpan..." : "Simpan Kamera"}</span>
          </button>
        </div>
      )}
    </form>
  );
}

export default function PengaturanClient() {
  const { canMenu } = useAuth();
  const {
    isLoading,
    settings,
    settingsSyncStatus,
    updateSettings,
    saveSettings,
    cameras,
    updateCamera,
    zones,
    models,
    activeModel,
    isLive,
    resetDemoData,
  } = useWorkshop();

  const canEditSettings = canMenu("pengaturan", "edit");
  const canEditCameras =
    canEditSettings || canMenu("cv_config", "edit") || canMenu("zona", "edit");

  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [settingsToast, setSettingsToast] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const onlineCameraCount = useMemo(
    () => cameras.filter((cam) => cam.status === "online").length,
    [cameras]
  );

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canEditSettings) return;
    setSettingsToast(null);
    const res = await saveSettings();
    setSettingsToast(
      res.ok
        ? { ok: true, text: "Identitas & mode sumber data tersimpan ke PostgreSQL." }
        : { ok: false, text: res.error ?? "Gagal menyimpan pengaturan." }
    );
  };

  const handleModeSwitch = async (mode: "simulation" | "afi_vision") => {
    if (!canEditSettings) return;
    setSettingsToast(null);
    const res = await saveSettings({ dataMode: mode });
    setSettingsToast(
      res.ok
        ? {
            ok: true,
            text: `Mode sumber data (${
              mode === "simulation" ? "Local Vision" : "Afi Vision Live API"
            }) tersimpan ke PostgreSQL.`,
          }
        : { ok: false, text: res.error ?? "Gagal memperbarui mode." }
    );
  };

  const handleResetConfig = async () => {
    if (!canEditSettings) return;
    await resetDemoData();
    setResetMessage("Konfigurasi dikembalikan ke default");
    setTimeout(() => setResetMessage(null), 2600);
  };

  const activeModelLabel = isLoading ? "..." : activeModel.name;

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Header */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em]">
              Pengaturan Workshop & Sumber Data
            </h2>
            <p className="text-xs text-[#737373] mt-0.5">
              Identitas operasional, mode akuisisi deteksi, dan konfigurasi kamera database PostgreSQL
            </p>
          </div>

          <div className="flex items-center gap-2">
            {resetMessage && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
                <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                {resetMessage}
              </span>
            )}
            {canEditSettings ? (
              <button
                type="button"
                onClick={handleResetConfig}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-black/[0.08] text-[#525252] hover:bg-[#f4f4f5] transition-colors duration-150 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                Reset Konfigurasi
              </button>
            ) : (
              <span className="px-2.5 py-1 rounded-md bg-[#f4f4f5] border border-black/[0.08] text-xs font-medium text-[#525252]">
                Mode hanya lihat
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Main Column */}
          <div className="xl:col-span-7 space-y-4">
            {/* Identitas Workshop & Mode Sumber Data */}
            <form
              onSubmit={handleSaveSettings}
              className="bg-white rounded-lg border border-black/[0.08] p-5 space-y-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
                  <Settings className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
                  <span>Identitas & Mode Sumber Data</span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#737373]">
                  <Database className="w-3 h-3" strokeWidth={1.5} />
                  {settingsSyncStatus === "saving"
                    ? "Menyimpan..."
                    : settingsSyncStatus === "saved"
                    ? "Tersinkron ke PostgreSQL"
                    : "PostgreSQL"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1 block">
                  <span className="font-medium text-[#525252] block">
                    Nama Perusahaan
                  </span>
                  <input
                    type="text"
                    value={settings.companyName}
                    disabled={!canEditSettings}
                    onChange={(e) => {
                      setSettingsToast(null);
                      updateSettings({ companyName: e.target.value });
                    }}
                    className="w-full h-9 px-3 rounded-md border border-black/[0.10] text-[#171717] outline-none focus:border-[#f18f38] transition-colors duration-150 disabled:bg-[#fafafa] disabled:text-[#737373]"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-medium text-[#525252] block">
                    Nama Workshop
                  </span>
                  <input
                    type="text"
                    value={settings.workshopName}
                    disabled={!canEditSettings}
                    onChange={(e) => {
                      setSettingsToast(null);
                      updateSettings({ workshopName: e.target.value });
                    }}
                    className="w-full h-9 px-3 rounded-md border border-black/[0.10] text-[#171717] outline-none focus:border-[#f18f38] transition-colors duration-150 disabled:bg-[#fafafa] disabled:text-[#737373]"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-3 border-t border-black/[0.06]">
                <span className="font-medium text-[#525252] block">
                  Mode Sumber Data
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={!canEditSettings}
                    onClick={() => handleModeSwitch("simulation")}
                    className={`p-3 rounded-lg border text-left transition-colors duration-150 ${
                      settings.dataMode === "simulation"
                        ? "border-[#f18f38] bg-[#fff7ed]"
                        : "border-black/[0.08] hover:bg-[#fafafa]"
                    } ${canEditSettings ? "cursor-pointer" : "cursor-default opacity-80"}`}
                  >
                    <div className="font-medium text-[#171717]">
                      Local Vision ({activeModelLabel})
                    </div>
                    <div className="text-[11px] text-[#737373] mt-0.5">
                      Deteksi langsung pada stream CCTV workshop dengan model aktif
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!canEditSettings}
                    onClick={() => handleModeSwitch("afi_vision")}
                    className={`p-3 rounded-lg border text-left transition-colors duration-150 ${
                      settings.dataMode === "afi_vision"
                        ? "border-emerald-500 bg-emerald-50/50"
                        : "border-black/[0.08] hover:bg-[#fafafa]"
                    } ${canEditSettings ? "cursor-pointer" : "cursor-default opacity-80"}`}
                  >
                    <div className="font-medium text-[#171717]">
                      Afi Vision Live API
                    </div>
                    <div className="text-[11px] text-[#737373] mt-0.5">
                      Menerima event real-time dari workflow eksternal ke{" "}
                      <code className="font-mono">/api/events</code>
                    </div>
                  </button>
                </div>

                <div className="rounded-md border border-black/[0.08] bg-[#fafafa] px-3 py-2.5 text-[11px] text-[#525252] leading-relaxed">
                  {settings.dataMode === "simulation" ? (
                    <>
                      Mode <span className="font-medium text-[#171717]">Local Vision</span> aktif.
                      Overview menjalankan pelacakan menggunakan model{" "}
                      <span className="font-mono text-[#171717]">{activeModelLabel}</span>{" "}
                      (threshold {Math.round(activeModel.confidenceThreshold * 100)}%)
                      serta menyinkronkan event deteksi dan durasi zona ke Neon PostgreSQL.
                    </>
                  ) : (
                    <>
                      Mode <span className="font-medium text-[#171717]">Afi Vision Live API</span> aktif.
                      Simulasi lokal dihentikan; dashboard menampilkan event masuk dari{" "}
                      <code className="font-mono text-[#171717]">POST /api/events</code>{" "}
                      (header <code className="font-mono">X-Webhook-Secret</code>) dan{" "}
                      <code className="font-mono text-[#171717]">POST /api/mobile-telemetry</code>{" "}
                      (header <code className="font-mono">X-Telemetry-Key</code>).
                    </>
                  )}
                </div>
              </div>

              {settingsToast && (
                <div
                  className={`flex items-center gap-1.5 rounded-md border px-3 py-2 text-[11px] font-medium ${
                    settingsToast.ok
                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                      : "bg-rose-50 border-rose-200 text-rose-700"
                  }`}
                >
                  {settingsToast.ok ? (
                    <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  )}
                  <span>{settingsToast.text}</span>
                </div>
              )}

              {canEditSettings && (
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={settingsSyncStatus === "saving"}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-[#171717] hover:bg-[#262626] text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5 text-[#f18f38]" strokeWidth={1.5} />
                    <span>
                      {settingsSyncStatus === "saving"
                        ? "Menyimpan..."
                        : "Simpan Pengaturan"}
                    </span>
                  </button>
                </div>
              )}
            </form>

            {/* Kamera & Sumber Stream (Database) */}
            <div className="bg-white rounded-lg border border-black/[0.08] p-5 space-y-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
                  <Camera className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
                  <span>Kamera & Sumber Stream (Database)</span>
                </div>
                <span className="text-[11px] font-mono text-[#737373] tabular-nums">
                  {onlineCameraCount}/{cameras.length} online
                </span>
              </div>

              <div className="divide-y divide-black/[0.06] border border-black/[0.08] rounded-md overflow-hidden">
                {cameras.map((cam) => (
                  <CameraConfigRow
                    key={`${cam.id}:${cam.name}:${cam.location}:${cam.status}:${cam.streamType}:${cam.streamUrl ?? ""}`}
                    camera={cam}
                    canEdit={canEditCameras}
                    onSave={updateCamera}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Side Column */}
          <div className="xl:col-span-5 space-y-4">
            {/* Ringkasan Sistem Aktif */}
            <div className="bg-white rounded-lg border border-black/[0.08] p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
                <Activity className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
                <span>Ringkasan Sistem Aktif</span>
              </div>

              <div className="divide-y divide-black/[0.06] border border-black/[0.08] rounded-md">
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="text-[#737373]">Model AI Aktif</span>
                  <span className="font-medium text-[#171717] font-mono text-right">
                    {activeModelLabel} ·{" "}
                    {Math.round(activeModel.confidenceThreshold * 100)}%
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="text-[#737373]">Total Model Terdaftar</span>
                  <span className="font-mono text-[#171717] tabular-nums">
                    {models.length} model
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="text-[#737373]">Kamera Database</span>
                  <span className="font-mono text-[#171717] tabular-nums">
                    {onlineCameraCount} online / {cameras.length} total
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="text-[#737373]">Zona Terkonfigurasi</span>
                  <span className="font-mono text-[#171717] tabular-nums">
                    {zones.length} zona
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="text-[#737373]">Status Pemantauan</span>
                  <span
                    className={`font-medium ${
                      isLive ? "text-emerald-600" : "text-[#737373]"
                    }`}
                  >
                    {isLive ? "Live aktif" : "Dijeda"}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href="/zona"
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-md border border-black/[0.08] text-xs font-medium text-[#525252] hover:bg-[#f4f4f5] transition-colors"
                >
                  <span>Atur Zona</span>
                  <ArrowRight className="w-3 h-3" strokeWidth={1.5} />
                </Link>
                <Link
                  href="/cv-config"
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-md border border-black/[0.08] text-xs font-medium text-[#525252] hover:bg-[#f4f4f5] transition-colors"
                >
                  <span>Vision & Model AI</span>
                  <ArrowRight className="w-3 h-3" strokeWidth={1.5} />
                </Link>
                <Link
                  href="/live-cctv"
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-md border border-black/[0.08] text-xs font-medium text-[#525252] hover:bg-[#f4f4f5] transition-colors"
                >
                  <span>Live CCTV</span>
                  <ArrowRight className="w-3 h-3" strokeWidth={1.5} />
                </Link>
              </div>
            </div>

            {/* Endpoint Integrasi & Database */}
            <div className="bg-white rounded-lg border border-black/[0.08] p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
                <Webhook className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
                <span>Endpoint Integrasi API</span>
              </div>

              <div className="divide-y divide-black/[0.06] border border-black/[0.08] rounded-md">
                <div className="px-3.5 py-2.5 space-y-0.5">
                  <div className="font-mono text-[11px] font-medium text-[#171717]">
                    POST /api/events
                  </div>
                  <div className="text-[11px] text-[#737373]">
                    Ingest event deteksi Afi Vision · header{" "}
                    <code className="font-mono">X-Webhook-Secret</code>{" "}
                    (<code className="font-mono">AFI_VISION_WEBHOOK_SECRET</code>)
                  </div>
                </div>
                <div className="px-3.5 py-2.5 space-y-0.5">
                  <div className="font-mono text-[11px] font-medium text-[#171717]">
                    POST /api/mobile-telemetry
                  </div>
                  <div className="text-[11px] text-[#737373]">
                    Ingest telemetri mobile · header{" "}
                    <code className="font-mono">X-Telemetry-Key</code>{" "}
                    (<code className="font-mono">MOBILE_TELEMETRY_API_KEY</code>)
                  </div>
                </div>
                <div className="px-3.5 py-2.5 space-y-0.5">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-medium text-[#171717]">
                    <Database className="w-3 h-3 text-[#737373]" strokeWidth={1.5} />
                    <span>GET /api/reports</span>
                  </div>
                  <div className="text-[11px] text-[#737373]">
                    Rekap durasi zona & riwayat event terhubung langsung ke Neon PostgreSQL
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}

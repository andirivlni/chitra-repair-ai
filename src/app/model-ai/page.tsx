"use client";

import React, { useState } from "react";
import { CheckCircle2, Cpu, Play, Trash2, Upload, Webhook } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";

export default function ModelAiPage() {
  const { canMenu } = useAuth();
  const canEdit = canMenu("model_ai", "edit");
  const canDelete = canMenu("model_ai", "delete");

  const {
    models,
    activeModel,
    modelsSyncError,
    setActiveModelId,
    updateActiveThreshold,
    addModel,
    deleteModel,
    refreshEvents,
    zones,
  } = useWorkshop();

  const [name, setName] = useState("");
  const [version, setVersion] = useState("1.1.0");
  const [workflowName, setWorkflowName] = useState(
    "Afi Vision - Workshop Repair"
  );
  const [fileName, setFileName] = useState("");
  const [thresholdInput, setThresholdInput] = useState(0.7);
  const [submitting, setSubmitting] = useState(false);
  const [formStatus, setFormStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [webhookResult, setWebhookResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !canEdit) return;
    setSubmitting(true);
    setFormStatus(null);
    const res = await addModel({
      name: name.trim(),
      version: version.trim() || "1.0.0",
      source: "Afi Vision",
      classes: ["Repairing", "Not Working", "Sweeping", "Moving Tire"],
      confidenceThreshold: thresholdInput,
      active: true,
      workflowName: workflowName.trim(),
      endpointUrl: "/api/events",
      fileName: fileName || undefined,
    });
    setSubmitting(false);
    if (res.ok) {
      setName("");
      setFileName("");
      setFormStatus({
        ok: true,
        message: "Model berhasil didaftarkan & diaktifkan di database.",
      });
    } else {
      setFormStatus({
        ok: false,
        message: res.error ?? "Gagal mendaftarkan model.",
      });
    }
  };

  const handleTestWebhook = async () => {
    setWebhookResult({
      ok: true,
      message: "Mengirim payload test ke /api/events...",
    });
    try {
      const targetZone = zones[0];
      const res = await fetch("/api/events", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cameraId: "cctv-01",
          zoneId: targetZone?.id ?? "z1",
          zoneLabel: targetZone
            ? `${targetZone.code} • ${targetZone.name}`
            : "Z1 • Repair Bay A",
          label: "Repairing",
          confidence: 0.91,
          trackId: "AFI-TEST-01",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.event) {
        await refreshEvents();
        setWebhookResult({
          ok: true,
          message: `Sukses (200 OK): Event '${data.event.label}' tersimpan di PostgreSQL & masuk ke log Deteksi Terbaru.`,
        });
      } else {
        setWebhookResult({
          ok: false,
          message: `Gagal (${res.status}): ${data.error ?? "Unknown error"}`,
        });
      }
    } catch {
      setWebhookResult({
        ok: false,
        message: "Gagal menghubungi endpoint /api/events.",
      });
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        <div className="bg-white rounded-lg border border-black/[0.08] p-4">
          <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em]">
            Manajemen Model AI & Integrasi Afi Vision
          </h2>
          <p className="text-xs text-[#737373] mt-0.5">
            Konfigurasi model tersimpan di database PostgreSQL, atur confidence threshold, dan uji webhook{" "}
            <code className="px-1.5 py-0.5 bg-[#f4f4f5] rounded text-[#525252] font-mono">
              POST /api/events
            </code>
          </p>
        </div>

        {modelsSyncError && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-medium text-rose-700">
            {modelsSyncError}
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Left: Model List & Threshold */}
          <div className="xl:col-span-7 space-y-4">
            <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
                  <Cpu className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
                  <span>Daftar model terdaftar ({models.length})</span>
                </div>
                <span className="text-xs text-[#737373]">
                  Aktif: <span className="font-medium text-[#171717]">{activeModel.name}</span>
                </span>
              </div>

              <div className="space-y-2.5">
                {models.map((model) => (
                  <div
                    key={model.id}
                    className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-3 ${
                      model.active
                        ? "border-[#f18f38] bg-[#fff7ed]"
                        : "border-black/[0.08] bg-[#fafafa]"
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#171717]">
                          {model.name}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-[#f4f4f5] text-[#525252]">
                          v{model.version}
                        </span>
                        {model.active && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 border border-emerald-200 text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" strokeWidth={1.5} />
                            Aktif
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#737373]">
                        Sumber: {model.source}
                        {model.workflowName ? ` · ${model.workflowName}` : ""}
                        {model.fileName ? ` · File: ${model.fileName}` : ""}
                      </div>
                    </div>

                    {!model.active && (
                      <div className="flex items-center gap-2">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => setActiveModelId(model.id)}
                            className="h-8 px-3 rounded-md text-xs font-medium bg-white border border-black/[0.08] text-[#171717] hover:bg-[#f4f4f5] transition-colors duration-150 cursor-pointer"
                          >
                            Aktifkan
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => deleteModel(model.id)}
                            title="Hapus model"
                            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#737373] hover:text-rose-600 hover:bg-rose-50 border border-black/[0.08] bg-white transition-colors duration-150 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Active Threshold Slider */}
              <div className="pt-3 border-t border-black/[0.06] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#525252]">
                    Confidence threshold model aktif
                  </span>
                  <span className="font-mono font-medium text-[#c26213] tabular-nums">
                    {activeModel.confidenceThreshold.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.3"
                  max="0.95"
                  step="0.05"
                  disabled={!canEdit}
                  value={activeModel.confidenceThreshold}
                  onChange={(e) =>
                    updateActiveThreshold(parseFloat(e.target.value))
                  }
                  className="w-full accent-[#f18f38] cursor-pointer disabled:opacity-50"
                />
                <p className="text-xs text-[#737373]">
                  Deteksi di bawah threshold disembunyikan pada tampilan CCTV dan tersimpan ke database
                </p>
              </div>
            </div>

            {/* Webhook Tester */}
            <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
                  <Webhook className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
                  <span>Endpoint integrasi Afi Vision</span>
                </div>
                <button
                  type="button"
                  onClick={handleTestWebhook}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors duration-150 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Uji Kirim Event
                </button>
              </div>
              <pre className="p-3 rounded-md bg-[#111113] text-[#ededed] text-[11px] font-mono overflow-x-auto border border-white/[0.08]">
{`POST /api/events
Content-Type: application/json
X-Webhook-Secret: <AFI_VISION_WEBHOOK_SECRET>

{
  "cameraId": "cctv-01",
  "zoneId": "z1",
  "label": "Repairing",
  "confidence": 0.91,
  "trackId": "T-01"
}`}
              </pre>
              {webhookResult && (
                <div
                  className={`text-xs font-medium rounded-md px-3 py-2 border ${
                    webhookResult.ok
                      ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                      : "text-rose-700 bg-rose-50 border-rose-200"
                  }`}
                >
                  {webhookResult.message}
                </div>
              )}
            </div>
          </div>

          {/* Right: Upload / Register Model Form */}
          <div className="xl:col-span-5 bg-white rounded-lg border border-black/[0.08] p-4 space-y-4 h-fit">
            <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
              <Upload className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
              <span>Daftarkan model / workflow baru</span>
            </div>

            {formStatus && (
              <div
                className={`text-xs font-medium rounded-md px-3 py-2 border ${
                  formStatus.ok
                    ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                    : "text-rose-700 bg-rose-50 border-rose-200"
                }`}
              >
                {formStatus.message}
              </div>
            )}

            <form onSubmit={handleUploadSubmit} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Nama model
                </label>
                <input
                  type="text"
                  required
                  placeholder="misal: Repair Activity v1.1 (RF-DETR)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-black/[0.10] outline-none focus:border-[#f18f38] transition-colors duration-150"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-[#525252] block">
                    Versi
                  </label>
                  <input
                    type="text"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    className="w-full h-9 px-3 rounded-md border border-black/[0.10] outline-none focus:border-[#f18f38] transition-colors duration-150"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-[#525252] block">
                    Threshold awal
                  </label>
                  <input
                    type="number"
                    min="0.1"
                    max="0.99"
                    step="0.05"
                    value={thresholdInput}
                    onChange={(e) =>
                      setThresholdInput(parseFloat(e.target.value) || 0.7)
                    }
                    className="w-full h-9 px-3 rounded-md border border-black/[0.10] tabular-nums outline-none focus:border-[#f18f38] transition-colors duration-150"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Nama workflow Afi Vision
                </label>
                <input
                  type="text"
                  value={workflowName}
                  onChange={(e) => setWorkflowName(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-black/[0.10] outline-none focus:border-[#f18f38] transition-colors duration-150"
                />
              </div>

              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Referensi file model / config (.onnx, .pt, .json)
                </label>
                <input
                  type="file"
                  accept=".onnx,.pt,.pth,.json,.yaml,.yml"
                  onChange={(e) =>
                    setFileName(e.target.files?.[0]?.name ?? "")
                  }
                  className="w-full text-xs text-[#525252] file:mr-3 file:h-8 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-[#f4f4f5] file:text-[#171717] hover:file:bg-[#e5e5e5] cursor-pointer"
                />
              </div>

              <button
                type="submit"
                disabled={!canEdit || submitting}
                className="w-full h-9 rounded-md bg-[#171717] text-white font-medium hover:bg-[#262626] transition-colors duration-150 cursor-pointer disabled:opacity-50"
              >
                {submitting ? "Menyimpan..." : "Daftarkan & Aktifkan Model"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}

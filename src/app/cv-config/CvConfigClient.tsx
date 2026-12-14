"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  BarChart3,
  Camera,
  CheckCircle2,
  Cpu,
  Eye,
  Filter,
  Play,
  RefreshCw,
  Server,
  Sliders,
  Trash2,
  Upload,
  UploadCloud,
  Webhook,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";

const CV_ENGINE_URL_KEY = "rayip_cv_engine_url_v1";

interface DetectInferenceResult {
  totalDetected: number;
  classes: Record<string, number>;
  fps: number;
  timeMs: number;
  annotatedImageBase64?: string | null;
}

interface FilterPreviewResult {
  imageBase64: string;
  filter: string;
  width?: number;
  height?: number;
  extra?: string;
}

interface ModelBenchmarkMetrics {
  map50: string;
  precision: string;
  recall: string;
  targetFps: string;
  architecture: string;
}

async function prepareImageForUpload(file: File, maxDim = 1280): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= 350 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      if (scale >= 1 && file.type === "image/jpeg") {
        resolve(file);
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, "") || "frame";
          resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.88
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

function resolveModelMetrics(modelName: string): ModelBenchmarkMetrics {
  const lower = modelName.toLowerCase();
  if (lower.includes("exp-5") || lower.includes("exp5")) {
    return {
      map50: "95.3%",
      precision: "94.5%",
      recall: "91.1%",
      targetFps: "28–35 FPS",
      architecture: "YOLO26s Workshop 4-Class (exp-5)",
    };
  }
  if (lower.includes("exp-4") || lower.includes("exp4")) {
    return {
      map50: "93.2%",
      precision: "94.1%",
      recall: "91.8%",
      targetFps: "28–35 FPS",
      architecture: "YOLOv8 Workshop 4-Class (exp-4)",
    };
  }
  if (lower.includes("mod2") || lower.includes("yolo")) {
    return {
      map50: "91.4%",
      precision: "92.8%",
      recall: "89.6%",
      targetFps: "28–35 FPS",
      architecture: "YOLOv8 Workshop 4-Class",
    };
  }
  if (lower.includes("rf-detr") || lower.includes("baseline")) {
    return {
      map50: "86.2%",
      precision: "88.0%",
      recall: "84.5%",
      targetFps: "14–18 FPS",
      architecture: "RF-DETR Baseline",
    };
  }
  return {
    map50: "89.7%",
    precision: "91.2%",
    recall: "88.4%",
    targetFps: "24–30 FPS",
    architecture: "Repair Activity Vision",
  };
}

function VisionStudioContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "models" ? "models" : "studio";

  const { canMenu } = useAuth();
  const canEdit = canMenu("cv_config", "edit");
  const canDelete = canMenu("cv_config", "delete");
  const {
    isLoading,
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

  const [activeTab, setActiveTab] = useState<"studio" | "models">(initialTab);

  // FastAPI Engine Connection Settings
  const [fastApiUrl, setFastApiUrl] = useState("http://127.0.0.1:8000");
  const [apiKey, setApiKey] = useState("");
  const [hasServerApiKey, setHasServerApiKey] = useState(false);
  const [engineStatus, setEngineStatus] = useState<
    "connected" | "disconnected" | "testing"
  >("disconnected");
  const [engineLatency, setEngineLatency] = useState<number | null>(null);
  const [engineMessage, setEngineMessage] = useState<string | null>(null);

  // Model & Detection Parameters
  const [selectedEngineModel, setSelectedEngineModel] = useState("default");
  const [confThreshold, setConfThreshold] = useState<number | null>(null);

  // OpenCV Filter Parameters
  const [filterType, setFilterType] = useState("canny_edge");
  const [canny1, setCanny1] = useState(100);
  const [canny2, setCanny2] = useState(200);
  const [blurKernel, setBlurKernel] = useState(5);

  // Test Image Playground
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [inferenceError, setInferenceError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<DetectInferenceResult | null>(
    null
  );
  const [filterResult, setFilterResult] = useState<FilterPreviewResult | null>(
    null
  );
  const filterDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filterAbortRef = useRef<AbortController | null>(null);

  // Model AI Registration & Webhook Tester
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

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      let savedUrl: string | null = null;
      try {
        savedUrl = window.localStorage.getItem(CV_ENGINE_URL_KEY);
        if (savedUrl && !cancelled) setFastApiUrl(savedUrl);
      } catch {
        // Ignore storage read errors
      }
      if (!cancelled && !isLoading) {
        setConfThreshold(activeModel.confidenceThreshold);
      }

      // Auto-check server-configured CV_ENGINE_URL (or saved URL) on initial load
      try {
        const query =
          savedUrl && savedUrl !== "http://127.0.0.1:8000"
            ? `?engineUrl=${encodeURIComponent(savedUrl)}`
            : "";
        const res = await fetch(`/api/cv-engine${query}`, {
          cache: "no-store",
          credentials: "include",
        });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (typeof data?.hasServerApiKey === "boolean") {
          setHasServerApiKey(data.hasServerApiKey);
        }
        if (
          !savedUrl &&
          typeof data?.defaultEngineUrl === "string" &&
          data.defaultEngineUrl
        ) {
          setFastApiUrl(data.defaultEngineUrl);
        }
        if (res.ok && data?.connected) {
          setEngineLatency(
            typeof data.latencyMs === "number" ? data.latencyMs : null
          );
          setEngineStatus("connected");
          setEngineMessage(
            data.health?.app_name
              ? `Terhubung ke ${data.health.app_name} (${data.health.database ?? "ready"})`
              : "Server cv-engine aktif."
          );
        }
      } catch {
        // Leave disconnected if unreachable
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isLoading, activeModel.confidenceThreshold]);

  useEffect(() => {
    return () => {
      if (previewImage && previewImage.startsWith("blob:")) {
        URL.revokeObjectURL(previewImage);
      }
    };
  }, [previewImage]);

  const handleTestConnection = async () => {
    setEngineStatus("testing");
    setEngineMessage(null);
    try {
      window.localStorage.setItem(CV_ENGINE_URL_KEY, fastApiUrl.trim());
    } catch {
      // Ignore storage write errors
    }

    try {
      const res = await fetch(
        `/api/cv-engine?engineUrl=${encodeURIComponent(fastApiUrl.trim())}`,
        { cache: "no-store", credentials: "include" }
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.connected) {
        setEngineLatency(
          typeof data.latencyMs === "number" ? data.latencyMs : null
        );
        setEngineStatus("connected");
        setEngineMessage(
          data.health?.app_name
            ? `Terhubung ke ${data.health.app_name} (${data.health.database ?? "ready"})`
            : "Server cv-engine aktif."
        );
      } else {
        setEngineLatency(null);
        setEngineStatus("disconnected");
        setEngineMessage(
          data?.error ?? "cv-engine tidak dapat dijangkau (offline)."
        );
      }
    } catch {
      setEngineLatency(null);
      setEngineStatus("disconnected");
      setEngineMessage("Gagal memeriksa status cv-engine.");
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewImage(url);
    setTestResult(null);
    setFilterResult(null);
    setInferenceError(null);
  };

  const handleRunInference = async () => {
    if (!selectedFile || !canEdit) return;
    setIsProcessing(true);
    setInferenceError(null);

    try {
      const optimizedFile = await prepareImageForUpload(selectedFile);
      const form = new FormData();
      form.append("action", "detect");
      form.append("engineUrl", fastApiUrl.trim());
      if (apiKey.trim()) form.append("apiKey", apiKey.trim());
      form.append("file", optimizedFile);
      form.append(
        "confidence",
        String(confThreshold ?? activeModel.confidenceThreshold)
      );
      if (selectedEngineModel !== "default") {
        form.append("model_name", selectedEngineModel);
      }

      const res = await fetch("/api/cv-engine", {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.result) {
        setInferenceError(
          data?.error ?? "Inferensi gagal dijalankan pada cv-engine."
        );
        return;
      }

      const r = data.result;
      const timeMs =
        typeof r.execution_time_ms === "number" ? r.execution_time_ms : 0;
      const fps = timeMs > 0 ? Number((1000 / timeMs).toFixed(1)) : 0;

      setFilterResult(null);
      setTestResult({
        totalDetected: r.total_detected ?? 0,
        classes: r.classes_summary ?? {},
        fps,
        timeMs,
        annotatedImageBase64: r.annotated_image_base64 ?? null,
      });
      setEngineStatus("connected");
    } catch {
      setInferenceError("Gagal menghubungi proxy /api/cv-engine.");
    } finally {
      setIsProcessing(false);
    }
  };

  const applyFilterWithOptions = async (
    nextFilterType: string,
    nextCanny1: number,
    nextCanny2: number,
    nextBlurKernel: number
  ) => {
    if (!selectedFile || !canEdit) return;
    filterAbortRef.current?.abort();
    const controller = new AbortController();
    filterAbortRef.current = controller;

    setIsProcessing(true);
    setInferenceError(null);

    try {
      const optimizedFile = await prepareImageForUpload(selectedFile);
      const form = new FormData();
      form.append("action", "filter");
      form.append("engineUrl", fastApiUrl.trim());
      if (apiKey.trim()) form.append("apiKey", apiKey.trim());
      form.append("file", optimizedFile);
      form.append("filter_type", nextFilterType);
      form.append("canny1", String(nextCanny1));
      form.append("canny2", String(nextCanny2));
      form.append("blur_kernel", String(nextBlurKernel));

      const res = await fetch("/api/cv-engine", {
        method: "POST",
        credentials: "include",
        body: form,
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.result?.image_base64) {
        setInferenceError(
          data?.error ?? "Filter OpenCV gagal dijalankan pada cv-engine."
        );
        return;
      }

      const meta = data.result.metadata ?? {};
      const extraParts: string[] = [];
      if (typeof meta.contour_count === "number") {
        extraParts.push(`${meta.contour_count} kontur`);
      }
      if (typeof meta.faces_detected === "number") {
        extraParts.push(`${meta.faces_detected} wajah`);
      }
      if (typeof meta.note === "string" && meta.note) {
        extraParts.push(meta.note);
      }

      setTestResult(null);
      setFilterResult({
        imageBase64: data.result.image_base64,
        filter: String(meta.filter ?? nextFilterType),
        width: meta.width,
        height: meta.height,
        extra: extraParts.join(" · ") || undefined,
      });
      setEngineStatus("connected");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setInferenceError("Gagal menghubungi proxy /api/cv-engine.");
    } finally {
      if (filterAbortRef.current === controller) {
        setIsProcessing(false);
      }
    }
  };

  const handleApplyFilter = async () => {
    await applyFilterWithOptions(filterType, canny1, canny2, blurKernel);
  };

  const scheduleSliderFilterRefresh = (
    nextCanny1: number,
    nextCanny2: number,
    nextBlurKernel: number
  ) => {
    if (!selectedFile || !canEdit || !filterResult) return;
    if (filterDebounceRef.current) {
      clearTimeout(filterDebounceRef.current);
    }
    filterDebounceRef.current = setTimeout(() => {
      void applyFilterWithOptions(
        filterType,
        nextCanny1,
        nextCanny2,
        nextBlurKernel
      );
    }, 220);
  };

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

  const effectiveThreshold = confThreshold ?? activeModel.confidenceThreshold;
  const activeMetrics = resolveModelMetrics(activeModel.name);

  const displayedPreviewSrc =
    testResult?.annotatedImageBase64 ||
    filterResult?.imageBase64 ||
    previewImage;

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Unified Header + Tab Switcher */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#c26213]" strokeWidth={1.5} />
                <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em]">
                  Vision Studio & Manajemen Model AI
                </h2>
              </div>
              <p className="text-xs text-[#737373] mt-0.5">
                Uji inferensi <code className="font-mono">cv-engine/</code>, atur model AI di PostgreSQL, dan uji webhook Afi Vision
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-md bg-[#fafafa] border border-black/[0.08] text-xs text-[#525252]">
                Model aktif:{" "}
                {isLoading ? (
                  <span className="inline-block align-middle h-3.5 w-28 rounded bg-black/[0.08] animate-pulse" />
                ) : (
                  <span className="font-medium text-[#171717]">
                    {activeModel.name}
                  </span>
                )}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border tabular-nums ${
                  engineStatus === "connected"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : engineStatus === "testing"
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : "bg-[#f4f4f5] text-[#525252] border-black/[0.08]"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    engineStatus === "connected"
                      ? "bg-emerald-500"
                      : engineStatus === "testing"
                      ? "bg-amber-500"
                      : "bg-[#a3a3a3]"
                  }`}
                />
                {engineStatus === "connected"
                  ? `Engine Connected${engineLatency !== null ? ` (${engineLatency}ms)` : ""}`
                  : engineStatus === "testing"
                  ? "Checking..."
                  : "Engine Offline"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 pt-2 border-t border-black/[0.06] text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("studio")}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md font-medium transition-colors duration-150 cursor-pointer ${
                activeTab === "studio"
                  ? "bg-[#171717] text-white"
                  : "text-[#525252] hover:bg-[#f4f4f5]"
              }`}
            >
              <Sliders className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Inference & OpenCV Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("models")}
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md font-medium transition-colors duration-150 cursor-pointer ${
                activeTab === "models"
                  ? "bg-[#171717] text-white"
                  : "text-[#525252] hover:bg-[#f4f4f5]"
              }`}
            >
              <Cpu className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Model AI & Webhook ({isLoading ? "..." : models.length})</span>
            </button>
          </div>
        </div>

        {/* Panel Metrik Evaluasi Model AI */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
              <BarChart3 className="w-4 h-4 text-[#c26213]" strokeWidth={1.5} />
              <span>Metrik Performa Model AI</span>
            </div>
            <span className="text-[11px] font-mono text-[#737373]">
              {isLoading
                ? "Memuat profil model..."
                : `${activeMetrics.architecture} · v${activeModel.version}`}
            </span>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 animate-pulse">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="rounded-md border border-black/[0.06] bg-[#fafafa] p-3 space-y-1.5"
                >
                  <div className="h-3 w-16 rounded bg-black/[0.08]" />
                  <div className="h-5 w-14 rounded bg-black/[0.08]" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-md border border-black/[0.06] bg-[#fafafa] px-3 py-2.5">
                <div className="text-[11px] text-[#737373]">mAP@0.5 (Val)</div>
                <div className="text-base font-semibold font-mono text-[#171717] tabular-nums mt-0.5">
                  {activeMetrics.map50}
                </div>
              </div>
              <div className="rounded-md border border-black/[0.06] bg-[#fafafa] px-3 py-2.5">
                <div className="text-[11px] text-[#737373]">Precision</div>
                <div className="text-base font-semibold font-mono text-emerald-700 tabular-nums mt-0.5">
                  {activeMetrics.precision}
                </div>
              </div>
              <div className="rounded-md border border-black/[0.06] bg-[#fafafa] px-3 py-2.5">
                <div className="text-[11px] text-[#737373]">Recall</div>
                <div className="text-base font-semibold font-mono text-[#0089b6] tabular-nums mt-0.5">
                  {activeMetrics.recall}
                </div>
              </div>
              <div className="rounded-md border border-black/[0.06] bg-[#fafafa] px-3 py-2.5">
                <div className="text-[11px] text-[#737373]">
                  {testResult ? "Live FPS / Latency" : "Target Inference"}
                </div>
                <div className="text-base font-semibold font-mono text-[#c26213] tabular-nums mt-0.5">
                  {testResult
                    ? `${testResult.fps} FPS (${testResult.timeMs}ms)`
                    : activeMetrics.targetFps}
                </div>
              </div>
            </div>
          )}
        </div>

        {modelsSyncError && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-medium text-rose-700">
            {modelsSyncError}
          </div>
        )}

        {activeTab === "studio" ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Left Column: Parameter & Controls */}
            <div className="xl:col-span-6 space-y-4">
              {/* 1. FastAPI Endpoint Setting */}
              <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-black/[0.06] pb-2.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                    <Server
                      className="w-4 h-4 text-[#737373]"
                      strokeWidth={1.5}
                    />
                    <span>Koneksi backend FastAPI</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#c26213] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" strokeWidth={1.5} />
                    Test Ping
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <label className="font-medium text-[#525252] block">
                      FastAPI server URL
                    </label>
                    <input
                      type="text"
                      value={fastApiUrl}
                      onChange={(e) => setFastApiUrl(e.target.value)}
                      className="w-full h-9 px-3 rounded-md border border-black/[0.10] font-mono text-xs text-[#171717] outline-none focus:border-[#f18f38] transition-colors duration-150"
                      placeholder="http://127.0.0.1:8000"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-[#525252] block">
                      API Key cv-engine (X-API-Key)
                    </label>
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      className="w-full h-9 px-3 rounded-md border border-black/[0.10] font-mono text-xs text-[#171717] outline-none focus:border-[#f18f38] transition-colors duration-150"
                      placeholder={
                        hasServerApiKey
                          ? "Tersimpan di server (kosongkan untuk default)"
                          : "Opsional jika CV_ENGINE_API_KEY diset"
                      }
                    />
                  </div>
                </div>

                {engineMessage && (
                  <div
                    className={`text-[11px] px-2.5 py-1.5 rounded border ${
                      engineStatus === "connected"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                        : "bg-[#fafafa] border-black/[0.08] text-[#525252]"
                    }`}
                  >
                    {engineMessage}
                  </div>
                )}
              </div>

              {/* 2. YOLO Model & Confidence */}
              <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3.5">
                <div className="flex items-center justify-between border-b border-black/[0.06] pb-2.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                    <Cpu className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
                    <span>Parameter deteksi YOLO</span>
                  </div>
                  <span className="text-[11px] font-mono text-[#737373] bg-[#f4f4f5] px-2 py-0.5 rounded">
                    cv-engine/weights
                  </span>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="space-y-1">
                    <label className="font-medium text-[#525252] block">
                      Model weights di cv-engine
                    </label>
                    <select
                      value={selectedEngineModel}
                      onChange={(e) => setSelectedEngineModel(e.target.value)}
                      className="w-full h-9 px-3 rounded-md border border-black/[0.10] bg-white font-medium text-[#171717] outline-none focus:border-[#f18f38] cursor-pointer"
                    >
                      <option value="default">
                        Default Engine (exp-5.pt / CV_MODEL_NAME)
                      </option>
                      <option value="exp-5.pt">
                        exp-5.pt (Model Workshop Terbaru 4-Class)
                      </option>
                      <option value="exp-4.pt">
                        exp-4.pt (Model Workshop v4 4-Class)
                      </option>
                      <option value="mod2.pt">
                        mod2.pt (Model Workshop v2 4-Class)
                      </option>
                      <option value="mod2.onnx">
                        mod2.onnx (ONNX Runtime)
                      </option>
                      <option value="yolov8n.onnx">yolov8n.onnx (COCO)</option>
                    </select>
                  </div>

                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#525252]">
                        Confidence threshold (tersimpan ke model aktif)
                      </span>
                      <span className="font-mono font-medium text-[#c26213] tabular-nums">
                        {isLoading ? "--" : effectiveThreshold.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.1"
                      max="0.95"
                      step="0.05"
                      disabled={!canEdit || isLoading}
                      value={effectiveThreshold}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setConfThreshold(v);
                        updateActiveThreshold(v);
                      }}
                      className="w-full accent-[#f18f38] cursor-pointer disabled:opacity-50"
                    />
                    <div className="flex justify-between text-[11px] text-[#737373] tabular-nums">
                      <span>Sensitif (0.10)</span>
                      <span>Standar (0.50)</span>
                      <span>Ketat (0.95)</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. OpenCV Preprocessing & Filters */}
              <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-black/[0.06] pb-2.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                    <Filter
                      className="w-4 h-4 text-[#737373]"
                      strokeWidth={1.5}
                    />
                    <span>Filter OpenCV (/api/v1/cv/filter)</span>
                  </div>
                </div>

                <div className="space-y-3 text-xs">
                  <div className="space-y-1">
                    <label className="font-medium text-[#525252] block">
                      Jenis filter
                    </label>
                    <select
                      value={filterType}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setFilterType(nextVal);
                        if (selectedFile && canEdit) {
                          void applyFilterWithOptions(
                            nextVal,
                            canny1,
                            canny2,
                            blurKernel
                          );
                        }
                      }}
                      className="w-full h-9 px-3 rounded-md border border-black/[0.10] bg-white font-medium text-[#171717] outline-none focus:border-[#f18f38] cursor-pointer"
                    >
                      <option value="canny_edge">
                        Canny Edge Detection (Deteksi Tepi)
                      </option>
                      <option value="contours">
                        Contour Detection (Deteksi Kontur)
                      </option>
                      <option value="clahe">
                        CLAHE Contrast Boost (Perjelas Area Gelap)
                      </option>
                      <option value="sharpen">
                        Sharpen (Pertajam Detail Foto)
                      </option>
                      <option value="gaussian_blur">
                        Gaussian Blur (Denoising)
                      </option>
                      <option value="threshold">
                        Binary Threshold (Hitam-Putih)
                      </option>
                      <option value="grayscale">
                        Grayscale Conversion (Abu-abu)
                      </option>
                    </select>
                  </div>

                  {filterType === "canny_edge" && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-[#525252]">Canny T1</span>
                          <span className="font-mono text-[#171717]">
                            {canny1}
                          </span>
                        </div>
                        <input
                          type="range"
                          min="20"
                          max="250"
                          step="10"
                          value={canny1}
                          onChange={(e) => {
                            const nextVal = Number(e.target.value);
                            setCanny1(nextVal);
                            scheduleSliderFilterRefresh(
                              nextVal,
                              canny2,
                              blurKernel
                            );
                          }}
                          className="w-full accent-[#171717] cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-[#525252]">Canny T2</span>
                          <span className="font-mono text-[#171717]">
                            {canny2}
                          </span>
                        </div>
                        <input
                          type="range"
                          min="50"
                          max="350"
                          step="10"
                          value={canny2}
                          onChange={(e) => {
                            const nextVal = Number(e.target.value);
                            setCanny2(nextVal);
                            scheduleSliderFilterRefresh(
                              canny1,
                              nextVal,
                              blurKernel
                            );
                          }}
                          className="w-full accent-[#171717] cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  {filterType === "gaussian_blur" && (
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-[#525252]">Blur Kernel Size</span>
                        <span className="font-mono text-[#171717]">
                          {blurKernel}×{blurKernel}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="3"
                        max="21"
                        step="2"
                        value={blurKernel}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          setBlurKernel(nextVal);
                          scheduleSliderFilterRefresh(canny1, canny2, nextVal);
                        }}
                        className="w-full accent-[#171717] cursor-pointer"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/[0.06]">
                    {selectedFile ? (
                      <>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!canEdit || isProcessing}
                            onClick={handleApplyFilter}
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171717] hover:bg-[#262626] text-white cursor-pointer disabled:opacity-50"
                          >
                            <Filter className="w-3.5 h-3.5" strokeWidth={1.5} />
                            <span>Terapkan Filter</span>
                          </button>
                          {(filterResult || testResult) && (
                            <button
                              type="button"
                              onClick={() => {
                                setFilterResult(null);
                                setTestResult(null);
                                setInferenceError(null);
                              }}
                              className="inline-flex items-center h-8 px-2.5 rounded-md text-xs font-medium border border-black/[0.10] bg-white hover:bg-[#f4f4f5] text-[#525252] cursor-pointer"
                            >
                              Reset ke Foto Asli
                            </button>
                          )}
                        </div>
                        <span className="text-[11px] text-[#737373]">
                          Otomatis update saat filter diganti
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] text-[#737373]">
                        Upload foto di panel kanan terlebih dahulu untuk menguji filter OpenCV.
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Interactive Test Bench */}
            <div className="xl:col-span-6 space-y-4">
              <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3.5 flex flex-col h-full">
                <div className="flex items-center justify-between border-b border-black/[0.06] pb-2.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                    <Sliders
                      className="w-4 h-4 text-[#737373]"
                      strokeWidth={1.5}
                    />
                    <span>Interactive inference test bench</span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-black/[0.08] bg-[#f4f4f5] text-[#171717] text-xs font-medium cursor-pointer hover:bg-[#e5e5e5] transition-colors duration-150">
                    <UploadCloud
                      className="w-3.5 h-3.5 text-[#525252]"
                      strokeWidth={1.5}
                    />
                    <span>Upload foto</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Preview Box */}
                <div className="flex-1 min-h-[300px] rounded-md border border-dashed border-black/[0.16] bg-[#111113] flex flex-col items-center justify-center relative overflow-hidden p-2">
                  {displayedPreviewSrc ? (
                    <div className="relative w-full h-full flex items-center justify-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={displayedPreviewSrc}
                        alt="Uji inferensi"
                        className="max-h-[340px] w-auto object-contain rounded"
                      />
                    </div>
                  ) : (
                    <div className="text-center text-[#a1a1a6] space-y-2 p-6">
                      <Camera
                        className="w-9 h-9 text-[#71717a] mx-auto"
                        strokeWidth={1.5}
                      />
                      <div className="text-sm font-medium text-[#ededed]">
                        Belum ada gambar diunggah
                      </div>
                      <p className="text-xs text-[#71717a] max-w-sm">
                        Upload frame CCTV atau foto workshop untuk menguji deteksi YOLO maupun filter OpenCV secara nyata melalui cv-engine
                      </p>
                    </div>
                  )}
                </div>

                {inferenceError && (
                  <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">
                    {inferenceError}
                  </div>
                )}

                {/* Action & Stats Footer */}
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!selectedFile || !canEdit || isProcessing}
                      onClick={handleRunInference}
                      className={`flex-1 h-9 px-3 rounded-md font-medium text-xs flex items-center justify-center gap-2 transition-colors duration-150 ${
                        selectedFile && canEdit && !isProcessing
                          ? "bg-[#171717] hover:bg-[#262626] text-white cursor-pointer"
                          : "bg-[#f4f4f5] text-[#a3a3a3] cursor-not-allowed"
                      }`}
                    >
                      {isProcessing ? (
                        <>
                          <RefreshCw
                            className="w-3.5 h-3.5 animate-spin"
                            strokeWidth={1.5}
                          />
                          <span>Memproses...</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" strokeWidth={1.5} />
                          <span>Jalankan Deteksi YOLO</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={!selectedFile || !canEdit || isProcessing}
                      onClick={handleApplyFilter}
                      className={`h-9 px-3 rounded-md font-medium text-xs flex items-center justify-center gap-2 border transition-colors duration-150 ${
                        selectedFile && canEdit && !isProcessing
                          ? "bg-white hover:bg-[#f4f4f5] text-[#171717] border-black/[0.12] cursor-pointer"
                          : "bg-[#f4f4f5] text-[#a3a3a3] border-black/[0.06] cursor-not-allowed"
                      }`}
                    >
                      <Filter className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Uji Filter OpenCV</span>
                    </button>
                  </div>

                  {testResult && (
                    <div className="p-3 rounded-md bg-[#fafafa] border border-black/[0.08] grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                      <div>
                        <div className="text-[11px] text-[#737373]">
                          Total objek
                        </div>
                        <div className="text-base font-medium text-[#171717] tabular-nums">
                          {testResult.totalDetected}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#737373]">
                          Latency
                        </div>
                        <div className="text-base font-medium text-[#c26213] tabular-nums">
                          {testResult.timeMs} ms
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#737373]">
                          Throughput
                        </div>
                        <div className="text-base font-medium text-emerald-700 tabular-nums">
                          {testResult.fps} FPS
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#737373]">
                          Classes
                        </div>
                        <div className="text-xs font-medium text-[#171717] truncate mt-1 tabular-nums">
                          {Object.keys(testResult.classes).length > 0
                            ? Object.entries(testResult.classes)
                                .map(([k, v]) => `${k}:${v}`)
                                .join(", ")
                            : "-"}
                        </div>
                      </div>
                    </div>
                  )}

                  {filterResult && (
                    <div className="p-3 rounded-md bg-[#fafafa] border border-black/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[#525252]">
                        Filter aktif:{" "}
                        <span className="font-mono font-medium text-[#171717]">
                          {filterResult.filter}
                        </span>
                      </span>
                      <span className="font-mono text-[#737373] tabular-nums">
                        {filterResult.width && filterResult.height
                          ? `${filterResult.width}×${filterResult.height}`
                          : ""}
                        {filterResult.extra ? ` · ${filterResult.extra}` : ""}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Left: Model List & Webhook */}
            <div className="xl:col-span-7 space-y-4">
              <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
                    <Cpu className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
                    <span>Daftar model terdaftar ({models.length})</span>
                  </div>
                  <span className="text-xs text-[#737373]">
                    Aktif:{" "}
                    {isLoading ? (
                      <span className="inline-block align-middle h-3.5 w-28 rounded bg-black/[0.08] animate-pulse" />
                    ) : (
                      <span className="font-medium text-[#171717]">
                        {activeModel.name}
                      </span>
                    )}
                  </span>
                </div>

                <div className="divide-y divide-black/[0.06] border border-black/[0.08] rounded-md overflow-hidden">
                  {isLoading ? (
                    <div className="p-4 space-y-2.5 animate-pulse">
                      <div className="h-10 rounded bg-black/[0.06]" />
                      <div className="h-10 rounded bg-black/[0.06]" />
                    </div>
                  ) : models.map((model) => (
                    <div
                      key={model.id}
                      className={`px-3.5 py-3 flex flex-wrap items-center justify-between gap-3 ${
                        model.active
                          ? "bg-[#fff7ed]/70 border-l-2 border-l-[#f18f38]"
                          : "bg-white hover:bg-[#fafafa]"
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
                              <CheckCircle2
                                className="w-3 h-3"
                                strokeWidth={1.5}
                              />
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
                      {isLoading
                        ? "--"
                        : activeModel.confidenceThreshold.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.3"
                    max="0.95"
                    step="0.05"
                    disabled={!canEdit || isLoading}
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
                    <Webhook
                      className="w-4 h-4 text-[#737373]"
                      strokeWidth={1.5}
                    />
                    <span>Endpoint integrasi Afi Vision</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleTestWebhook}
                    disabled={!canEdit}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors duration-150 cursor-pointer disabled:opacity-50"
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

            {/* Right: Register Model Form */}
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
        )}
      </div>
    </DashboardShell>
  );
}

export default function CvConfigClient() {
  return (
    <Suspense
      fallback={
        <DashboardShell>
          <div className="rounded-lg bg-white border border-black/[0.08] p-6 text-xs text-[#737373]">
            Memuat Vision Studio & Model AI...
          </div>
        </DashboardShell>
      }
    >
      <VisionStudioContent />
    </Suspense>
  );
}

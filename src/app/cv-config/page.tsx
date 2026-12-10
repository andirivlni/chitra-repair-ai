"use client";

import React, { useEffect, useState } from "react";
import {
  Camera,
  Cpu,
  Eye,
  Filter,
  Play,
  RefreshCw,
  Server,
  Sliders,
  UploadCloud,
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

export default function CvConfigPage() {
  const { canMenu } = useAuth();
  const canEdit = canMenu("cv_config", "edit");
  const { activeModel, updateActiveThreshold } = useWorkshop();

  // FastAPI Engine Connection Settings
  const [fastApiUrl, setFastApiUrl] = useState("http://127.0.0.1:8000");
  const [apiKey, setApiKey] = useState("");
  const [engineStatus, setEngineStatus] = useState<
    "connected" | "disconnected" | "testing"
  >("disconnected");
  const [engineLatency, setEngineLatency] = useState<number | null>(null);
  const [engineMessage, setEngineMessage] = useState<string | null>(null);

  // Model & Detection Parameters
  const [selectedEngineModel, setSelectedEngineModel] = useState("default");
  const [confThreshold, setConfThreshold] = useState(
    activeModel.confidenceThreshold
  );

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

  useEffect(() => {
    Promise.resolve().then(() => {
      try {
        const savedUrl = window.localStorage.getItem(CV_ENGINE_URL_KEY);
        if (savedUrl) setFastApiUrl(savedUrl);
      } catch {
        // Ignore storage read errors
      }
      setConfThreshold(activeModel.confidenceThreshold);
    });
  }, [activeModel.confidenceThreshold]);

  // Revoke object URL on change/unmount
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
      const form = new FormData();
      form.append("action", "detect");
      form.append("engineUrl", fastApiUrl.trim());
      if (apiKey.trim()) form.append("apiKey", apiKey.trim());
      form.append("file", selectedFile);
      form.append("confidence", String(confThreshold));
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

  const handleApplyFilter = async () => {
    if (!selectedFile || !canEdit) return;
    setIsProcessing(true);
    setInferenceError(null);

    try {
      const form = new FormData();
      form.append("action", "filter");
      form.append("engineUrl", fastApiUrl.trim());
      if (apiKey.trim()) form.append("apiKey", apiKey.trim());
      form.append("file", selectedFile);
      form.append("filter_type", filterType);
      form.append("canny1", String(canny1));
      form.append("canny2", String(canny2));
      form.append("blur_kernel", String(blurKernel));

      const res = await fetch("/api/cv-engine", {
        method: "POST",
        credentials: "include",
        body: form,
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

      setTestResult(null);
      setFilterResult({
        imageBase64: data.result.image_base64,
        filter: String(meta.filter ?? filterType),
        width: meta.width,
        height: meta.height,
        extra: extraParts.join(" · ") || undefined,
      });
      setEngineStatus("connected");
    } catch {
      setInferenceError("Gagal menghubungi proxy /api/cv-engine.");
    } finally {
      setIsProcessing(false);
    }
  };

  const displayedPreviewSrc =
    testResult?.annotatedImageBase64 ||
    filterResult?.imageBase64 ||
    previewImage;

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Header */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#c26213]" strokeWidth={1.5} />
              <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em]">
                Vision Studio & FastAPI Engine
              </h2>
            </div>
            <p className="text-xs text-[#737373] mt-0.5">
              Uji inferensi YOLO dan filter OpenCV secara langsung melalui backend{" "}
              <code className="px-1.5 py-0.5 bg-[#f4f4f5] rounded text-[#525252] font-mono">
                cv-engine/
              </code>{" "}
              (proxy <code className="font-mono">/api/cv-engine</code>)
            </p>
          </div>

          <div className="flex items-center gap-2">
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

        {/* Main Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Left Column: Parameter & Controls */}
          <div className="xl:col-span-6 space-y-4">
            {/* 1. FastAPI Endpoint Setting */}
            <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-black/[0.06] pb-2.5">
                <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                  <Server className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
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
                    placeholder="Opsional jika CV_ENGINE_API_KEY diset"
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
                      Default Engine (yolov8n / fallback OpenCV)
                    </option>
                    <option value="mod2.pt">
                      mod2.pt (Model Workshop 4-Class)
                    </option>
                    <option value="mod2.onnx">mod2.onnx (ONNX Runtime)</option>
                    <option value="yolov8n.onnx">yolov8n.onnx (COCO)</option>
                  </select>
                </div>

                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#525252]">
                      Confidence threshold (tersimpan ke model aktif)
                    </span>
                    <span className="font-mono font-medium text-[#c26213] tabular-nums">
                      {confThreshold.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="0.95"
                    step="0.05"
                    disabled={!canEdit}
                    value={confThreshold}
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
                  <Filter className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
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
                    onChange={(e) => setFilterType(e.target.value)}
                    className="w-full h-9 px-3 rounded-md border border-black/[0.10] bg-white font-medium text-[#171717] outline-none focus:border-[#f18f38] cursor-pointer"
                  >
                    <option value="canny_edge">
                      Canny Edge Detection (Deteksi Kontur)
                    </option>
                    <option value="gaussian_blur">
                      Gaussian Blur (Denoising)
                    </option>
                    <option value="threshold">Binary Threshold</option>
                    <option value="grayscale">Grayscale Conversion</option>
                    <option value="contours">Contour Detection</option>
                    <option value="face_detect">
                      Haar Cascade Face Detect
                    </option>
                  </select>
                </div>

                {filterType === "canny_edge" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-[#525252]">Canny T1</span>
                        <span className="font-mono text-[#171717]">{canny1}</span>
                      </div>
                      <input
                        type="range"
                        min="20"
                        max="250"
                        step="10"
                        value={canny1}
                        onChange={(e) => setCanny1(Number(e.target.value))}
                        className="w-full accent-[#171717] cursor-pointer"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-[#525252]">Canny T2</span>
                        <span className="font-mono text-[#171717]">{canny2}</span>
                      </div>
                      <input
                        type="range"
                        min="50"
                        max="350"
                        step="10"
                        value={canny2}
                        onChange={(e) => setCanny2(Number(e.target.value))}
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
                      onChange={(e) => setBlurKernel(Number(e.target.value))}
                      className="w-full accent-[#171717] cursor-pointer"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Test Bench */}
          <div className="xl:col-span-6 space-y-4">
            <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3.5 flex flex-col h-full">
              <div className="flex items-center justify-between border-b border-black/[0.06] pb-2.5">
                <div className="flex items-center gap-2 text-xs font-medium text-[#171717]">
                  <Sliders className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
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

                {/* Telemetry Output */}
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
                      <div className="text-[11px] text-[#737373]">Latency</div>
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
                      <div className="text-[11px] text-[#737373]">Classes</div>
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
      </div>
    </DashboardShell>
  );
}

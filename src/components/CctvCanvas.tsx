"use client";

import React, { useEffect, useRef, useState } from "react";
import { DetectionBox, Zone } from "@/types/workshop";

interface CctvCanvasProps {
  cameraId: string;
  cameraName: string;
  streamUrl?: string;
  zones: Zone[];
  detections: DetectionBox[];
  confidenceThreshold: number;
  showZones: boolean;
  showDetections: boolean;
  isEditingZones?: boolean;
  selectedZoneId?: string | null;
  onSelectZone?: (zoneId: string) => void;
  onUpdateZonePoints?: (zoneId: string, points: { x: number; y: number }[]) => void;
  compact?: boolean;
  fillContainer?: boolean;
  useExternalDetections?: boolean;
  externalBadge?: string;
  onDetectionsChange?: (boxes: DetectionBox[], videoTime?: number) => void;
}

function getInterpolatedBoxes(
  timeline: Array<{ time: number; boxes: DetectionBox[] }>,
  currentTime: number
): DetectionBox[] {
  if (timeline.length === 0) return [];
  if (currentTime <= timeline[0].time) return timeline[0].boxes;
  const last = timeline[timeline.length - 1];
  if (currentTime >= last.time) return last.boxes;

  // Binary search for first frame with time > currentTime
  let lo = 0;
  let hi = timeline.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (timeline[mid].time <= currentTime) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const nextFrame = timeline[lo];
  const prevFrame = timeline[Math.max(0, lo - 1)];
  const span = nextFrame.time - prevFrame.time;
  if (span <= 0.001) return prevFrame.boxes;

  const alpha = Math.max(0, Math.min(1, (currentTime - prevFrame.time) / span));
  const usedNext = new Set<number>();
  const result: DetectionBox[] = [];

  for (const box of prevFrame.boxes) {
    const bx = box.x + box.w / 2;
    const by = box.y + box.h / 2;
    let bestIdx = -1;
    let bestDist = 12; // max 12% screen shift between keyframes
    for (let j = 0; j < nextFrame.boxes.length; j++) {
      if (usedNext.has(j)) continue;
      const nb = nextFrame.boxes[j];
      if (nb.label !== box.label) continue;
      const nbx = nb.x + nb.w / 2;
      const nby = nb.y + nb.h / 2;
      const dist = Math.hypot(nbx - bx, nby - by);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = j;
      }
    }

    if (bestIdx >= 0) {
      usedNext.add(bestIdx);
      const nb = nextFrame.boxes[bestIdx];
      result.push({
        ...box,
        x: box.x + (nb.x - box.x) * alpha,
        y: box.y + (nb.y - box.y) * alpha,
        w: box.w + (nb.w - box.w) * alpha,
        h: box.h + (nb.h - box.h) * alpha,
        confidence: box.confidence + (nb.confidence - box.confidence) * alpha,
      });
    } else if (alpha < 0.5) {
      result.push(box);
    }
  }

  if (alpha >= 0.5) {
    for (let j = 0; j < nextFrame.boxes.length; j++) {
      if (!usedNext.has(j)) {
        result.push(nextFrame.boxes[j]);
      }
    }
  }

  return result;
}

export function CctvCanvas({
  cameraId,
  cameraName,
  streamUrl,
  zones,
  detections,
  confidenceThreshold,
  showZones,
  showDetections,
  isEditingZones = false,
  selectedZoneId = null,
  onSelectZone,
  onUpdateZonePoints,
  compact = false,
  fillContainer = false,
  useExternalDetections = false,
  externalBadge,
  onDetectionsChange,
}: CctvCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastReportedTimeRef = useRef<number | null>(null);
  const lastParentNotifyRef = useRef<number>(0);
  const onDetectionsChangeRef = useRef(onDetectionsChange);
  useEffect(() => {
    onDetectionsChangeRef.current = onDetectionsChange;
  }, [onDetectionsChange]);
  const [draggingVertex, setDraggingVertex] = useState<{
    zoneId: string;
    index: number;
  } | null>(null);
  const [clockText, setClockText] = useState("12-11-2026 Thu 08:43:11");

  // Real-time track from mod2.pt inference
  const [timeline, setTimeline] = useState<Array<{ time: number; boxes: DetectionBox[] }>>([]);
  const [currentBoxes, setCurrentBoxes] = useState<DetectionBox[]>(detections);

  useEffect(() => {
    if (useExternalDetections) return;

    // Determine which track JSON to load based on video or camera
    let trackUrl = "/cctv-detections-track.json";
    if (streamUrl?.includes("repair-ws-1") || streamUrl?.includes("ws-1") || cameraId === "cctv-01") {
      trackUrl = "/cctv-detections-track-ws1.json";
    } else if (
      streamUrl?.includes("repair-ws-2") ||
      streamUrl?.includes("ws-2") ||
      streamUrl?.includes("cctv-workshop-2") ||
      cameraId === "cctv-02"
    ) {
      trackUrl = "/cctv-detections-track-ws2.json";
    }

    let cancelled = false;
    lastReportedTimeRef.current = null;

    fetch(trackUrl)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data && data.timeline) {
          setTimeline(data.timeline);
          if (data.timeline.length > 0 && data.timeline[0].boxes) {
            const firstBoxes = data.timeline[0].boxes;
            lastReportedTimeRef.current = data.timeline[0].time;
            setCurrentBoxes(firstBoxes);
            onDetectionsChangeRef.current?.(firstBoxes, data.timeline[0].time);
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [cameraId, streamUrl, useExternalDetections]);

  const syncBoxesToVideo = () => {
    if (!videoRef.current || timeline.length === 0) return;
    const currentTime = videoRef.current.currentTime;
    // Update at ~10 Hz (every 0.09s) matching the 10 FPS video stream
    if (
      lastReportedTimeRef.current !== null &&
      Math.abs(currentTime - lastReportedTimeRef.current) < 0.09
    ) {
      return;
    }
    lastReportedTimeRef.current = currentTime;
    const interpolated = getInterpolatedBoxes(timeline, currentTime);
    setCurrentBoxes(interpolated);

    const now = performance.now();
    if (now - lastParentNotifyRef.current >= 400) {
      lastParentNotifyRef.current = now;
      onDetectionsChangeRef.current?.(interpolated, currentTime);
    }
  };

  useEffect(() => {
    if (timeline.length === 0 || useExternalDetections) return;
    let rafId = 0;
    const tick = () => {
      syncBoxesToVideo();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [timeline, useExternalDetections]);

  useEffect(() => {
    if (timeline.length === 0 || useExternalDetections) {
      setCurrentBoxes(detections);
    }
  }, [detections, timeline, useExternalDetections]);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, "0");
      const mm = String(now.getMonth() + 1).padStart(2, "0");
      const yyyy = now.getFullYear();
      const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const day = days[now.getDay()];
      const time = now.toTimeString().slice(0, 8);
      setClockText(`${dd}-${mm}-${yyyy} ${day} ${time}`);
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, []);

  const activeBoxes = useExternalDetections
    ? detections
    : currentBoxes.length > 0
    ? currentBoxes
    : detections;
  const visibleDetections = activeBoxes.filter(
    (d) => d.confidence >= confidenceThreshold
  );

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingVertex || !containerRef.current || !onUpdateZonePoints) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.max(
      2,
      Math.min(98, Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(1)))
    );
    const y = Math.max(
      2,
      Math.min(98, Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(1)))
    );

    const targetZone = zones.find((z) => z.id === draggingVertex.zoneId);
    if (!targetZone) return;

    const updatedPoints = targetZone.points.map((pt, idx) =>
      idx === draggingVertex.index ? { x, y } : pt
    );
    onUpdateZonePoints(targetZone.id, updatedPoints);
  };

  const handlePointerUp = () => {
    setDraggingVertex(null);
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full rounded-lg overflow-hidden bg-slate-900 border border-slate-700/80 select-none ${
        fillContainer ? "h-full min-h-[240px]" : "aspect-video"
      }`}
    >
      {/* Video Background (or SVG fallback / Mobile Telemetry backdrop) */}
      {streamUrl && !useExternalDetections ? (
        <video
          ref={videoRef}
          src={streamUrl}
          autoPlay
          loop
          muted
          playsInline
          onSeeked={syncBoxesToVideo}
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <svg
          viewBox="0 0 1000 562"
          className="w-full h-full object-cover"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <linearGradient id={`floor-${cameraId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#64748b" />
              <stop offset="35%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#78716c" />
            </linearGradient>
            <linearGradient id={`wall-${cameraId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#334155" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
          </defs>

          {/* Background Workshop Wall & Ceiling */}
          <rect x="0" y="0" width="1000" height="210" fill={`url(#wall-${cameraId})`} />
          {/* Floor */}
          <polygon
            points="0,210 1000,210 1000,562 0,562"
            fill={`url(#floor-${cameraId})`}
          />
          {/* Concrete floor grid lines */}
          <g stroke="#ffffff" strokeOpacity="0.12" strokeWidth="1.5">
            <line x1="200" y1="210" x2="50" y2="562" />
            <line x1="400" y1="210" x2="320" y2="562" />
            <line x1="600" y1="210" x2="680" y2="562" />
            <line x1="800" y1="210" x2="950" y2="562" />
            <line x1="0" y1="300" x2="1000" y2="300" />
            <line x1="0" y1="410" x2="1000" y2="410" />
          </g>

          {/* Workshop Pillars & Machinery Silhouettes */}
          <rect x="570" y="25" width="34" height="240" fill="#ca8a04" opacity="0.85" />
          <rect x="70" y="70" width="110" height="160" rx="4" fill="#cbd5e1" opacity="0.55" />
          <rect x="195" y="90" width="85" height="135" rx="4" fill="#94a3b8" opacity="0.6" />
          <rect x="700" y="130" width="130" height="170" rx="6" fill="#475569" opacity="0.7" />

          {/* Giant OTR Tire in Bay A (Z1) */}
          <g transform="translate(465, 345)">
            <ellipse cx="0" cy="0" rx="76" ry="44" fill="#1e293b" stroke="#0f172a" strokeWidth="6" />
            <ellipse cx="0" cy="0" rx="44" ry="24" fill="#475569" />
            <ellipse cx="0" cy="0" rx="22" ry="11" fill="#1e293b" />
          </g>

          {/* Tire in Bay B (Z2) */}
          <g transform="translate(360, 185)">
            <ellipse cx="0" cy="0" rx="36" ry="20" fill="#1e293b" stroke="#0f172a" strokeWidth="4" />
            <ellipse cx="0" cy="0" rx="18" ry="9" fill="#475569" />
          </g>

          {/* Equipment in Support Area (Z3) */}
          <g transform="translate(765, 325)">
            <rect x="-45" y="-50" width="90" height="100" rx="6" fill="#334155" opacity="0.7" />
            <circle cx="0" cy="0" r="22" fill="#0f172a" opacity="0.6" />
          </g>
        </svg>
      )}

      {/* CCTV Camera HUD */}
      <div className="absolute top-2.5 left-2.5 flex items-center gap-2 px-2.5 py-1 rounded-md bg-slate-950/80 border border-slate-700/80 text-white font-mono text-[11px] pointer-events-none z-10">
        <span className="flex items-center gap-1.5 text-rose-400 font-semibold tracking-wider text-[10px]">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
          LIVE
        </span>
        <span className="h-3 w-px bg-slate-700" />
        <span className="text-slate-100 font-semibold">{cameraName}</span>
        <span className="text-slate-400 hidden sm:inline">
          {useExternalDetections ? "• Mobile YOLO Feed" : "• 720p 10fps"}
        </span>
        <span className="text-slate-400 hidden md:inline">• {clockText}</span>
      </div>

      {isEditingZones ? (
        <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-md bg-amber-500 text-slate-950 font-semibold text-[11px] pointer-events-none z-10">
          Mode Edit Zona: Seret titik sudut polygon
        </div>
      ) : (
        <div className="absolute top-2.5 right-2.5 hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950/80 border border-slate-700/80 text-slate-300 font-mono text-[11px] pointer-events-none z-10">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span>{externalBadge ?? "Model: mod2.pt"}</span>
        </div>
      )}

      {/* Interactive SVG Overlay for Zones & Detections */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        {/* Polygon Zones */}
        {showZones &&
          zones.map((zone) => {
            const ptsStr = zone.points.map((p) => `${p.x},${p.y}`).join(" ");
            const isSelected = selectedZoneId === zone.id;
            const labelX =
              zone.points.reduce((acc, p) => acc + p.x, 0) / zone.points.length;
            const labelY =
              Math.max(...zone.points.map((p) => p.y)) - 3;

            return (
              <g key={zone.id}>
                <polygon
                  points={ptsStr}
                  fill={zone.color}
                  fillOpacity={isSelected ? 0.22 : 0.12}
                  stroke={zone.color}
                  strokeWidth={isSelected ? 2 : 1.2}
                  vectorEffect="non-scaling-stroke"
                  className={isEditingZones ? "cursor-pointer" : ""}
                  onClick={() => isEditingZones && onSelectZone?.(zone.id)}
                />

                {/* Zone Label Pill */}
                {!compact && (
                  <g className="pointer-events-none">
                    <rect
                      x={Math.max(2, labelX - 11)}
                      y={Math.min(84, labelY - 3)}
                      width={22}
                      height={4.8}
                      rx={1}
                      fill={zone.color}
                      fillOpacity={0.92}
                    />
                    <text
                      x={Math.max(13, labelX)}
                      y={Math.min(87.2, labelY + 0.3)}
                      textAnchor="middle"
                      fontSize="2.2"
                      fontWeight="700"
                      fill="#0f172a"
                    >
                      {zone.code} • {zone.name}
                    </text>
                  </g>
                )}

                {/* Draggable Vertices in Edit Mode */}
                {isEditingZones &&
                  zone.points.map((pt, idx) => (
                    <circle
                      key={`${zone.id}-pt-${idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={1.35}
                      fill="#ffffff"
                      stroke={zone.color}
                      strokeWidth={0.6}
                      className="cursor-grab active:cursor-grabbing"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectZone?.(zone.id);
                        setDraggingVertex({ zoneId: zone.id, index: idx });
                      }}
                    />
                  ))}
              </g>
            );
          })}

        {/* Detection Bounding Boxes */}
        {showDetections &&
          visibleDetections.map((det) => {
            const colorMap: Record<string, string> = {
              Repairing: "#0089b6",
              "Not Working": "#ef4444",
              Sweeping: "#eab308",
              "Moving Tire": "#8b5cf6",
              "Not Repairing": "#0d9488",
            };
            const strokeColor = colorMap[det.label] ?? "#0089b6";
            const tagBg = strokeColor;
            const labelText = `${det.label} ${Math.round(det.confidence * 100)}%`;
            // Calculate proportional slim tag width
            const tagWidth = Math.max(6.5, labelText.length * 0.68);

            return (
              <g key={det.id} className="pointer-events-none">
                {/* Thin, crisp, non-obtrusive YOLO bounding box */}
                <rect
                  x={det.x}
                  y={det.y}
                  width={det.w}
                  height={det.h}
                  fill={strokeColor}
                  fillOpacity={0.05}
                  stroke={strokeColor}
                  strokeWidth={1.2}
                  vectorEffect="non-scaling-stroke"
                  rx={0.2}
                />

                {/* Sleek, compact label tag directly above bbox */}
                <rect
                  x={det.x}
                  y={Math.max(0.5, det.y - 2.5)}
                  width={tagWidth}
                  height={2.2}
                  rx={0.4}
                  fill={tagBg}
                  fillOpacity={0.92}
                />
                <text
                  x={det.x + 0.6}
                  y={Math.max(2.1, det.y - 0.8)}
                  fontSize="1.25"
                  fontWeight="600"
                  fill="#ffffff"
                  letterSpacing="0.02em"
                >
                  {labelText}
                </text>
              </g>
            );
          })}
      </svg>

      {/* Bottom Legend Bar */}
      {!compact && (
        <div className="absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-md bg-slate-950/80 backdrop-blur-sm text-xs text-white pointer-events-none">
          <div className="flex items-center gap-2.5">
            <span className="text-slate-300 font-medium">
              Legenda Kelas (mod2.pt):
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2 rounded-xs bg-[#0089b6]" />
              Repairing
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2 rounded-xs bg-[#ef4444]" />
              Not Working
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2 rounded-xs bg-[#eab308]" />
              Sweeping
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2 rounded-xs bg-[#8b5cf6]" />
              Moving Tire
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-slate-300 font-medium">
              Legenda Zona Workshop:
            </span>
            {zones.map((z) => (
              <span key={z.id} className="inline-flex items-center gap-1.5">
                <svg
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  viewBox="0 0 10 10"
                  aria-hidden="true"
                >
                  <rect width="10" height="10" rx="2" fill={z.color} />
                </svg>
                {z.code}: {z.name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}


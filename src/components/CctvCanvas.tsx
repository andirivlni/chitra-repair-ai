"use client";

import React, { useEffect, useRef, useState } from "react";
import { formatLocalTimeString } from "@/lib/date-utils";
import {
  insertPolygonPoint,
  removePolygonPoint,
} from "@/lib/detection-utils";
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
  modelLabel?: string;
  onDetectionsChange?: (boxes: DetectionBox[], videoTime?: number) => void;
}

const VIDEO_COORD_W = 1282;
const VIDEO_COORD_H = 720;
const TRACK_CACHE = new Map<string, Array<{ time: number; boxes: DetectionBox[] }>>();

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
    let bestDist = 4.5; // tight radius (% of frame) so boxes never jump between different mechanics

    // Zero pass: persistent ByteTrack trackId within reasonable motion range
    if (box.trackId) {
      for (let j = 0; j < nextFrame.boxes.length; j++) {
        if (usedNext.has(j)) continue;
        const nb = nextFrame.boxes[j];
        if (nb.trackId !== box.trackId) continue;
        const dist = Math.hypot(nb.x + nb.w / 2 - bx, nb.y + nb.h / 2 - by);
        if (dist < 8.0) {
          bestDist = dist;
          bestIdx = j;
          break;
        }
      }
    }

    // First pass: same-label nearest mechanic within tight radius
    if (bestIdx < 0) {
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
    }

    // Second pass: stationary mechanic whose activity label toggled between keyframes
    if (bestIdx < 0) {
      let bestAnyDist = 2.8;
      for (let j = 0; j < nextFrame.boxes.length; j++) {
        if (usedNext.has(j)) continue;
        const nb = nextFrame.boxes[j];
        const nbx = nb.x + nb.w / 2;
        const nby = nb.y + nb.h / 2;
        const dist = Math.hypot(nbx - bx, nby - by);
        if (dist < bestAnyDist) {
          bestAnyDist = dist;
          bestIdx = j;
        }
      }
    }

    if (bestIdx >= 0) {
      usedNext.add(bestIdx);
      const nb = nextFrame.boxes[bestIdx];
      result.push({
        ...box,
        label: alpha < 0.5 ? box.label : nb.label,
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
  modelLabel = "Model AI",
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

  // Real-time track from inference JSON
  const [loadedTrack, setLoadedTrack] = useState<{
    url: string;
    timeline: Array<{ time: number; boxes: DetectionBox[] }>;
  } | null>(null);
  const [currentBoxes, setCurrentBoxes] = useState<DetectionBox[]>([]);

  let trackUrl = "/cctv-detections-track.json";
  if (
    streamUrl?.includes("repair-ws-1") ||
    streamUrl?.includes("ws-1") ||
    cameraId === "cctv-01"
  ) {
    trackUrl = "/cctv-detections-track-ws1.json";
  } else if (
    streamUrl?.includes("repair-ws-2") ||
    streamUrl?.includes("ws-2") ||
    streamUrl?.includes("cctv-workshop-2") ||
    cameraId === "cctv-02"
  ) {
    trackUrl = "/cctv-detections-track-ws2.json";
  }

  const timeline = React.useMemo(
    () =>
      !useExternalDetections && loadedTrack?.url === trackUrl
        ? loadedTrack.timeline
        : [],
    [useExternalDetections, loadedTrack, trackUrl]
  );

  useEffect(() => {
    if (useExternalDetections) return;

    let cancelled = false;
    lastReportedTimeRef.current = null;

    const cached = TRACK_CACHE.get(trackUrl);
    if (cached && cached.length > 0) {
      Promise.resolve().then(() => {
        if (cancelled) return;
        setLoadedTrack({ url: trackUrl, timeline: cached });
        const videoTime = videoRef.current?.currentTime ?? cached[0].time;
        const initialBoxes = getInterpolatedBoxes(cached, videoTime);
        lastReportedTimeRef.current = videoTime;
        setCurrentBoxes(initialBoxes);
        onDetectionsChangeRef.current?.(initialBoxes, videoTime);
      });
      return () => {
        cancelled = true;
      };
    }

    fetch(trackUrl)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data && Array.isArray(data.timeline)) {
          TRACK_CACHE.set(trackUrl, data.timeline);
          setLoadedTrack({ url: trackUrl, timeline: data.timeline });
          if (data.timeline.length > 0) {
            const videoTime =
              videoRef.current?.currentTime ?? data.timeline[0].time;
            const initialBoxes = getInterpolatedBoxes(
              data.timeline,
              videoTime
            );
            lastReportedTimeRef.current = videoTime;
            setCurrentBoxes(initialBoxes);
            onDetectionsChangeRef.current?.(initialBoxes, videoTime);
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [trackUrl, useExternalDetections]);

  const syncBoxesToVideo = React.useCallback(
    (force = false) => {
      if (!videoRef.current || timeline.length === 0) return;
      const currentTime = videoRef.current.currentTime;
      // Update smoothly (~25 Hz cap) so boxes stay pinned to every 10 FPS video frame
      if (
        !force &&
        lastReportedTimeRef.current !== null &&
        Math.abs(currentTime - lastReportedTimeRef.current) < 0.04
      ) {
        return;
      }
      lastReportedTimeRef.current = currentTime;
      const interpolated = getInterpolatedBoxes(timeline, currentTime);
      setCurrentBoxes(interpolated);

      const now = performance.now();
      if (force || now - lastParentNotifyRef.current >= 400) {
        lastParentNotifyRef.current = now;
        onDetectionsChangeRef.current?.(interpolated, currentTime);
      }
    },
    [timeline]
  );

  const syncBoxesToVideoRef = useRef(syncBoxesToVideo);
  useEffect(() => {
    syncBoxesToVideoRef.current = syncBoxesToVideo;
  }, [syncBoxesToVideo]);

  useEffect(() => {
    if (timeline.length === 0 || useExternalDetections) return;
    let rafId = 0;
    const tick = () => {
      syncBoxesToVideoRef.current(false);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [timeline.length, useExternalDetections]);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const dd = String(now.getDate()).padStart(2, "0");
      const mm = String(now.getMonth() + 1).padStart(2, "0");
      const yyyy = now.getFullYear();
      const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const day = days[now.getDay()];
      const time = formatLocalTimeString(now);
      setClockText(`${dd}-${mm}-${yyyy} ${day} ${time}`);
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, []);

  const activeBoxes = useExternalDetections
    ? detections
    : streamUrl
    ? currentBoxes
    : currentBoxes.length > 0
    ? currentBoxes
    : detections;
  const visibleDetections = activeBoxes.filter(
    (d) => d.confidence >= confidenceThreshold
  );

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingVertex || !containerRef.current || !onUpdateZonePoints) return;
    const rect = containerRef.current.getBoundingClientRect();
    // Account for xMidYMid meet centering inside container
    const targetAspect = VIDEO_COORD_W / VIDEO_COORD_H;
    const containerAspect = rect.width / Math.max(1, rect.height);
    let contentW = rect.width;
    let contentH = rect.height;
    let offsetX = 0;
    let offsetY = 0;
    if (containerAspect > targetAspect) {
      contentW = rect.height * targetAspect;
      offsetX = (rect.width - contentW) / 2;
    } else if (containerAspect < targetAspect) {
      contentH = rect.width / targetAspect;
      offsetY = (rect.height - contentH) / 2;
    }

    const x = Math.max(
      2,
      Math.min(
        98,
        Number((((e.clientX - rect.left - offsetX) / contentW) * 100).toFixed(1))
      )
    );
    const y = Math.max(
      2,
      Math.min(
        98,
        Number((((e.clientY - rect.top - offsetY) / contentH) * 100).toFixed(1))
      )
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
      className={`relative w-full rounded-lg overflow-hidden bg-black border border-white/[0.08] select-none ${
        fillContainer ? "h-full min-h-[240px]" : "aspect-video"
      }`}
    >
      {/* Video Background (or SVG fallback / Mobile Telemetry backdrop) */}
      {streamUrl && !useExternalDetections ? (
        <video
          key={streamUrl}
          ref={videoRef}
          src={streamUrl}
          autoPlay
          loop
          muted
          playsInline
          onLoadedData={() => syncBoxesToVideoRef.current(true)}
          onSeeked={() => syncBoxesToVideoRef.current(true)}
          className="absolute inset-0 w-full h-full object-contain object-center"
        />
      ) : (
        <svg
          viewBox="0 0 1000 562"
          className="w-full h-full"
          preserveAspectRatio="xMidYMid meet"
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
      <div className="absolute top-2.5 left-2.5 flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#111113]/85 border border-white/[0.08] text-[#ededed] font-mono text-[11px] tabular-nums pointer-events-none z-10">
        <span className="flex items-center gap-1.5 text-[#ededed] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-[#e5484d]" />
          Live
        </span>
        <span className="h-3 w-px bg-white/10" />
        <span className="font-medium">{cameraName}</span>
        <span className="text-[#a1a1a6] hidden sm:inline">
          {useExternalDetections ? "Mobile feed" : "720p 10fps"}
        </span>
        <span className="text-[#76767d] hidden md:inline">{clockText}</span>
      </div>

      {isEditingZones ? (
        <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-md bg-[#f18f38] text-[#141416] font-medium text-[11px] pointer-events-none z-10">
          Mode edit zona: seret titik sudut
        </div>
      ) : (
        <div className="absolute top-2.5 right-2.5 hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#111113]/85 border border-white/[0.08] text-[#a1a1a6] font-mono text-[11px] pointer-events-none z-10">
          <span className="w-1.5 h-1.5 rounded-full bg-[#4cc38a]" />
          <span>{externalBadge ?? modelLabel}</span>
        </div>
      )}

      {/* Interactive SVG Overlay for Zones & Detections (locked 1282x720 meet aspect ratio with object-contain video) */}
      <svg
        viewBox={`0 0 ${VIDEO_COORD_W} ${VIDEO_COORD_H}`}
        preserveAspectRatio="xMidYMid meet"
        className="absolute inset-0 w-full h-full"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        {/* Polygon Zones */}
        {showZones &&
          zones.map((zone) => {
            const ptsStr = zone.points
              .map(
                (p) =>
                  `${(p.x / 100) * VIDEO_COORD_W},${(p.y / 100) * VIDEO_COORD_H}`
              )
              .join(" ");
            const isSelected = selectedZoneId === zone.id;
            const labelX =
              (zone.points.reduce((acc, p) => acc + p.x, 0) /
                zone.points.length /
                100) *
              VIDEO_COORD_W;
            const labelY =
              (Math.max(...zone.points.map((p) => p.y)) / 100) * VIDEO_COORD_H -
              22;

            return (
              <g key={zone.id}>
                <polygon
                  points={ptsStr}
                  fill={zone.color}
                  fillOpacity={isSelected ? 0.22 : 0.12}
                  stroke={zone.color}
                  strokeWidth={isSelected ? 2.2 : 1.4}
                  vectorEffect="non-scaling-stroke"
                  className={isEditingZones ? "cursor-pointer" : ""}
                  onClick={() => isEditingZones && onSelectZone?.(zone.id)}
                />

                {/* Zone Label Pill */}
                {!compact && (
                  <g className="pointer-events-none">
                    <rect
                      x={Math.max(24, labelX - 140)}
                      y={Math.min(VIDEO_COORD_H - 56, labelY - 22)}
                      width={280}
                      height={34}
                      rx={7}
                      fill={zone.color}
                      fillOpacity={0.92}
                    />
                    <text
                      x={Math.max(164, labelX)}
                      y={Math.min(VIDEO_COORD_H - 33, labelY + 1)}
                      textAnchor="middle"
                      fontSize="16"
                      fontWeight="700"
                      fill="#0f172a"
                    >
                      {zone.code} • {zone.name}
                    </text>
                  </g>
                )}

                {/* Edge Midpoint Add-Vertex Handles in Edit Mode */}
                {isEditingZones &&
                  isSelected &&
                  onUpdateZonePoints &&
                  zone.points.map((pt, idx) => {
                    const nextPt = zone.points[(idx + 1) % zone.points.length];
                    const mx = (((pt.x + nextPt.x) / 2) / 100) * VIDEO_COORD_W;
                    const my = (((pt.y + nextPt.y) / 2) / 100) * VIDEO_COORD_H;
                    return (
                      <g
                        key={`${zone.id}-mid-${idx}`}
                        className="cursor-copy opacity-85 hover:opacity-100"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectZone?.(zone.id);
                          const updated = insertPolygonPoint(zone.points, idx);
                          onUpdateZonePoints(zone.id, updated);
                          setDraggingVertex({
                            zoneId: zone.id,
                            index: idx + 1,
                          });
                        }}
                      >
                        <title>Klik untuk menambah titik zona</title>
                        <circle
                          cx={mx}
                          cy={my}
                          r={8}
                          fill={zone.color}
                          stroke="#ffffff"
                          strokeWidth={2}
                        />
                        <line
                          x1={mx - 3.5}
                          y1={my}
                          x2={mx + 3.5}
                          y2={my}
                          stroke="#ffffff"
                          strokeWidth={2}
                          strokeLinecap="round"
                        />
                        <line
                          x1={mx}
                          y1={my - 3.5}
                          x2={mx}
                          y2={my + 3.5}
                          stroke="#ffffff"
                          strokeWidth={2}
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  })}

                {/* Draggable Vertices in Edit Mode */}
                {isEditingZones &&
                  zone.points.map((pt, idx) => (
                    <circle
                      key={`${zone.id}-pt-${idx}`}
                      cx={(pt.x / 100) * VIDEO_COORD_W}
                      cy={(pt.y / 100) * VIDEO_COORD_H}
                      r={10}
                      fill="#ffffff"
                      stroke={zone.color}
                      strokeWidth={4.5}
                      className="cursor-grab active:cursor-grabbing"
                      onPointerDown={(e) => {
                        if (e.button === 2) return;
                        e.stopPropagation();
                        onSelectZone?.(zone.id);
                        setDraggingVertex({ zoneId: zone.id, index: idx });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (zone.points.length <= 3 || !onUpdateZonePoints) return;
                        onSelectZone?.(zone.id);
                        onUpdateZonePoints(
                          zone.id,
                          removePolygonPoint(zone.points, idx)
                        );
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (zone.points.length <= 3 || !onUpdateZonePoints) return;
                        onSelectZone?.(zone.id);
                        onUpdateZonePoints(
                          zone.id,
                          removePolygonPoint(zone.points, idx)
                        );
                      }}
                    >
                      <title>
                        {zone.points.length > 3
                          ? `Titik ${idx + 1} · Seret untuk geser · Klik kanan / 2x klik untuk hapus`
                          : `Titik ${idx + 1} · Seret untuk geser (minimal 3 titik)`}
                      </title>
                    </circle>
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
            const idPrefix = det.trackId ? `${det.trackId} ` : "";
            const labelText = `${idPrefix}${det.label} ${Math.round(det.confidence * 100)}%`;
            const bx = (det.x / 100) * VIDEO_COORD_W;
            const by = (det.y / 100) * VIDEO_COORD_H;
            const bw = (det.w / 100) * VIDEO_COORD_W;
            const bh = (det.h / 100) * VIDEO_COORD_H;
            const tagWidth = Math.max(84, Math.ceil(labelText.length * 7.6) + 14);
            const tagHeight = 20;
            const clampedTagX = Math.max(
              4,
              Math.min(VIDEO_COORD_W - tagWidth - 4, bx)
            );
            const clampedTagY = Math.max(
              4,
              Math.min(VIDEO_COORD_H - tagHeight - 4, by - tagHeight - 2)
            );

            return (
              <g key={det.id} className="pointer-events-none">
                {/* Thin, crisp, non-obtrusive YOLO bounding box */}
                <rect
                  x={bx}
                  y={by}
                  width={bw}
                  height={bh}
                  fill={strokeColor}
                  fillOpacity={0.05}
                  stroke={strokeColor}
                  strokeWidth={1.6}
                  vectorEffect="non-scaling-stroke"
                  rx={3}
                />

                {/* Sleek, compact label tag clamped inside canvas */}
                <rect
                  x={clampedTagX}
                  y={clampedTagY}
                  width={tagWidth}
                  height={tagHeight}
                  rx={4}
                  fill={tagBg}
                  fillOpacity={0.92}
                />
                <text
                  x={clampedTagX + 7}
                  y={clampedTagY + 14.5}
                  fontSize="12.5"
                  fontWeight="600"
                  fill="#ffffff"
                  letterSpacing="0.2"
                >
                  {labelText}
                </text>
              </g>
            );
          })}
      </svg>

      {/* Bottom Legend Bar */}
      {!compact && (
        <div className="absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-md bg-[#111113]/85 backdrop-blur-sm border border-white/[0.08] text-xs text-[#ededed] pointer-events-none">
          <div className="flex items-center gap-2.5">
            <span className="text-[#a1a1a6] font-normal">
              Kelas ({modelLabel}):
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
            <span className="text-[#a1a1a6] font-normal">
              Zona workshop:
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


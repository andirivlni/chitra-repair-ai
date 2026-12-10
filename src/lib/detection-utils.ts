import type { DetectionBox, Point2D, Zone } from "@/types/workshop";

export interface DetectionSummary {
  total: number;
  repairing: number;
  movingTire: number;
  sweeping: number;
  notWorking: number;
  ratio: number;
}

export function isPointInPolygon(
  x: number,
  y: number,
  points: { x: number; y: number }[]
): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x;
    const yi = points[i].y;
    const xj = points[j].x;
    const yj = points[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function resolveBoxZone(
  box: DetectionBox,
  cameraZones: Zone[]
): Zone | undefined {
  if (box.zoneId) {
    const explicit = cameraZones.find((z) => z.id === box.zoneId);
    if (explicit) return explicit;
  }
  const cx = box.x + box.w / 2;
  const footY = box.y + box.h * 0.75;
  const centerY = box.y + box.h / 2;
  return (
    cameraZones.find((z) => isPointInPolygon(cx, footY, z.points)) ??
    cameraZones.find((z) => isPointInPolygon(cx, centerY, z.points))
  );
}

export function summarizeDetections(boxes: DetectionBox[]): DetectionSummary {
  const total = boxes.length;
  let repairing = 0;
  let movingTire = 0;
  let sweeping = 0;
  let notWorking = 0;

  for (const box of boxes) {
    if (box.label === "Repairing") repairing++;
    else if (box.label === "Moving Tire") movingTire++;
    else if (box.label === "Sweeping") sweeping++;
    else if (box.label === "Not Working" || box.label === "Not Repairing") {
      notWorking++;
    }
  }

  const ratio = total > 0 ? Math.round((repairing / total) * 100) : 0;
  return { total, repairing, movingTire, sweeping, notWorking, ratio };
}

export function getLabelTextColor(
  label: string,
  tone: "dark" | "light" = "dark"
): string {
  if (tone === "light") {
    switch (label) {
      case "Repairing":
        return "text-sky-700";
      case "Moving Tire":
        return "text-violet-700";
      case "Sweeping":
        return "text-amber-700";
      default:
        return "text-rose-700";
    }
  }
  switch (label) {
    case "Repairing":
      return "text-[#38bdf8]";
    case "Moving Tire":
      return "text-violet-400";
    case "Sweeping":
      return "text-amber-400";
    default:
      return "text-[#f87171]";
  }
}

export function insertPolygonPoint(
  points: Point2D[],
  afterIndex: number
): Point2D[] {
  if (points.length === 0) return points;
  const idx = ((afterIndex % points.length) + points.length) % points.length;
  const p1 = points[idx];
  const p2 = points[(idx + 1) % points.length];
  const midpoint: Point2D = {
    x: Number(((p1.x + p2.x) / 2).toFixed(1)),
    y: Number(((p1.y + p2.y) / 2).toFixed(1)),
  };
  const next = [...points];
  next.splice(idx + 1, 0, midpoint);
  return next;
}

export function insertLongestEdgePoint(points: Point2D[]): Point2D[] {
  if (points.length < 2) return points;
  let longestIdx = 0;
  let maxDist = -1;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (dist > maxDist) {
      maxDist = dist;
      longestIdx = i;
    }
  }
  return insertPolygonPoint(points, longestIdx);
}

export function removePolygonPoint(
  points: Point2D[],
  index: number
): Point2D[] {
  if (points.length <= 3) return points;
  if (index < 0 || index >= points.length) return points;
  return points.filter((_, idx) => idx !== index);
}

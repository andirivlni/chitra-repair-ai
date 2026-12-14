import type {
  AIModelConfig,
  CameraFeed,
  DetectionBox,
  DetectionEvent,
  WorkshopSettings,
  Zone,
} from "@/types/workshop";

export const DEFAULT_ZONES: Zone[] = [
  // CCTV 01 - Repair WS 1
  {
    id: "z1",
    code: "Z1",
    name: "Repair Bay A",
    color: "#eab308",
    cameraId: "cctv-01",
    points: [
      { x: 18, y: 84 },
      { x: 30, y: 50 },
      { x: 62, y: 52 },
      { x: 56, y: 88 },
    ],
  },
  {
    id: "z2",
    code: "Z2",
    name: "Repair Bay B",
    color: "#9333ea",
    cameraId: "cctv-01",
    points: [
      { x: 26, y: 36 },
      { x: 46, y: 32 },
      { x: 56, y: 44 },
      { x: 31, y: 48 },
    ],
  },
  {
    id: "z3",
    code: "Z3",
    name: "Support Area",
    color: "#06b6d4",
    cameraId: "cctv-01",
    points: [
      { x: 68, y: 34 },
      { x: 86, y: 36 },
      { x: 83, y: 80 },
      { x: 64, y: 76 },
    ],
  },
  // CCTV 02 - Repair WS 2
  {
    id: "z4",
    code: "Z1",
    name: "Repair Bay A",
    color: "#eab308",
    cameraId: "cctv-02",
    points: [
      { x: 18, y: 84 },
      { x: 30, y: 50 },
      { x: 62, y: 52 },
      { x: 56, y: 88 },
    ],
  },
  {
    id: "z5",
    code: "Z2",
    name: "Repair Bay B",
    color: "#9333ea",
    cameraId: "cctv-02",
    points: [
      { x: 26, y: 36 },
      { x: 46, y: 32 },
      { x: 56, y: 44 },
      { x: 31, y: 48 },
    ],
  },
  {
    id: "z6",
    code: "Z3",
    name: "Support Area",
    color: "#06b6d4",
    cameraId: "cctv-02",
    points: [
      { x: 68, y: 34 },
      { x: 86, y: 36 },
      { x: 83, y: 80 },
      { x: 64, y: 76 },
    ],
  },
];

export const DEFAULT_CAMERAS: CameraFeed[] = [
  {
    id: "cctv-01",
    name: "CCTV 01",
    location: "Repair WS 1",
    status: "online",
    streamType: "simulation",
    streamUrl: "/video/repair-ws-1.mp4",
  },
  {
    id: "cctv-02",
    name: "CCTV 02",
    location: "Repair WS 2",
    status: "online",
    streamType: "simulation",
    streamUrl: "/video/repair-ws-2.mp4",
  },
];

// Bounding box mengikuti deteksi exp-4.pt pada video REPAIR WS 1 & 2
export const DEFAULT_DETECTIONS_BY_CAMERA: Record<string, DetectionBox[]> = {
  "cctv-01": [
    {
      id: "det-1",
      trackId: "T-01",
      zoneId: "z1",
      label: "Repairing",
      confidence: 0.94,
      x: 57,
      y: 39,
      w: 4.8,
      h: 12.5,
    },
    {
      id: "det-2",
      trackId: "T-02",
      zoneId: "z2",
      label: "Moving Tire",
      confidence: 0.88,
      x: 66.5,
      y: 33,
      w: 3.8,
      h: 11.5,
    },
  ],
  "cctv-02": [
    {
      id: "det-21",
      trackId: "T-11",
      zoneId: "z4",
      label: "Repairing",
      confidence: 0.92,
      x: 57,
      y: 39,
      w: 4.8,
      h: 12.5,
    },
    {
      id: "det-22",
      trackId: "T-12",
      zoneId: "z5",
      label: "Moving Tire",
      confidence: 0.89,
      x: 66.5,
      y: 33,
      w: 3.8,
      h: 11.5,
    },
  ],
};

export const DEFAULT_EVENTS: DetectionEvent[] = [
  {
    id: "evt-1",
    timestamp: "10:10:42",
    zoneId: "z3",
    zoneLabel: "Z3 • Support Area",
    zoneColor: "#06b6d4",
    label: "Not Repairing",
    confidence: 0.82,
    trackId: "T-04",
  },
  {
    id: "evt-2",
    timestamp: "10:10:39",
    zoneId: "z1",
    zoneLabel: "Z1 • Repair Bay A",
    zoneColor: "#eab308",
    label: "Repairing",
    confidence: 0.94,
    trackId: "T-01",
  },
  {
    id: "evt-3",
    timestamp: "10:10:14",
    zoneId: "z2",
    zoneLabel: "Z2 • Repair Bay B",
    zoneColor: "#9333ea",
    label: "Repairing",
    confidence: 0.88,
    trackId: "T-03",
  },
];

export const DEFAULT_MODELS: AIModelConfig[] = [
  {
    id: "model-exp5",
    name: "YOLO Workshop Activity (exp-5.pt)",
    version: "5.0.0",
    source: "Afi Vision",
    classes: ["Repairing", "Not Working", "Sweeping", "Moving Tire"],
    confidenceThreshold: 0.35,
    active: true,
    uploadedAt: "2026-12-14 14:30",
    workflowName: "Workshop Activity 4-Class YOLO26s (exp-5)",
    endpointUrl: "/api/events",
    fileName: "exp-5.pt",
  },
  {
    id: "model-exp4",
    name: "YOLO Workshop Activity (exp-4.pt)",
    version: "4.0.0",
    source: "Afi Vision",
    classes: ["Repairing", "Not Working", "Sweeping", "Moving Tire"],
    confidenceThreshold: 0.35,
    active: false,
    uploadedAt: "2026-12-14 08:50",
    workflowName: "Workshop Activity 4-Class YOLO (exp-4)",
    endpointUrl: "/api/events",
    fileName: "exp-4.pt",
  },
  {
    id: "model-v1",
    name: "Repair Activity v1.0",
    version: "1.0.0",
    source: "Afi Vision",
    classes: ["Repairing", "Not Repairing"],
    confidenceThreshold: 0.7,
    active: false,
    uploadedAt: "2026-11-10 09:15",
    workflowName: "Workshop Repair Multi-Zone + Timer",
    endpointUrl: "/api/events",
  },
  {
    id: "model-v0",
    name: "RF-DETR Baseline",
    version: "0.9.2",
    source: "Afi Vision",
    classes: ["Repairing", "Not Repairing"],
    confidenceThreshold: 0.65,
    active: false,
    uploadedAt: "2026-11-02 14:30",
    workflowName: "Baseline Detection",
    endpointUrl: "/api/events",
  },
];

export const DEFAULT_SETTINGS: WorkshopSettings = {
  companyName: "Operational AI",
  workshopName: "Workshop Repair",
  dataMode: "simulation",
  afiVisionWebhookSecret: "rayip-afi-vision-dev",
};

export function formatDurationID(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}j ${mins}m`;
}

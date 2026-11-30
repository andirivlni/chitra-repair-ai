import {
  AIModelConfig,
  CameraFeed,
  DetectionBox,
  DetectionEvent,
  ShiftOption,
  WorkshopSettings,
  Zone,
  ZoneDurationSummary,
} from "@/types/workshop";

export const DEFAULT_ZONES: Zone[] = [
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
];

export const DEFAULT_CAMERAS: CameraFeed[] = [
  {
    id: "cctv-01",
    name: "CCTV 01",
    location: "Repair Workshop",
    status: "online",
    streamType: "simulation",
    streamUrl: "/video/cctv-workshop-2.mp4",
  },
  {
    id: "cctv-02",
    name: "CCTV 02",
    location: "Bay C & Wash Area",
    status: "online",
    streamType: "simulation",
  },
  {
    id: "cctv-03",
    name: "CCTV 03",
    location: "Tire Storage & Staging",
    status: "offline",
    streamType: "simulation",
  },
];

// Clean, realistic detection positions (no overlapping boxes)
export const DEFAULT_DETECTIONS_BY_CAMERA: Record<string, DetectionBox[]> = {
  "cctv-01": [
    // Bay A - 2 Technicians working on giant tire
    {
      id: "det-1",
      trackId: "T-01",
      zoneId: "z1",
      label: "Repairing",
      confidence: 0.94,
      x: 34,
      y: 56,
      w: 6,
      h: 15,
    },
    {
      id: "det-2",
      trackId: "T-02",
      zoneId: "z1",
      label: "Repairing",
      confidence: 0.91,
      x: 48,
      y: 58,
      w: 6,
      h: 15,
    },
    // Bay B - 1 Technician inspecting tire
    {
      id: "det-3",
      trackId: "T-03",
      zoneId: "z2",
      label: "Repairing",
      confidence: 0.88,
      x: 38,
      y: 33,
      w: 5,
      h: 12,
    },
    // Support Area - 1 Technician standing by tools
    {
      id: "det-4",
      trackId: "T-04",
      zoneId: "z3",
      label: "Not Repairing",
      confidence: 0.82,
      x: 74,
      y: 44,
      w: 5,
      h: 13,
    },
  ],
  "cctv-02": [
    {
      id: "det-21",
      trackId: "T-11",
      zoneId: "z1",
      label: "Repairing",
      confidence: 0.87,
      x: 35,
      y: 52,
      w: 6,
      h: 14,
    },
  ],
  "cctv-03": [],
};

export const DEFAULT_DURATION_BY_SHIFT: Record<ShiftOption, ZoneDurationSummary[]> = {
  "Shift 1": [
    {
      zoneId: "z1",
      zoneLabel: "Z1 • Repair Bay A",
      zoneColor: "#eab308",
      repairingMinutes: 320, // 5j 20m
      notRepairingMinutes: 80, // 1j 20m
    },
    {
      zoneId: "z2",
      zoneLabel: "Z2 • Repair Bay B",
      zoneColor: "#9333ea",
      repairingMinutes: 280, // 4j 40m
      notRepairingMinutes: 140, // 2j 20m
    },
    {
      zoneId: "z3",
      zoneLabel: "Z3 • Support Area",
      zoneColor: "#06b6d4",
      repairingMinutes: 30, // 0j 30m
      notRepairingMinutes: 390, // 6j 30m
    },
  ],
  "Shift 2": [
    {
      zoneId: "z1",
      zoneLabel: "Z1 • Repair Bay A",
      zoneColor: "#eab308",
      repairingMinutes: 295,
      notRepairingMinutes: 105,
    },
    {
      zoneId: "z2",
      zoneLabel: "Z2 • Repair Bay B",
      zoneColor: "#9333ea",
      repairingMinutes: 250,
      notRepairingMinutes: 150,
    },
    {
      zoneId: "z3",
      zoneLabel: "Z3 • Support Area",
      zoneColor: "#06b6d4",
      repairingMinutes: 45,
      notRepairingMinutes: 345,
    },
  ],
  "Shift 3": [
    {
      zoneId: "z1",
      zoneLabel: "Z1 • Repair Bay A",
      zoneColor: "#eab308",
      repairingMinutes: 210,
      notRepairingMinutes: 120,
    },
    {
      zoneId: "z2",
      zoneLabel: "Z2 • Repair Bay B",
      zoneColor: "#9333ea",
      repairingMinutes: 185,
      notRepairingMinutes: 135,
    },
    {
      zoneId: "z3",
      zoneLabel: "Z3 • Support Area",
      zoneColor: "#06b6d4",
      repairingMinutes: 20,
      notRepairingMinutes: 280,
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
    id: "model-mod2",
    name: "YOLO Workshop Activity (mod2.pt)",
    version: "2.0.0",
    source: "Afi Vision",
    classes: ["Repairing", "Not Working", "Sweeping", "Moving Tire"],
    confidenceThreshold: 0.7,
    active: true,
    uploadedAt: "2026-11-30 08:35",
    workflowName: "Workshop Activity 4-Class YOLO",
    endpointUrl: "/api/events",
    fileName: "mod2.pt",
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
  companyName: "PT Chitra Paratama",
  workshopName: "Workshop Repair",
  dataMode: "simulation",
  afiVisionWebhookSecret: "chitra-afi-vision-dev",
  shiftSchedules: {
    "Shift 1": "07:00 - 15:00",
    "Shift 2": "15:00 - 23:00",
    "Shift 3": "23:00 - 07:00",
  },
};

export function formatDurationID(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}j ${mins}m`;
}

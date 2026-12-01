import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

interface IncomingBox {
  id?: string;
  trackId?: string;
  label: string;
  confidence: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const cameraId = searchParams.get("cameraId") ?? "cctv-01";

    const row = await prisma.mobileTelemetry.findUnique({
      where: { cameraCode: cameraId },
    });

    if (!row) {
      return NextResponse.json(
        {
          ok: true,
          active: false,
          cameraId,
          deviceName: null,
          boxes: [],
          summary: {
            total: 0,
            repairing: 0,
            movingTire: 0,
            sweeping: 0,
            notWorking: 0,
            ratio: 0,
          },
          updatedAt: null,
        },
        { headers: CORS_HEADERS }
      );
    }

    let boxes: IncomingBox[] = [];
    try {
      const parsed = JSON.parse(row.boxesJson);
      if (Array.isArray(parsed)) boxes = parsed;
    } catch {
      boxes = [];
    }

    const ageMs = Date.now() - row.updatedAt.getTime();
    const active = ageMs <= 15_000;

    return NextResponse.json(
      {
        ok: true,
        active,
        ageMs,
        cameraId: row.cameraCode,
        deviceName: row.deviceName,
        boxes,
        summary: {
          total: row.total,
          repairing: row.repairing,
          movingTire: row.movingTire,
          sweeping: row.sweeping,
          notWorking: row.notWorking,
          ratio: row.ratio,
        },
        updatedAt: row.updatedAt.toISOString(),
      },
      { headers: CORS_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil telemetri mobile." },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const cameraId =
      typeof body.cameraId === "string" && body.cameraId.trim()
        ? body.cameraId.trim()
        : "cctv-01";
    const deviceName =
      typeof body.deviceName === "string" && body.deviceName.trim()
        ? body.deviceName.trim().slice(0, 80)
        : "Android YOLO (mod2.tflite)";

    const rawBoxes: unknown[] = Array.isArray(body.boxes) ? body.boxes : [];
    const boxes: IncomingBox[] = rawBoxes
      .filter(
        (item): item is Record<string, unknown> =>
          typeof item === "object" && item !== null
      )
      .slice(0, 30)
      .map((item, idx) => ({
        id:
          typeof item.id === "string"
            ? item.id
            : `mob-${Date.now()}-${idx}`,
        trackId:
          typeof item.trackId === "string" ? item.trackId : `M-0${idx + 1}`,
        label: typeof item.label === "string" ? item.label : "Not Working",
        confidence:
          typeof item.confidence === "number"
            ? Math.max(0, Math.min(1, Number(item.confidence.toFixed(2))))
            : 0.5,
        x:
          typeof item.x === "number"
            ? Math.max(0, Math.min(100, Number(item.x.toFixed(1))))
            : 0,
        y:
          typeof item.y === "number"
            ? Math.max(0, Math.min(100, Number(item.y.toFixed(1))))
            : 0,
        w:
          typeof item.w === "number"
            ? Math.max(0.5, Math.min(100, Number(item.w.toFixed(1))))
            : 5,
        h:
          typeof item.h === "number"
            ? Math.max(0.5, Math.min(100, Number(item.h.toFixed(1))))
            : 5,
      }));

    const total = boxes.length;
    const repairing = boxes.filter((b) => b.label === "Repairing").length;
    const movingTire = boxes.filter((b) => b.label === "Moving Tire").length;
    const sweeping = boxes.filter((b) => b.label === "Sweeping").length;
    const notWorking = boxes.filter(
      (b) => b.label === "Not Working" || b.label === "Not Repairing"
    ).length;
    const ratio = total > 0 ? Math.round((repairing / total) * 100) : 0;

    const saved = await prisma.mobileTelemetry.upsert({
      where: { cameraCode: cameraId },
      update: {
        deviceName,
        boxesJson: JSON.stringify(boxes),
        total,
        repairing,
        movingTire,
        sweeping,
        notWorking,
        ratio,
      },
      create: {
        cameraCode: cameraId,
        deviceName,
        boxesJson: JSON.stringify(boxes),
        total,
        repairing,
        movingTire,
        sweeping,
        notWorking,
        ratio,
      },
    });

    // Optionally persist a historical DetectionEvent row for Laporan Aktivitas
    if (body.logEvent === true && boxes.length > 0) {
      const top = [...boxes].sort((a, b) => {
        if (a.label === "Repairing" && b.label !== "Repairing") return -1;
        if (b.label === "Repairing" && a.label !== "Repairing") return 1;
        return b.confidence - a.confidence;
      })[0];

      const camera = await prisma.camera.findUnique({
        where: { code: cameraId },
      });
      if (camera) {
        const zone = await prisma.zone.findFirst({
          where: { cameraId: camera.id },
        });
        if (zone) {
          await prisma.detectionEvent.create({
            data: {
              cameraId: camera.id,
              zoneId: zone.id,
              label: top.label,
              confidence: top.confidence,
              trackId: top.trackId ?? "MOB-01",
            },
          });
        }
      }
    }

    return NextResponse.json(
      {
        ok: true,
        cameraId: saved.cameraCode,
        total: saved.total,
        ratio: saved.ratio,
        updatedAt: saved.updatedAt.toISOString(),
      },
      { headers: CORS_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan telemetri mobile." },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

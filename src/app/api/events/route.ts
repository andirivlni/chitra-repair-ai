import { NextRequest, NextResponse } from "next/server";
import { authorizeIngestOrSession } from "@/lib/api-ingest-auth";
import {
  resolveTzOffset,
  toLocalDateKeyFromUtc,
  toLocalTimeStringFromUtc,
} from "@/lib/date-utils";
import { prisma } from "@/lib/prisma";

const EVENTS_SECRET_ENVS = [
  "AFI_VISION_WEBHOOK_SECRET",
  "WEBHOOK_SECRET",
] as const;

const EVENTS_SECRET_HEADERS = ["x-webhook-secret", "x-api-key"] as const;

export async function GET(request: NextRequest) {
  const guard = await authorizeIngestOrSession(request, {
    secretEnvVars: EVENTS_SECRET_ENVS,
    headerNames: EVENTS_SECRET_HEADERS,
    sessionPermissions: [
      { menu: "overview", action: "view" },
      { menu: "live_cctv", action: "view" },
      { menu: "laporan", action: "view" },
      { menu: "cv_config", action: "view" },
    ],
  });
  if (!guard.ok) return guard.response;

  try {
    const { searchParams } = new URL(request.url);
    const parsedLimit = Number.parseInt(searchParams.get("limit") ?? "30", 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(200, Math.max(1, parsedLimit))
      : 30;
    const cameraId = searchParams.get("cameraId")?.trim() || null;
    const tzOffset = resolveTzOffset(searchParams.get("tzOffset"));

    const events = await prisma.detectionEvent.findMany({
      where: cameraId ? { camera: { code: cameraId } } : undefined,
      include: {
        zone: true,
        camera: true,
      },
      orderBy: { timestamp: "desc" },
      take: limit,
    });

    return NextResponse.json({
      ok: true,
      source: "neon-postgresql",
      events: events.map((e) => ({
        id: e.id,
        timestamp: toLocalTimeStringFromUtc(e.timestamp, tzOffset),
        timestampIso: e.timestamp.toISOString(),
        date: toLocalDateKeyFromUtc(e.timestamp, tzOffset),
        cameraId: e.camera.code,
        cameraName: e.camera.name,
        zoneId: e.zone.id,
        zoneLabel: `${e.zone.code} • ${e.zone.name}`,
        zoneColor: e.zone.color,
        label: e.label,
        confidence: e.confidence,
        trackId: e.trackId,
        durationSec: e.durationSec,
      })),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil data event dari database." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const guard = await authorizeIngestOrSession(request, {
    secretEnvVars: EVENTS_SECRET_ENVS,
    headerNames: EVENTS_SECRET_HEADERS,
    sessionPermissions: [
      { menu: "overview", action: "edit" },
      { menu: "cv_config", action: "edit" },
    ],
  });
  if (!guard.ok) return guard.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Payload JSON tidak valid." },
      { status: 400 }
    );
  }

  if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
    return NextResponse.json(
      { ok: false, error: "Payload harus berupa objek JSON." },
      { status: 400 }
    );
  }

  const body = rawBody as Record<string, unknown>;
  const label = typeof body.label === "string" ? body.label.trim() : "";
  const confidence = body.confidence;

  if (
    !label ||
    label.length > 64 ||
    typeof confidence !== "number" ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Payload tidak valid. Wajib menyertakan label (string, maks 64 karakter) dan confidence (0..1).",
      },
      { status: 400 }
    );
  }

  try {
    const cameraCode =
      typeof body.cameraId === "string" && body.cameraId.trim()
        ? body.cameraId.trim().slice(0, 64)
        : "cctv-01";

    let camera = await prisma.camera.findUnique({
      where: { code: cameraCode },
    });
    if (!camera) {
      camera = await prisma.camera.create({
        data: {
          code: cameraCode,
          name: cameraCode.toUpperCase(),
          location: "Workshop Area",
        },
      });
    }

    const zoneId =
      typeof body.zoneId === "string" && body.zoneId.trim()
        ? body.zoneId.trim()
        : null;
    let zone = zoneId
      ? await prisma.zone.findFirst({
          where: {
            OR: [{ id: zoneId }, { code: zoneId }],
          },
        })
      : null;

    if (!zone) {
      zone = await prisma.zone.findFirst({
        where: { cameraId: camera.id },
      });
    }

    if (!zone) {
      zone = await prisma.zone.create({
        data: {
          code: "Z1",
          name: "Default Bay",
          color: "#eab308",
          cameraId: camera.id,
          pointsJson: "[]",
        },
      });
    }

    const trackId =
      typeof body.trackId === "string" && body.trackId.trim()
        ? body.trackId.trim().slice(0, 64)
        : `T-${Math.floor(Math.random() * 100)}`;

    const durationSec =
      typeof body.durationSec === "number" &&
      Number.isFinite(body.durationSec) &&
      body.durationSec >= 0
        ? Math.round(body.durationSec)
        : undefined;

    const createdEvent = await prisma.detectionEvent.create({
      data: {
        cameraId: camera.id,
        zoneId: zone.id,
        label,
        confidence: Number(confidence.toFixed(4)),
        trackId,
        durationSec,
      },
      include: {
        zone: true,
        camera: true,
      },
    });

    const tzOffset = resolveTzOffset(
      new URL(request.url).searchParams.get("tzOffset") ??
        (typeof body.tzOffset === "number" ? body.tzOffset : null)
    );

    return NextResponse.json({
      ok: true,
      message: "Event deteksi dari Afi Vision tersimpan di Neon PostgreSQL.",
      event: {
        id: createdEvent.id,
        timestamp: toLocalTimeStringFromUtc(createdEvent.timestamp, tzOffset),
        timestampIso: createdEvent.timestamp.toISOString(),
        date: toLocalDateKeyFromUtc(createdEvent.timestamp, tzOffset),
        cameraId: createdEvent.camera.code,
        cameraName: createdEvent.camera.name,
        zoneId: createdEvent.zone.id,
        zoneLabel: `${createdEvent.zone.code} • ${createdEvent.zone.name}`,
        zoneColor: createdEvent.zone.color,
        label: createdEvent.label,
        confidence: createdEvent.confidence,
        trackId: createdEvent.trackId,
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan event ke database." },
      { status: 500 }
    );
  }
}

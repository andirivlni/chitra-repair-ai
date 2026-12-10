import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/rbac";
import { hasMenuPermission } from "@/lib/rbac-shared";

const VALID_SHIFTS = ["Shift 1", "Shift 2", "Shift 3"] as const;

function isValidDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export async function GET(request: NextRequest) {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const canView =
    hasMenuPermission(guard.permissions, "laporan", "view") ||
    hasMenuPermission(guard.permissions, "overview", "view");
  if (!canView) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date")?.trim() || "latest";
    const shiftParam = searchParams.get("shift")?.trim() || "Shift 1";
    const cameraIdParam = searchParams.get("cameraId")?.trim() || "all";
    const parsedLimit = Number.parseInt(searchParams.get("limit") ?? "100", 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(500, Math.max(1, parsedLimit))
      : 100;

    const shift = VALID_SHIFTS.includes(
      shiftParam as (typeof VALID_SHIFTS)[number]
    )
      ? shiftParam
      : "Shift 1";

    const [durationDates, latestEvents] = await Promise.all([
      prisma.shiftDuration.findMany({
        select: { date: true },
        distinct: ["date"],
        orderBy: { date: "desc" },
      }),
      prisma.detectionEvent.findMany({
        select: { timestamp: true },
        orderBy: { timestamp: "desc" },
        take: 250,
      }),
    ]);

    const dateSet = new Set<string>();
    const todayKey = new Date().toISOString().slice(0, 10);
    dateSet.add(todayKey);
    for (const d of durationDates) {
      if (isValidDateKey(d.date)) dateSet.add(d.date);
    }
    for (const e of latestEvents) {
      dateSet.add(e.timestamp.toISOString().slice(0, 10));
    }
    const availableDates = Array.from(dateSet).sort((a, b) =>
      b.localeCompare(a)
    );

    const resolvedDate =
      dateParam === "all"
        ? "all"
        : dateParam === "latest"
        ? durationDates[0]?.date ??
          latestEvents[0]?.timestamp.toISOString().slice(0, 10) ??
          todayKey
        : isValidDateKey(dateParam)
        ? dateParam
        : todayKey;

    const cameraFilter =
      cameraIdParam && cameraIdParam !== "all" ? cameraIdParam : null;

    // 1. Shift durations from ShiftDuration table
    const durationWhere = {
      shiftName: shift,
      ...(resolvedDate !== "all" ? { date: resolvedDate } : {}),
      ...(cameraFilter ? { zone: { camera: { code: cameraFilter } } } : {}),
    };

    const durationRows = await prisma.shiftDuration.findMany({
      where: durationWhere,
      include: {
        zone: {
          include: { camera: true },
        },
      },
      orderBy: [{ date: "desc" }, { zone: { code: "asc" } }],
    });

    // Aggregate per zone in case date="all"
    const durationMap = new Map<
      string,
      {
        zoneId: string;
        zoneLabel: string;
        zoneColor: string;
        cameraId: string;
        cameraName: string;
        repairingMinutes: number;
        notRepairingMinutes: number;
      }
    >();

    for (const row of durationRows) {
      const existing = durationMap.get(row.zoneId);
      if (existing) {
        existing.repairingMinutes += row.repairingMinutes;
        existing.notRepairingMinutes += row.notRepairingMinutes;
      } else {
        durationMap.set(row.zoneId, {
          zoneId: row.zoneId,
          zoneLabel: `${row.zone.code} • ${row.zone.name}`,
          zoneColor: row.zone.color,
          cameraId: row.zone.camera.code,
          cameraName: row.zone.camera.name,
          repairingMinutes: row.repairingMinutes,
          notRepairingMinutes: row.notRepairingMinutes,
        });
      }
    }

    // 2. Historical DetectionEvent rows from DB
    const eventWhere: {
      camera?: { code: string };
      timestamp?: { gte: Date; lte: Date };
    } = {};

    if (cameraFilter) {
      eventWhere.camera = { code: cameraFilter };
    }
    if (resolvedDate !== "all") {
      eventWhere.timestamp = {
        gte: new Date(`${resolvedDate}T00:00:00.000Z`),
        lte: new Date(`${resolvedDate}T23:59:59.999Z`),
      };
    }

    const dbEvents = await prisma.detectionEvent.findMany({
      where: eventWhere,
      include: {
        zone: true,
        camera: true,
      },
      orderBy: { timestamp: "desc" },
      take: limit,
    });

    const classBreakdown: Record<string, number> = {
      Repairing: 0,
      "Moving Tire": 0,
      Sweeping: 0,
      "Not Working": 0,
      "Not Repairing": 0,
    };

    for (const evt of dbEvents) {
      classBreakdown[evt.label] = (classBreakdown[evt.label] ?? 0) + 1;
    }

    return NextResponse.json({
      ok: true,
      source: "neon-postgresql",
      date: resolvedDate,
      shift,
      cameraId: cameraFilter ?? "all",
      availableDates,
      shiftDurations: Array.from(durationMap.values()),
      classBreakdown,
      events: dbEvents.map((e) => ({
        id: e.id,
        timestamp: e.timestamp.toTimeString().slice(0, 8),
        date: e.timestamp.toISOString().slice(0, 10),
        cameraId: e.camera.code,
        cameraName: e.camera.name,
        zoneId: e.zone.id,
        zoneLabel: `${e.zone.code} • ${e.zone.name}`,
        zoneColor: e.zone.color,
        label: e.label,
        confidence: e.confidence,
        trackId: e.trackId ?? undefined,
        durationSec: e.durationSec ?? undefined,
      })),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil data laporan dari database." },
      { status: 500 }
    );
  }
}

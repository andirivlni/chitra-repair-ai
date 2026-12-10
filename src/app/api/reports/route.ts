import { NextRequest, NextResponse } from "next/server";
import {
  formatLocalDateKey,
  getLocalDayBoundsUtc,
  toLocalDateKeyFromUtc,
  toLocalTimeStringFromUtc,
} from "@/lib/date-utils";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/rbac";
import { hasMenuPermission } from "@/lib/rbac-shared";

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
    const cameraIdParam = searchParams.get("cameraId")?.trim() || "all";
    const parsedTz = Number.parseInt(searchParams.get("tzOffset") ?? "0", 10);
    const tzOffset = Number.isFinite(parsedTz) ? parsedTz : 0;

    const parsedLimit = Number.parseInt(searchParams.get("limit") ?? "100", 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(500, Math.max(1, parsedLimit))
      : 100;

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
    const todayKey = toLocalDateKeyFromUtc(new Date(), tzOffset);
    dateSet.add(todayKey);
    for (const d of durationDates) {
      if (isValidDateKey(d.date)) dateSet.add(d.date);
    }
    for (const e of latestEvents) {
      dateSet.add(toLocalDateKeyFromUtc(e.timestamp, tzOffset));
    }
    const availableDates = Array.from(dateSet).sort((a, b) =>
      b.localeCompare(a)
    );

    const resolvedDate =
      dateParam === "all"
        ? "all"
        : dateParam === "latest"
        ? durationDates[0]?.date ??
          (latestEvents[0]
            ? toLocalDateKeyFromUtc(latestEvents[0].timestamp, tzOffset)
            : todayKey)
        : isValidDateKey(dateParam)
        ? dateParam
        : todayKey;

    const cameraFilter =
      cameraIdParam && cameraIdParam !== "all" ? cameraIdParam : null;

    // 1. Daily zone durations from DB
    const durationWhere = {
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
      const { start, end } = getLocalDayBoundsUtc(resolvedDate, tzOffset);
      eventWhere.timestamp = { gte: start, lte: end };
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

    // If no duration summary rows exist yet, derive zone breakdown from DetectionEvent
    let durationSource: "daily_summary" | "events_derived" | "empty" =
      durationMap.size > 0 ? "daily_summary" : "empty";

    if (durationMap.size === 0 && dbEvents.length > 0) {
      const derivedSeconds = new Map<
        string,
        {
          zoneId: string;
          zoneLabel: string;
          zoneColor: string;
          cameraId: string;
          cameraName: string;
          repairingSec: number;
          notRepairingSec: number;
        }
      >();

      for (const evt of dbEvents) {
        const entry = derivedSeconds.get(evt.zoneId) ?? {
          zoneId: evt.zoneId,
          zoneLabel: `${evt.zone.code} • ${evt.zone.name}`,
          zoneColor: evt.zone.color,
          cameraId: evt.camera.code,
          cameraName: evt.camera.name,
          repairingSec: 0,
          notRepairingSec: 0,
        };
        const weightSec =
          typeof evt.durationSec === "number" && evt.durationSec > 0
            ? evt.durationSec
            : 10;
        if (evt.label === "Repairing") {
          entry.repairingSec += weightSec;
        } else {
          entry.notRepairingSec += weightSec;
        }
        derivedSeconds.set(evt.zoneId, entry);
      }

      for (const [zId, item] of derivedSeconds.entries()) {
        durationMap.set(zId, {
          zoneId: item.zoneId,
          zoneLabel: item.zoneLabel,
          zoneColor: item.zoneColor,
          cameraId: item.cameraId,
          cameraName: item.cameraName,
          repairingMinutes:
            item.repairingSec > 0
              ? Math.max(1, Math.round(item.repairingSec / 60))
              : 0,
          notRepairingMinutes:
            item.notRepairingSec > 0
              ? Math.max(1, Math.round(item.notRepairingSec / 60))
              : 0,
        });
      }
      durationSource = "events_derived";
    }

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
      durationSource,
      date: resolvedDate,
      cameraId: cameraFilter ?? "all",
      availableDates,
      durations: Array.from(durationMap.values()),
      classBreakdown,
      events: dbEvents.map((e) => ({
        id: e.id,
        timestamp: toLocalTimeStringFromUtc(e.timestamp, tzOffset),
        date: toLocalDateKeyFromUtc(e.timestamp, tzOffset),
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

export async function POST(request: NextRequest) {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const canWrite =
    hasMenuPermission(guard.permissions, "overview", "edit") ||
    hasMenuPermission(guard.permissions, "laporan", "edit") ||
    hasMenuPermission(guard.permissions, "cv_config", "edit");

  if (!canWrite) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  let body: {
    zoneId?: string;
    cameraId?: string;
    date?: string;
    repairingMinutes?: number;
    notRepairingMinutes?: number;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Payload JSON tidak valid." },
      { status: 400 }
    );
  }

  const repairingDelta =
    typeof body.repairingMinutes === "number" &&
    Number.isFinite(body.repairingMinutes)
      ? Math.max(0, Math.min(60, Math.round(body.repairingMinutes)))
      : 0;
  const notRepairingDelta =
    typeof body.notRepairingMinutes === "number" &&
    Number.isFinite(body.notRepairingMinutes)
      ? Math.max(0, Math.min(60, Math.round(body.notRepairingMinutes)))
      : 0;

  if (repairingDelta === 0 && notRepairingDelta === 0) {
    return NextResponse.json(
      { ok: false, error: "Minimal satu nilai menit harus lebih dari 0." },
      { status: 400 }
    );
  }

  const date =
    body.date && isValidDateKey(body.date) ? body.date : formatLocalDateKey();

  try {
    let zone = body.zoneId
      ? await prisma.zone.findFirst({
          where: { OR: [{ id: body.zoneId }, { code: body.zoneId }] },
        })
      : null;

    if (!zone && body.cameraId) {
      zone = await prisma.zone.findFirst({
        where: { camera: { code: body.cameraId } },
      });
    }

    if (!zone) {
      return NextResponse.json(
        { ok: false, error: "Zona tidak ditemukan untuk pencatatan durasi." },
        { status: 404 }
      );
    }

    const saved = await prisma.shiftDuration.upsert({
      where: {
        zoneId_shiftName_date: {
          zoneId: zone.id,
          shiftName: "Harian",
          date,
        },
      },
      update: {
        repairingMinutes: { increment: repairingDelta },
        notRepairingMinutes: { increment: notRepairingDelta },
      },
      create: {
        zoneId: zone.id,
        shiftName: "Harian",
        date,
        repairingMinutes: repairingDelta,
        notRepairingMinutes: notRepairingDelta,
      },
    });

    return NextResponse.json({
      ok: true,
      duration: saved,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan durasi ke database." },
      { status: 500 }
    );
  }
}

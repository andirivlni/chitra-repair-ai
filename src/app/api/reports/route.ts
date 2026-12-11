import { NextRequest, NextResponse } from "next/server";
import {
  formatLocalDateKey,
  getLocalDayBoundsUtc,
  resolveTzOffset,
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
    const tzOffset = resolveTzOffset(searchParams.get("tzOffset"));

    const parsedLimit = Number.parseInt(searchParams.get("limit") ?? "25", 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(500, Math.max(1, parsedLimit))
      : 25;

    const parsedPage = Number.parseInt(searchParams.get("page") ?? "1", 10);
    const page = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : 1;
    const skip = (page - 1) * limit;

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
        ? availableDates[0] ?? todayKey
        : isValidDateKey(dateParam)
        ? dateParam
        : todayKey;

    const cameraFilter =
      cameraIdParam && cameraIdParam !== "all" ? cameraIdParam : null;

    const durationWhere = {
      ...(resolvedDate !== "all" ? { date: resolvedDate } : {}),
      ...(cameraFilter ? { zone: { camera: { code: cameraFilter } } } : {}),
    };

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

    const [
      durationRows,
      eventZoneGroups,
      eventNullDurationGroups,
      totalEvents,
      dbEvents,
    ] = await Promise.all([
      prisma.shiftDuration.findMany({
        where: durationWhere,
        include: {
          zone: {
            include: { camera: true },
          },
        },
        orderBy: [{ date: "desc" }, { zone: { code: "asc" } }],
      }),
      prisma.detectionEvent.groupBy({
        by: ["zoneId", "label"],
        where: eventWhere,
        _count: { _all: true },
        _sum: { durationSec: true },
      }),
      prisma.detectionEvent.groupBy({
        by: ["zoneId", "label"],
        where: { ...eventWhere, durationSec: null },
        _count: { _all: true },
      }),
      prisma.detectionEvent.count({ where: eventWhere }),
      prisma.detectionEvent.findMany({
        where: eventWhere,
        include: {
          zone: true,
          camera: true,
        },
        orderBy: { timestamp: "desc" },
        skip,
        take: limit,
      }),
    ]);

    const shiftDurationByZone = new Map<
      string,
      {
        zoneId: string;
        zoneCode: string;
        zoneLabel: string;
        zoneColor: string;
        cameraId: string;
        cameraName: string;
        repairingMinutes: number;
        notRepairingMinutes: number;
      }
    >();

    for (const row of durationRows) {
      const existing = shiftDurationByZone.get(row.zoneId);
      if (existing) {
        existing.repairingMinutes += row.repairingMinutes;
        existing.notRepairingMinutes += row.notRepairingMinutes;
      } else {
        shiftDurationByZone.set(row.zoneId, {
          zoneId: row.zoneId,
          zoneCode: row.zone.code,
          zoneLabel: `${row.zone.code} • ${row.zone.name}`,
          zoneColor: row.zone.color,
          cameraId: row.zone.camera.code,
          cameraName: row.zone.camera.name,
          repairingMinutes: row.repairingMinutes,
          notRepairingMinutes: row.notRepairingMinutes,
        });
      }
    }

    const nullCountMap = new Map<string, number>();
    for (const grp of eventNullDurationGroups) {
      nullCountMap.set(`${grp.zoneId}::${grp.label}`, grp._count._all);
    }

    const classBreakdown: Record<string, number> = {
      Repairing: 0,
      "Moving Tire": 0,
      Sweeping: 0,
      "Not Working": 0,
      "Not Repairing": 0,
    };

    const eventSecByZone = new Map<
      string,
      { repairingSec: number; notRepairingSec: number }
    >();

    for (const grp of eventZoneGroups) {
      const count = grp._count._all;
      classBreakdown[grp.label] = (classBreakdown[grp.label] ?? 0) + count;

      const nullCount = nullCountMap.get(`${grp.zoneId}::${grp.label}`) ?? 0;
      const explicitSum = grp._sum.durationSec ?? 0;
      const totalSec = explicitSum + nullCount * 10;

      const entry = eventSecByZone.get(grp.zoneId) ?? {
        repairingSec: 0,
        notRepairingSec: 0,
      };
      if (grp.label === "Repairing") {
        entry.repairingSec += totalSec;
      } else {
        entry.notRepairingSec += totalSec;
      }
      eventSecByZone.set(grp.zoneId, entry);
    }

    // Fetch zone/camera metadata for any zone present in events but absent from ShiftDuration
    const missingZoneIds = Array.from(eventSecByZone.keys()).filter(
      (id) => !shiftDurationByZone.has(id)
    );
    const missingZones =
      missingZoneIds.length > 0
        ? await prisma.zone.findMany({
            where: { id: { in: missingZoneIds } },
            include: { camera: true },
          })
        : [];
    const missingZoneMeta = new Map(missingZones.map((z) => [z.id, z]));

    const allZoneIds = new Set<string>([
      ...shiftDurationByZone.keys(),
      ...eventSecByZone.keys(),
    ]);

    const durations: Array<{
      zoneId: string;
      zoneLabel: string;
      zoneColor: string;
      cameraId: string;
      cameraName: string;
      repairingMinutes: number;
      notRepairingMinutes: number;
    }> = [];

    let usedEventDerivation = false;

    for (const zId of allZoneIds) {
      const shiftEntry = shiftDurationByZone.get(zId);
      const evtEntry = eventSecByZone.get(zId);
      const evtRepairMin =
        evtEntry && evtEntry.repairingSec > 0
          ? Math.max(1, Math.round(evtEntry.repairingSec / 60))
          : 0;
      const evtIdleMin =
        evtEntry && evtEntry.notRepairingSec > 0
          ? Math.max(1, Math.round(evtEntry.notRepairingSec / 60))
          : 0;

      if (shiftEntry) {
        if (
          evtRepairMin > shiftEntry.repairingMinutes ||
          evtIdleMin > shiftEntry.notRepairingMinutes
        ) {
          usedEventDerivation = true;
        }
        durations.push({
          zoneId: shiftEntry.zoneId,
          zoneLabel: shiftEntry.zoneLabel,
          zoneColor: shiftEntry.zoneColor,
          cameraId: shiftEntry.cameraId,
          cameraName: shiftEntry.cameraName,
          repairingMinutes: Math.max(shiftEntry.repairingMinutes, evtRepairMin),
          notRepairingMinutes: Math.max(
            shiftEntry.notRepairingMinutes,
            evtIdleMin
          ),
        });
      } else {
        const meta = missingZoneMeta.get(zId);
        if (!meta) continue;
        usedEventDerivation = true;
        durations.push({
          zoneId: meta.id,
          zoneLabel: `${meta.code} • ${meta.name}`,
          zoneColor: meta.color,
          cameraId: meta.camera.code,
          cameraName: meta.camera.name,
          repairingMinutes: evtRepairMin,
          notRepairingMinutes: evtIdleMin,
        });
      }
    }

    durations.sort((a, b) => {
      const camCmp = a.cameraId.localeCompare(b.cameraId);
      if (camCmp !== 0) return camCmp;
      return a.zoneLabel.localeCompare(b.zoneLabel);
    });

    const durationSource: "daily_summary" | "events_derived" | "empty" =
      durations.length === 0
        ? "empty"
        : shiftDurationByZone.size === 0 || usedEventDerivation
        ? "events_derived"
        : "daily_summary";

    const totalPages = Math.max(1, Math.ceil(totalEvents / limit));

    return NextResponse.json({
      ok: true,
      source: "neon-postgresql",
      durationSource,
      date: resolvedDate,
      cameraId: cameraFilter ?? "all",
      availableDates,
      durations,
      classBreakdown,
      pagination: {
        page,
        limit,
        totalEvents,
        totalPages,
      },
      events: dbEvents.map((e) => ({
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

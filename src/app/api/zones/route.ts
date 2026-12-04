import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/rbac";
import { DEFAULT_CAMERAS, DEFAULT_ZONES } from "@/lib/mock-data";
import { hasMenuPermission } from "@/lib/rbac-shared";

async function ensureCamerasInDb() {
  const cams = await prisma.camera.findMany();
  const byCode = new Map(cams.map((c) => [c.code, c]));
  for (const def of DEFAULT_CAMERAS) {
    if (!byCode.has(def.id)) {
      const created = await prisma.camera.create({
        data: {
          code: def.id,
          name: def.name,
          location: def.location,
          status: def.status,
          streamType: def.streamType,
          streamUrl: def.streamUrl ?? null,
        },
      });
      byCode.set(created.code, created);
    }
  }
  return byCode;
}

async function formatDbZones() {
  const zonesFromDb = await prisma.zone.findMany({
    include: { camera: true },
    orderBy: [{ camera: { code: "asc" } }, { code: "asc" }],
  });
  return zonesFromDb.map((z) => ({
    id: z.id,
    code: z.code,
    name: z.name,
    color: z.color,
    cameraId: z.camera.code,
    points: JSON.parse(z.pointsJson || "[]"),
  }));
}

export async function GET() {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const canViewAny =
    hasMenuPermission(guard.permissions, "zona", "view") ||
    hasMenuPermission(guard.permissions, "overview", "view") ||
    hasMenuPermission(guard.permissions, "live_cctv", "view");
  if (!canViewAny) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  try {
    const camMap = await ensureCamerasInDb();
    const existingCount = await prisma.zone.count();
    if (existingCount === 0) {
      for (const z of DEFAULT_ZONES) {
        const cam = camMap.get(z.cameraId);
        if (!cam) continue;
        await prisma.zone.create({
          data: {
            code: z.code,
            name: z.name,
            color: z.color,
            cameraId: cam.id,
            pointsJson: JSON.stringify(z.points),
          },
        });
      }
    }

    const formatted = await formatDbZones();

    return NextResponse.json({
      ok: true,
      source: "neon-postgresql",
      zones: formatted,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil zona dari database." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireAuth(undefined, { menu: "zona", action: "edit" });
  if (!guard.ok) return guard.response;

  try {
    const body = (await request.json()) as {
      zones?: Array<{
        id?: string;
        code?: string;
        name?: string;
        color?: string;
        cameraId?: string;
        points?: Array<{ x: number; y: number }>;
      }>;
    };
    if (!Array.isArray(body.zones)) {
      return NextResponse.json(
        { ok: false, error: "Payload harus berupa { zones: Zone[] }." },
        { status: 400 }
      );
    }

    const camMap = await ensureCamerasInDb();
    const fallbackCam = camMap.get("cctv-01") ?? Array.from(camMap.values())[0];
    if (!fallbackCam) {
      return NextResponse.json(
        { ok: false, error: "Data kamera belum tersedia." },
        { status: 500 }
      );
    }

    const existingRows = await prisma.zone.findMany({ select: { id: true } });
    const existingIds = new Set(existingRows.map((r) => r.id));

    const keepIds = body.zones
      .map((z) => z.id)
      .filter((id): id is string => Boolean(id && existingIds.has(id)));

    if (keepIds.length === 0) {
      await prisma.zone.deleteMany({});
    } else {
      await prisma.zone.deleteMany({
        where: { id: { notIn: keepIds } },
      });
    }

    for (let i = 0; i < body.zones.length; i++) {
      const z = body.zones[i];
      const cam = (z.cameraId && camMap.get(z.cameraId)) || fallbackCam;
      const code = (z.code ?? `Z${i + 1}`).trim() || `Z${i + 1}`;
      const name = (z.name ?? `Area ${i + 1}`).trim() || `Area ${i + 1}`;
      const color = z.color || "#eab308";
      const pointsJson = JSON.stringify(Array.isArray(z.points) ? z.points : []);

      if (z.id && existingIds.has(z.id)) {
        await prisma.zone.update({
          where: { id: z.id },
          data: { code, name, color, cameraId: cam.id, pointsJson },
        });
      } else {
        await prisma.zone.create({
          data: { code, name, color, cameraId: cam.id, pointsJson },
        });
      }
    }

    const syncedZones = await formatDbZones();

    return NextResponse.json({
      ok: true,
      message: "Zona berhasil disimpan permanen ke Neon PostgreSQL.",
      count: syncedZones.length,
      zones: syncedZones,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan zona ke database." },
      { status: 500 }
    );
  }
}

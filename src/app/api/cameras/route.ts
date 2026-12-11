import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/rbac";
import { hasMenuPermission } from "@/lib/rbac-shared";
import { ensureCamerasInDb } from "@/lib/workshop-db";

function sanitizePublicStreamUrl(rawUrl: string | null): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return undefined;
    }
    parsed.username = "";
    parsed.password = "";
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function formatCamera(
  c: {
    id: string;
    code: string;
    name: string;
    location: string;
    status: string;
    streamType: string;
    streamUrl: string | null;
  },
  includeInternal: boolean
) {
  const base = {
    id: c.code,
    name: c.name,
    location: c.location,
    status: c.status === "offline" ? ("offline" as const) : ("online" as const),
    streamType:
      c.streamType === "rtsp_webrtc" || c.streamType === "hls"
        ? (c.streamType as "rtsp_webrtc" | "hls")
        : ("simulation" as const),
    streamUrl: includeInternal
      ? c.streamUrl ?? undefined
      : sanitizePublicStreamUrl(c.streamUrl),
  };

  if (!includeInternal) {
    return base;
  }

  return {
    ...base,
    dbId: c.id,
  };
}

export async function GET() {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const canView =
    hasMenuPermission(guard.permissions, "overview", "view") ||
    hasMenuPermission(guard.permissions, "live_cctv", "view") ||
    hasMenuPermission(guard.permissions, "zona", "view") ||
    hasMenuPermission(guard.permissions, "cv_config", "view") ||
    hasMenuPermission(guard.permissions, "pengaturan", "view");

  if (!canView) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  const canManageCameras =
    hasMenuPermission(guard.permissions, "pengaturan", "edit") ||
    hasMenuPermission(guard.permissions, "cv_config", "edit");

  try {
    await ensureCamerasInDb();
    const cams = await prisma.camera.findMany({
      where: { code: { not: "cctv-03" } },
      orderBy: { code: "asc" },
    });
    return NextResponse.json({
      ok: true,
      cameras: cams.map((cam) => formatCamera(cam, canManageCameras)),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil daftar kamera dari database." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const canEdit =
    hasMenuPermission(guard.permissions, "pengaturan", "edit") ||
    hasMenuPermission(guard.permissions, "cv_config", "edit") ||
    hasMenuPermission(guard.permissions, "zona", "edit");
  if (!canEdit) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as {
      id?: string;
      name?: string;
      location?: string;
      status?: string;
      streamType?: string;
      streamUrl?: string | null;
    };

    const code = body.id?.trim();
    if (!code) {
      return NextResponse.json(
        { ok: false, error: "Field 'id' (kode kamera) wajib diisi." },
        { status: 400 }
      );
    }

    const existing = await prisma.camera.findUnique({ where: { code } });
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Kamera tidak ditemukan." },
        { status: 404 }
      );
    }

    const nextStatus =
      body.status === "online" || body.status === "offline"
        ? body.status
        : existing.status;
    const nextStreamType =
      body.streamType === "simulation" ||
      body.streamType === "rtsp_webrtc" ||
      body.streamType === "hls"
        ? body.streamType
        : existing.streamType;

    const updated = await prisma.camera.update({
      where: { id: existing.id },
      data: {
        name: body.name?.trim() || existing.name,
        location: body.location?.trim() || existing.location,
        status: nextStatus,
        streamType: nextStreamType,
        streamUrl:
          body.streamUrl === null
            ? null
            : typeof body.streamUrl === "string"
            ? body.streamUrl.trim() || null
            : existing.streamUrl,
      },
    });

    const cams = await prisma.camera.findMany({
      where: { code: { not: "cctv-03" } },
      orderBy: { code: "asc" },
    });

    return NextResponse.json({
      ok: true,
      camera: formatCamera(updated, true),
      cameras: cams.map((cam) => formatCamera(cam, true)),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal memperbarui kamera." },
      { status: 500 }
    );
  }
}

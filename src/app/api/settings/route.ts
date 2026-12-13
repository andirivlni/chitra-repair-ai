import { NextRequest, NextResponse } from "next/server";
import { extractRequestIp, recordAuditLog } from "@/lib/audit-log";
import { DEFAULT_SETTINGS } from "@/lib/mock-data";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/rbac";
import { hasMenuPermission } from "@/lib/rbac-shared";

async function getOrCreateWorkshopConfig() {
  const existing = await prisma.workshopConfig.findUnique({
    where: { id: "default" },
  });
  if (existing) return existing;

  return prisma.workshopConfig.create({
    data: {
      id: "default",
      companyName: DEFAULT_SETTINGS.companyName,
      workshopName: DEFAULT_SETTINGS.workshopName,
      dataMode: DEFAULT_SETTINGS.dataMode,
    },
  });
}

export async function GET() {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const canViewAny =
    hasMenuPermission(guard.permissions, "overview", "view") ||
    hasMenuPermission(guard.permissions, "live_cctv", "view") ||
    hasMenuPermission(guard.permissions, "laporan", "view") ||
    hasMenuPermission(guard.permissions, "zona", "view") ||
    hasMenuPermission(guard.permissions, "cv_config", "view") ||
    hasMenuPermission(guard.permissions, "pengaturan", "view") ||
    hasMenuPermission(guard.permissions, "user_management", "view") ||
    hasMenuPermission(guard.permissions, "role_permission", "view");

  if (!canViewAny) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  try {
    const config = await getOrCreateWorkshopConfig();
    return NextResponse.json({
      ok: true,
      source: "neon-postgresql",
      settings: {
        companyName: config.companyName,
        workshopName: config.workshopName,
        dataMode: config.dataMode === "afi_vision" ? "afi_vision" : "simulation",
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil pengaturan workshop dari database." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const guard = await requireAuth(undefined, {
    menu: "pengaturan",
    action: "edit",
  });
  if (!guard.ok) return guard.response;

  let body: {
    companyName?: unknown;
    workshopName?: unknown;
    dataMode?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Payload JSON tidak valid." },
      { status: 400 }
    );
  }

  try {
    const current = await getOrCreateWorkshopConfig();

    const companyName =
      typeof body.companyName === "string" && body.companyName.trim()
        ? body.companyName.trim().slice(0, 120)
        : current.companyName;
    const workshopName =
      typeof body.workshopName === "string" && body.workshopName.trim()
        ? body.workshopName.trim().slice(0, 120)
        : current.workshopName;
    const dataMode =
      body.dataMode === "afi_vision" || body.dataMode === "simulation"
        ? body.dataMode
        : current.dataMode;

    const updated = await prisma.workshopConfig.upsert({
      where: { id: "default" },
      update: {
        companyName,
        workshopName,
        dataMode,
      },
      create: {
        id: "default",
        companyName,
        workshopName,
        dataMode,
      },
    });

    await recordAuditLog({
      actorId: guard.user.id,
      actorEmail: guard.user.email,
      actorRole: guard.role,
      action: "SETTINGS_UPDATED",
      target: updated.workshopName,
      detail: `Mode sumber data: ${updated.dataMode}, perusahaan: ${updated.companyName}.`,
      ipAddress: extractRequestIp(request),
      status: "ok",
    });

    return NextResponse.json({
      ok: true,
      source: "neon-postgresql",
      settings: {
        companyName: updated.companyName,
        workshopName: updated.workshopName,
        dataMode: updated.dataMode === "afi_vision" ? "afi_vision" : "simulation",
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal menyimpan pengaturan workshop ke database." },
      { status: 500 }
    );
  }
}

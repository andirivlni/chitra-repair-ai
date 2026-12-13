import { NextRequest, NextResponse } from "next/server";
import {
  resolveTzOffset,
  toLocalDateKeyFromUtc,
  toLocalTimeStringFromUtc,
} from "@/lib/date-utils";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/rbac";
import { hasMenuPermission } from "@/lib/rbac-shared";

export async function GET(request: NextRequest) {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  const canView =
    hasMenuPermission(guard.permissions, "user_management", "view") ||
    hasMenuPermission(guard.permissions, "role_permission", "view") ||
    hasMenuPermission(guard.permissions, "pengaturan", "view");

  if (!canView) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status")?.trim() || "all";
    const parsedLimit = Number.parseInt(searchParams.get("limit") ?? "40", 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(200, Math.max(1, parsedLimit))
      : 40;
    const tzOffset = resolveTzOffset(searchParams.get("tzOffset"));

    const where =
      statusParam === "ok" || statusParam === "warn" || statusParam === "blocked"
        ? { status: statusParam }
        : undefined;

    const logs = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return NextResponse.json({
      ok: true,
      logs: logs.map((l) => ({
        id: l.id,
        date: toLocalDateKeyFromUtc(l.createdAt, tzOffset),
        timestamp: toLocalTimeStringFromUtc(l.createdAt, tzOffset),
        createdAtIso: l.createdAt.toISOString(),
        actorEmail: l.actorEmail,
        actorRole: l.actorRole,
        action: l.action,
        target: l.target,
        detail: l.detail,
        ipAddress: l.ipAddress,
        status: l.status,
      })),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil Security Audit Log." },
      { status: 500 }
    );
  }
}

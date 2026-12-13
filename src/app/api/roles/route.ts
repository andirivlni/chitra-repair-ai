import { NextRequest, NextResponse } from "next/server";
import { extractRequestIp, recordAuditLog } from "@/lib/audit-log";
import { prisma } from "@/lib/prisma";
import { ensureDefaultRbacRoles, requireAuth } from "@/lib/rbac";
import {
  createEmptyPermissionMap,
  parsePermissionMap,
  RolePermissionMap,
} from "@/lib/rbac-shared";

function toSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function GET() {
  const guard = await requireAuth(undefined, {
    menu: "role_permission",
    action: "view",
  });
  if (!guard.ok) return guard.response;

  try {
    await ensureDefaultRbacRoles();

    const [roles, userCounts] = await Promise.all([
      prisma.rbacRole.findMany({
        orderBy: [{ isSystem: "desc" }, { createdAt: "asc" }],
      }),
      prisma.user.groupBy({
        by: ["role"],
        _count: { _all: true },
      }),
    ]);

    const countBySlug = new Map(
      userCounts.map((c) => [c.role.toLowerCase(), c._count._all])
    );

    return NextResponse.json({
      ok: true,
      roles: roles.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        description: r.description,
        scope: r.scope,
        isSystem: r.isSystem,
        userCount: countBySlug.get(r.slug.toLowerCase()) ?? 0,
        permissions: parsePermissionMap(r.permissionsJson),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil daftar role." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireAuth(undefined, {
    menu: "role_permission",
    action: "edit",
  });
  if (!guard.ok) return guard.response;

  try {
    const body = (await request.json()) as {
      name?: string;
      slug?: string;
      description?: string;
      scope?: string;
      permissions?: RolePermissionMap;
    };

    const name = body.name?.trim();
    if (!name) {
      return NextResponse.json(
        { ok: false, error: "Nama role wajib diisi." },
        { status: 400 }
      );
    }

    let slug = toSlug(body.slug?.trim() || name);
    if (!slug) slug = `role-${Date.now()}`;

    const existing = await prisma.rbacRole.findUnique({ where: { slug } });
    if (existing) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const permissions = body.permissions
      ? parsePermissionMap(JSON.stringify(body.permissions))
      : createEmptyPermissionMap();

    const created = await prisma.rbacRole.create({
      data: {
        slug,
        name,
        description: body.description?.trim() ?? "",
        scope: body.scope?.trim() || "SEMUA SITE",
        isSystem: false,
        permissionsJson: JSON.stringify(permissions),
      },
    });

    await recordAuditLog({
      actorId: guard.user.id,
      actorEmail: guard.user.email,
      actorRole: guard.role,
      action: "ROLE_CREATED",
      target: created.slug,
      detail: `Role baru '${created.name}' dibuat (scope: ${created.scope}).`,
      ipAddress: extractRequestIp(request),
      status: "ok",
    });

    return NextResponse.json({
      ok: true,
      role: {
        id: created.id,
        slug: created.slug,
        name: created.name,
        description: created.description,
        scope: created.scope,
        isSystem: created.isSystem,
        userCount: 0,
        permissions: parsePermissionMap(created.permissionsJson),
        updatedAt: created.updatedAt.toISOString(),
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal membuat role baru." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const guard = await requireAuth(undefined, {
    menu: "role_permission",
    action: "edit",
  });
  if (!guard.ok) return guard.response;

  try {
    const body = (await request.json()) as {
      id?: string;
      name?: string;
      description?: string;
      scope?: string;
      permissions?: RolePermissionMap;
    };

    if (!body.id) {
      return NextResponse.json(
        { ok: false, error: "ID role wajib diisi." },
        { status: 400 }
      );
    }

    const existing = await prisma.rbacRole.findUnique({
      where: { id: body.id },
    });
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Role tidak ditemukan." },
        { status: 404 }
      );
    }

    const nextPermissions = body.permissions
      ? parsePermissionMap(JSON.stringify(body.permissions))
      : parsePermissionMap(existing.permissionsJson);

    // Protect built-in admin from locking itself out of Role & Permission / User Management / Pengaturan
    if (existing.slug === "admin") {
      nextPermissions.role_permission = {
        ...nextPermissions.role_permission,
        view: true,
        edit: true,
        delete: true,
        full: true,
      };
      nextPermissions.user_management = {
        ...nextPermissions.user_management,
        view: true,
        edit: true,
        delete: true,
        full: true,
      };
      nextPermissions.pengaturan = {
        ...nextPermissions.pengaturan,
        view: true,
        edit: true,
        delete: true,
        full: true,
      };
    }

    const updated = await prisma.rbacRole.update({
      where: { id: existing.id },
      data: {
        name: body.name?.trim() || existing.name,
        description:
          typeof body.description === "string"
            ? body.description.trim()
            : existing.description,
        scope: body.scope?.trim() || existing.scope,
        permissionsJson: JSON.stringify(nextPermissions),
      },
    });

    const userCount = await prisma.user.count({
      where: { role: updated.slug },
    });

    await recordAuditLog({
      actorId: guard.user.id,
      actorEmail: guard.user.email,
      actorRole: guard.role,
      action: "ROLE_PERMISSIONS_UPDATED",
      target: updated.slug,
      detail: `Izin/scope role '${updated.name}' diperbarui (${updated.scope}).`,
      ipAddress: extractRequestIp(request),
      status: "ok",
    });

    return NextResponse.json({
      ok: true,
      role: {
        id: updated.id,
        slug: updated.slug,
        name: updated.name,
        description: updated.description,
        scope: updated.scope,
        isSystem: updated.isSystem,
        userCount,
        permissions: parsePermissionMap(updated.permissionsJson),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal memperbarui role." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const guard = await requireAuth(undefined, {
    menu: "role_permission",
    action: "delete",
  });
  if (!guard.ok) return guard.response;

  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { ok: false, error: "Parameter id wajib diisi." },
        { status: 400 }
      );
    }

    const existing = await prisma.rbacRole.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Role tidak ditemukan." },
        { status: 404 }
      );
    }

    if (existing.isSystem || existing.slug === "admin") {
      return NextResponse.json(
        { ok: false, error: "Role sistem bawaan tidak boleh dihapus." },
        { status: 400 }
      );
    }

    // Reassign users of deleted role back to viewer
    await prisma.user.updateMany({
      where: { role: existing.slug },
      data: { role: "viewer" },
    });

    await prisma.rbacRole.delete({ where: { id } });

    await recordAuditLog({
      actorId: guard.user.id,
      actorEmail: guard.user.email,
      actorRole: guard.role,
      action: "ROLE_DELETED",
      target: existing.slug,
      detail: `Role '${existing.name}' dihapus; akun terkait dialihkan ke viewer.`,
      ipAddress: extractRequestIp(request),
      status: "warn",
    });

    return NextResponse.json({ ok: true, deletedId: id });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal menghapus role." },
      { status: 500 }
    );
  }
}

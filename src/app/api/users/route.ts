import { NextRequest, NextResponse } from "next/server";
import { hashPassword } from "better-auth/crypto";
import { extractRequestIp, recordAuditLog } from "@/lib/audit-log";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureDefaultRbacRoles, requireAuth } from "@/lib/rbac";
import { resetLoginAttempts } from "@/lib/login-limiter";
import {
  hasMenuPermission,
  normalizeRole,
  RolePermissionMap,
} from "@/lib/rbac-shared";

function canViewUsers(perms: RolePermissionMap) {
  return (
    hasMenuPermission(perms, "user_management", "view") ||
    hasMenuPermission(perms, "pengaturan", "view") ||
    hasMenuPermission(perms, "role_permission", "view")
  );
}

function canEditUsers(perms: RolePermissionMap) {
  return (
    hasMenuPermission(perms, "user_management", "edit") ||
    hasMenuPermission(perms, "pengaturan", "edit") ||
    hasMenuPermission(perms, "role_permission", "edit")
  );
}

function canDeleteUsers(perms: RolePermissionMap) {
  return (
    hasMenuPermission(perms, "user_management", "delete") ||
    hasMenuPermission(perms, "pengaturan", "delete")
  );
}

export async function GET(request: NextRequest) {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  if (!canViewUsers(guard.permissions)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  const roleFilter = new URL(request.url).searchParams.get("role");

  try {
    await ensureDefaultRbacRoles();
    const now = new Date();
    const [users, locks, activeSessions, roles] = await Promise.all([
      prisma.user.findMany({
        where: roleFilter ? { role: normalizeRole(roleFilter) } : undefined,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          approved: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.loginAttempt.findMany(),
      prisma.session.groupBy({
        by: ["userId"],
        where: { expiresAt: { gt: now } },
        _count: { _all: true },
      }),
      prisma.rbacRole.findMany({
        select: { slug: true, name: true, scope: true },
        orderBy: [{ isSystem: "desc" }, { createdAt: "asc" }],
      }),
    ]);

    const lockByEmail = new Map(locks.map((l) => [l.identifier, l]));
    const sessionsByUserId = new Map(
      activeSessions.map((s) => [s.userId, s._count._all])
    );
    const roleMap = new Map(roles.map((r) => [r.slug, r]));
    const nowMs = now.getTime();

    return NextResponse.json({
      ok: true,
      currentUserId: guard.user.id,
      roles,
      users: users.map((u) => {
        const normRole = normalizeRole(u.role);
        const lock = lockByEmail.get(u.email.toLowerCase());
        const isLocked = Boolean(
          lock?.lockedUntil && lock.lockedUntil.getTime() > nowMs
        );
        return {
          ...u,
          role: normRole,
          roleName: roleMap.get(normRole)?.name ?? normRole,
          failedAttempts: lock?.attempts ?? 0,
          isLocked,
          lockedUntil: isLocked ? lock?.lockedUntil?.toISOString() : null,
          activeSessions: sessionsByUserId.get(u.id) ?? 0,
          createdAt: u.createdAt.toISOString(),
        };
      }),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal mengambil daftar akun." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  if (!canEditUsers(guard.permissions)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as {
      name?: string;
      email?: string;
      password?: string;
      role?: string;
    };

    const name = body.name?.trim();
    const email = body.email?.trim().toLowerCase();
    const password = body.password;
    const role = normalizeRole(body.role);

    if (!name || !email || !password || password.length < 6) {
      return NextResponse.json(
        {
          ok: false,
          error: "Nama, email, dan password (minimal 6 karakter) wajib diisi.",
        },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { ok: false, error: "Email sudah terdaftar." },
        { status: 409 }
      );
    }

    const created = await auth.api.signUpEmail({
      body: { name, email, password },
    });

    if (!created || !created.user) {
      return NextResponse.json(
        { ok: false, error: "Gagal membuat akun baru." },
        { status: 500 }
      );
    }

    const updatedUser = await prisma.user.update({
      where: { id: created.user.id },
      data: { role, approved: true },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        approved: true,
        createdAt: true,
      },
    });

    await recordAuditLog({
      actorId: guard.user.id,
      actorEmail: guard.user.email,
      actorRole: guard.role,
      action: "USER_CREATED",
      target: updatedUser.email,
      detail: `Akun baru dibuat dengan role '${updatedUser.role}'.`,
      ipAddress: extractRequestIp(request),
      status: "ok",
    });

    return NextResponse.json({
      ok: true,
      user: updatedUser,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal membuat akun baru." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  if (!canEditUsers(guard.permissions)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  try {
    const body = (await request.json()) as {
      userId?: string;
      name?: string;
      role?: string;
      approved?: boolean;
      newPassword?: string;
      unlock?: boolean;
      revokeSessions?: boolean;
    };

    if (!body.userId) {
      return NextResponse.json(
        { ok: false, error: "userId wajib diisi." },
        { status: 400 }
      );
    }

    const target = await prisma.user.findUnique({
      where: { id: body.userId },
    });
    if (!target) {
      return NextResponse.json(
        { ok: false, error: "User tidak ditemukan." },
        { status: 404 }
      );
    }

    if (body.unlock) {
      await resetLoginAttempts(target.email);
    }

    if (body.revokeSessions || body.approved === false) {
      await prisma.session.deleteMany({
        where: { userId: target.id },
      });
    }

    if (body.newPassword && body.newPassword.length >= 6) {
      const hashedPassword = await hashPassword(body.newPassword);
      await prisma.account.updateMany({
        where: { userId: target.id, providerId: "credential" },
        data: { password: hashedPassword },
      });
    }

    const nextName = body.name?.trim() || target.name;
    const nextRole = body.role
      ? normalizeRole(body.role)
      : normalizeRole(target.role);
    const nextApproved =
      typeof body.approved === "boolean" ? body.approved : target.approved;

    const updated = await prisma.user.update({
      where: { id: target.id },
      data: {
        name: nextName,
        role: nextRole,
        approved: nextApproved,
      },
      select: { id: true, name: true, email: true, role: true, approved: true },
    });

    const actions: string[] = [];
    if (body.unlock) actions.push("unlock");
    if (body.revokeSessions) actions.push("cabut sesi");
    if (body.newPassword && body.newPassword.length >= 6)
      actions.push("reset password");
    if (body.role && normalizeRole(body.role) !== normalizeRole(target.role)) {
      actions.push(`role: ${target.role} → ${nextRole}`);
    }
    if (typeof body.approved === "boolean" && body.approved !== target.approved) {
      actions.push(body.approved ? "approve akun" : "nonaktifkan");
    }

    await recordAuditLog({
      actorId: guard.user.id,
      actorEmail: guard.user.email,
      actorRole: guard.role,
      action: body.revokeSessions
        ? "SESSIONS_REVOKED"
        : body.unlock
        ? "ACCOUNT_UNLOCKED"
        : "USER_UPDATED",
      target: updated.email,
      detail: actions.length > 0 ? actions.join(", ") : "Data pengguna diperbarui.",
      ipAddress: extractRequestIp(request),
      status: body.revokeSessions ? "warn" : "ok",
    });

    return NextResponse.json({
      ok: true,
      user: updated,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal memperbarui user." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const guard = await requireAuth();
  if (!guard.ok) return guard.response;

  if (!canDeleteUsers(guard.permissions)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Akses ditolak." },
      { status: 403 }
    );
  }

  try {
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      return NextResponse.json(
        { ok: false, error: "Parameter id wajib diisi." },
        { status: 400 }
      );
    }

    if (id === guard.user.id) {
      return NextResponse.json(
        { ok: false, error: "Tidak dapat menghapus akun yang sedang login." },
        { status: 400 }
      );
    }

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) {
      return NextResponse.json(
        { ok: false, error: "User tidak ditemukan." },
        { status: 404 }
      );
    }

    await prisma.loginAttempt.deleteMany({
      where: { identifier: target.email.toLowerCase() },
    });
    await prisma.user.delete({ where: { id } });

    await recordAuditLog({
      actorId: guard.user.id,
      actorEmail: guard.user.email,
      actorRole: guard.role,
      action: "USER_DELETED",
      target: target.email,
      detail: `Akun pengguna (${target.role}) dihapus.`,
      ipAddress: extractRequestIp(request),
      status: "warn",
    });

    return NextResponse.json({ ok: true, deletedId: id });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal menghapus user." },
      { status: 500 }
    );
  }
}

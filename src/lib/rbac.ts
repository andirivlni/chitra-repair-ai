import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_ROLE_DEFINITIONS,
  getDefaultPermissionsForRole,
  getFirstAllowedRoute,
  hasMenuPermission,
  MenuAction,
  MenuKey,
  normalizeRole,
  parsePermissionMap,
  RolePermissionMap,
  sanitizeNextPath,
  UserRole,
} from "@/lib/rbac-shared";

let defaultRolesEnsured = false;

export async function ensureDefaultRbacRoles() {
  if (defaultRolesEnsured) return;
  const count = await prisma.rbacRole.count();
  if (count > 0) {
    defaultRolesEnsured = true;
    return;
  }

  for (const def of DEFAULT_ROLE_DEFINITIONS) {
    await prisma.rbacRole.upsert({
      where: { slug: def.slug },
      update: {},
      create: {
        slug: def.slug,
        name: def.name,
        description: def.description,
        scope: def.scope,
        isSystem: def.isSystem,
        permissionsJson: JSON.stringify(def.permissions),
      },
    });
  }
  defaultRolesEnsured = true;
}

export async function getRolePermissionsFromDb(
  roleSlug: string
): Promise<RolePermissionMap> {
  await ensureDefaultRbacRoles();
  const norm = normalizeRole(roleSlug);
  const record = await prisma.rbacRole.findUnique({
    where: { slug: norm },
  });
  if (!record) {
    return getDefaultPermissionsForRole(norm);
  }
  const parsed = parsePermissionMap(record.permissionsJson);
  if (norm === "admin") {
    parsed.user_management = {
      ...parsed.user_management,
      view: true,
      edit: true,
      delete: true,
      full: true,
    };
    parsed.role_permission = {
      ...parsed.role_permission,
      view: true,
      edit: true,
      delete: true,
      full: true,
    };
    parsed.pengaturan = {
      ...parsed.pengaturan,
      view: true,
      edit: true,
      delete: true,
      full: true,
    };
  }
  return parsed;
}

export async function getServerAuthSession() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session || !session.user) {
    return null;
  }
  const userObj = session.user as {
    role?: string | null;
    approved?: boolean | null;
  };
  if (userObj.approved === false) {
    return null;
  }
  const role = normalizeRole(userObj.role);
  return {
    session: session.session,
    user: {
      ...session.user,
      role,
    },
    role,
  };
}

export async function requireAuth(
  allowedRoles?: readonly UserRole[],
  menuCheck?: { menu: MenuKey; action?: MenuAction }
) {
  const current = await getServerAuthSession();
  if (!current) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          ok: false,
          code: "UNAUTHORIZED",
          error: "Sesi tidak valid atau sudah dicabut. Silakan login kembali.",
        },
        { status: 401 }
      ),
    };
  }

  const permissions = await getRolePermissionsFromDb(current.role);

  if (menuCheck) {
    const action = menuCheck.action ?? "view";
    const allowed = hasMenuPermission(permissions, menuCheck.menu, action);
    if (!allowed) {
      return {
        ok: false as const,
        response: NextResponse.json(
          {
            ok: false,
            code: "FORBIDDEN",
            error: `Akses ditolak. Role '${current.role}' tidak memiliki izin '${action}' pada menu '${menuCheck.menu}'.`,
          },
          { status: 403 }
        ),
      };
    }
  } else if (allowedRoles && !allowedRoles.includes(current.role)) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          ok: false,
          code: "FORBIDDEN",
          error: `Akses ditolak. Role '${current.role}' tidak memiliki izin untuk aksi ini.`,
        },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true as const,
    ...current,
    permissions,
  };
}

export async function requirePageAccess(
  menuKey: MenuKey,
  currentPath: string
): Promise<{ allowed: true } | { allowed: false; role: string }> {
  const current = await getServerAuthSession();
  if (!current) {
    const safePath = sanitizeNextPath(currentPath);
    const nextParam =
      safePath !== "/" ? `?next=${encodeURIComponent(safePath)}` : "";
    redirect(`/login${nextParam}`);
  }

  const permissions = await getRolePermissionsFromDb(current.role);
  if (!hasMenuPermission(permissions, menuKey, "view")) {
    const fallback = getFirstAllowedRoute(permissions, current.role);
    if (fallback && fallback !== currentPath) {
      redirect(fallback);
    }
    return { allowed: false, role: current.role };
  }

  return { allowed: true };
}

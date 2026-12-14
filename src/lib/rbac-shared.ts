export type UserRole = string;

export type Permission =
  | "dashboard:view"
  | "reports:export"
  | "zones:edit"
  | "cv:configure"
  | "models:manage"
  | "settings:manage"
  | "users:manage";

export type MenuKey =
  | "overview"
  | "live_cctv"
  | "laporan"
  | "zona"
  | "cv_config"
  | "pengaturan"
  | "user_management"
  | "role_permission";

export type MenuAction = "view" | "edit" | "delete" | "full";

export interface MenuPermission {
  view: boolean;
  edit: boolean;
  delete: boolean;
  full: boolean;
  scope: string;
}

export type RolePermissionMap = Record<MenuKey, MenuPermission>;

export interface MenuDefinition {
  key: MenuKey;
  label: string;
  href: string;
  resource: string;
  groupId: string;
}

export interface MenuGroupDefinition {
  id: string;
  label: string;
  items: MenuDefinition[];
}

export const SCOPE_OPTIONS = [
  "SEMUA WS",
  "REPAIR WS 1",
  "REPAIR WS 2",
] as const;

export const MENU_GROUPS: MenuGroupDefinition[] = [
  {
    id: "monitoring",
    label: "Monitoring Workshop",
    items: [
      {
        key: "overview",
        label: "Overview",
        href: "/",
        resource: "/ • /api/mobile-telemetry",
        groupId: "monitoring",
      },
      {
        key: "live_cctv",
        label: "Live CCTV",
        href: "/live-cctv",
        resource: "/live-cctv • Dual Camera",
        groupId: "monitoring",
      },
      {
        key: "laporan",
        label: "Laporan Aktivitas",
        href: "/laporan",
        resource: "/laporan • Export Excel & PDF",
        groupId: "monitoring",
      },
    ],
  },
  {
    id: "vision",
    label: "Konfigurasi & AI Vision",
    items: [
      {
        key: "zona",
        label: "Zona Workshop",
        href: "/zona",
        resource: "/zona • /api/zones",
        groupId: "vision",
      },
      {
        key: "cv_config",
        label: "Vision & Model AI",
        href: "/cv-config",
        resource: "/cv-config • Inference, Model AI & Webhook",
        groupId: "vision",
      },
    ],
  },
  {
    id: "sistem",
    label: "Sistem & Keamanan",
    items: [
      {
        key: "pengaturan",
        label: "Pengaturan",
        href: "/pengaturan",
        resource: "/pengaturan • Konfigurasi Workshop",
        groupId: "sistem",
      },
      {
        key: "user_management",
        label: "User Management",
        href: "/user-management",
        resource: "/user-management • /api/users",
        groupId: "sistem",
      },
      {
        key: "role_permission",
        label: "Role & Permission",
        href: "/role-permission",
        resource: "/role-permission • /api/roles",
        groupId: "sistem",
      },
    ],
  },
];

export const ALL_MENUS: MenuDefinition[] = MENU_GROUPS.flatMap((g) => g.items);

export const VALID_APP_ROUTES = new Set<string>([
  ...ALL_MENUS.map((m) => m.href),
  "/model-ai",
]);

export const ROUTE_TO_MENU_KEY: Record<string, MenuKey> = {
  ...(Object.fromEntries(ALL_MENUS.map((m) => [m.href, m.key])) as Record<
    string,
    MenuKey
  >),
  "/model-ai": "cv_config",
};

export function createEmptyPermissionMap(
  scope = "SEMUA WS"
): RolePermissionMap {
  return {
    overview: { view: false, edit: false, delete: false, full: false, scope },
    live_cctv: { view: false, edit: false, delete: false, full: false, scope },
    laporan: { view: false, edit: false, delete: false, full: false, scope },
    zona: { view: false, edit: false, delete: false, full: false, scope },
    cv_config: { view: false, edit: false, delete: false, full: false, scope },
    pengaturan: { view: false, edit: false, delete: false, full: false, scope },
    user_management: {
      view: false,
      edit: false,
      delete: false,
      full: false,
      scope,
    },
    role_permission: {
      view: false,
      edit: false,
      delete: false,
      full: false,
      scope,
    },
  };
}

export function createFullPermissionMap(
  scope = "SEMUA WS"
): RolePermissionMap {
  return {
    overview: { view: true, edit: true, delete: true, full: true, scope },
    live_cctv: { view: true, edit: true, delete: true, full: true, scope },
    laporan: { view: true, edit: true, delete: true, full: true, scope },
    zona: { view: true, edit: true, delete: true, full: true, scope },
    cv_config: { view: true, edit: true, delete: true, full: true, scope },
    pengaturan: { view: true, edit: true, delete: true, full: true, scope },
    user_management: {
      view: true,
      edit: true,
      delete: true,
      full: true,
      scope,
    },
    role_permission: {
      view: true,
      edit: true,
      delete: true,
      full: true,
      scope,
    },
  };
}

export function createViewOnlyPermissionMap(
  scope = "SEMUA WS"
): RolePermissionMap {
  return {
    overview: { view: true, edit: false, delete: false, full: false, scope },
    live_cctv: { view: true, edit: false, delete: false, full: false, scope },
    laporan: { view: true, edit: false, delete: false, full: false, scope },
    zona: { view: false, edit: false, delete: false, full: false, scope },
    cv_config: { view: false, edit: false, delete: false, full: false, scope },
    pengaturan: { view: false, edit: false, delete: false, full: false, scope },
    user_management: {
      view: false,
      edit: false,
      delete: false,
      full: false,
      scope,
    },
    role_permission: {
      view: false,
      edit: false,
      delete: false,
      full: false,
      scope,
    },
  };
}

export const DEFAULT_ROLE_DEFINITIONS: Array<{
  slug: string;
  name: string;
  description: string;
  scope: string;
  isSystem: boolean;
  permissions: RolePermissionMap;
}> = [
  {
    slug: "admin",
    name: "Admin",
    description:
      "Akses penuh seluruh site untuk monitoring CCTV, kalibrasi model AI, manajemen akun, dan RBAC.",
    scope: "SEMUA SITE",
    isSystem: true,
    permissions: createFullPermissionMap("SEMUA WS"),
  },
  {
    slug: "supervisor",
    name: "Supervisor",
    description:
      "Kontrol operasional workshop: monitoring CCTV, export laporan, konfigurasi zona, serta Vision & Model AI.",
    scope: "SEMUA SITE",
    isSystem: true,
    permissions: {
      overview: { view: true, edit: true, delete: false, full: false, scope: "SEMUA WS" },
      live_cctv: { view: true, edit: true, delete: false, full: false, scope: "SEMUA WS" },
      laporan: { view: true, edit: true, delete: false, full: false, scope: "SEMUA WS" },
      zona: { view: true, edit: true, delete: true, full: true, scope: "SEMUA WS" },
      cv_config: { view: true, edit: true, delete: false, full: false, scope: "SEMUA WS" },
      pengaturan: { view: false, edit: false, delete: false, full: false, scope: "SEMUA WS" },
      user_management: {
        view: false,
        edit: false,
        delete: false,
        full: false,
        scope: "SEMUA WS",
      },
      role_permission: {
        view: false,
        edit: false,
        delete: false,
        full: false,
        scope: "SEMUA WS",
      },
    },
  },
  {
    slug: "viewer",
    name: "Viewer",
    description:
      "Akses lihat saja untuk memantau live CCTV, Overview, dan membaca ringkasan laporan.",
    scope: "SEMUA SITE",
    isSystem: true,
    permissions: createViewOnlyPermissionMap("SEMUA WS"),
  },
];

export const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  supervisor: "Supervisor",
  viewer: "Viewer",
};

export function normalizeRole(role?: string | null): UserRole {
  if (role && role.trim().length > 0) {
    return role.trim().toLowerCase();
  }
  return "viewer";
}

export function getRoleLabel(role?: string | null): string {
  const norm = normalizeRole(role);
  return ROLE_LABELS[norm] ?? norm.replace(/[-_]/g, " ").toUpperCase();
}

export function parsePermissionMap(
  rawJson?: string | null
): RolePermissionMap {
  const base = createEmptyPermissionMap();
  if (!rawJson) return base;
  try {
    const parsed = JSON.parse(rawJson) as Record<
      string,
      Partial<MenuPermission>
    >;
    for (const menu of ALL_MENUS) {
      const entry =
        parsed[menu.key] ??
        (menu.key === "cv_config" ? parsed.model_ai : undefined);
      if (entry && typeof entry === "object") {
        const full = Boolean(entry.full);
        const edit = full || Boolean(entry.edit);
        const del = full || Boolean(entry.delete);
        const view = full || edit || del || Boolean(entry.view);
        base[menu.key] = {
          view,
          edit,
          delete: del,
          full,
          scope: typeof entry.scope === "string" ? entry.scope : "SEMUA WS",
        };
      }
    }
  } catch {
    return base;
  }
  return base;
}

export function getDefaultPermissionsForRole(role?: string | null): RolePermissionMap {
  const norm = normalizeRole(role);
  const found = DEFAULT_ROLE_DEFINITIONS.find((r) => r.slug === norm);
  return found ? found.permissions : createViewOnlyPermissionMap();
}

export function countActivePermissions(map: RolePermissionMap): {
  active: number;
  total: number;
  percent: number;
} {
  const keys = Object.keys(map) as MenuKey[];
  const total = keys.length * 4; // view, edit, delete, full per menu
  let active = 0;
  for (const k of keys) {
    const m = map[k];
    if (m.view) active++;
    if (m.edit) active++;
    if (m.delete) active++;
    if (m.full) active++;
  }
  const percent = total > 0 ? Math.round((active / total) * 100) : 0;
  return { active, total, percent };
}

export function hasMenuPermission(
  matrix: RolePermissionMap | null | undefined,
  menuKey: MenuKey,
  action: MenuAction = "view"
): boolean {
  if (!matrix) return false;
  const entry = matrix[menuKey];
  if (!entry) return false;
  if (entry.full) return true;
  if (action === "view") return entry.view || entry.edit || entry.delete;
  return Boolean(entry[action]);
}

export function hasPermission(
  role: string | null | undefined,
  permission: Permission,
  matrix?: RolePermissionMap | null
): boolean {
  const effective = matrix ?? getDefaultPermissionsForRole(role);
  switch (permission) {
    case "dashboard:view":
      return (
        hasMenuPermission(effective, "overview", "view") ||
        hasMenuPermission(effective, "live_cctv", "view")
      );
    case "reports:export":
      return hasMenuPermission(effective, "laporan", "edit");
    case "zones:edit":
      return hasMenuPermission(effective, "zona", "edit");
    case "cv:configure":
    case "models:manage":
      return hasMenuPermission(effective, "cv_config", "edit");
    case "settings:manage":
      return (
        hasMenuPermission(effective, "pengaturan", "view") ||
        hasMenuPermission(effective, "role_permission", "view")
      );
    case "users:manage":
      return (
        hasMenuPermission(effective, "user_management", "view") ||
        hasMenuPermission(effective, "pengaturan", "edit") ||
        hasMenuPermission(effective, "role_permission", "edit")
      );
  }
}

export function sanitizeNextPath(path?: string | null): string {
  if (!path) return "/";
  const clean = path.split("?")[0];
  return VALID_APP_ROUTES.has(clean) ? path : "/";
}

export function getFirstAllowedRoute(
  matrix?: RolePermissionMap | null,
  role?: string | null
): string | null {
  const effective = matrix ?? getDefaultPermissionsForRole(role);
  const first = ALL_MENUS.find((item) =>
    hasMenuPermission(effective, item.key, "view")
  );
  return first ? first.href : null;
}

export function resolveAllowedNextPath(
  path: string | null | undefined,
  matrix?: RolePermissionMap | null,
  role?: string | null
): string {
  const effective = matrix ?? getDefaultPermissionsForRole(role);
  const safePath = sanitizeNextPath(path);
  const cleanPath = safePath.split("?")[0];
  const menuKey = ROUTE_TO_MENU_KEY[cleanPath];
  if (menuKey && hasMenuPermission(effective, menuKey, "view")) {
    return safePath;
  }
  return getFirstAllowedRoute(effective, role) ?? "/";
}

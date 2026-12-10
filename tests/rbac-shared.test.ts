import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  countActivePermissions,
  createEmptyPermissionMap,
  getDefaultPermissionsForRole,
  getFirstAllowedRoute,
  getRoleLabel,
  hasMenuPermission,
  hasPermission,
  normalizeRole,
  parsePermissionMap,
  resolveAllowedNextPath,
  sanitizeNextPath,
} from "../src/lib/rbac-shared.ts";

describe("rbac-shared", () => {
  it("normalizes roles and formats display labels", () => {
    assert.equal(normalizeRole("  Admin "), "admin");
    assert.equal(normalizeRole(""), "viewer");
    assert.equal(normalizeRole(null), "viewer");
    assert.equal(getRoleLabel("supervisor"), "Supervisor");
    assert.equal(getRoleLabel("bay-lead"), "BAY LEAD");
  });

  it("enforces permission hierarchy in parsePermissionMap", () => {
    const parsed = parsePermissionMap(
      JSON.stringify({
        zona: { full: true, scope: "REPAIR WS 1" },
        laporan: { edit: true },
        overview: { view: true },
      })
    );

    assert.equal(parsed.zona.view, true);
    assert.equal(parsed.zona.edit, true);
    assert.equal(parsed.zona.delete, true);
    assert.equal(parsed.zona.full, true);
    assert.equal(parsed.zona.scope, "REPAIR WS 1");

    assert.equal(parsed.laporan.view, true);
    assert.equal(parsed.laporan.edit, true);
    assert.equal(parsed.laporan.delete, false);

    assert.equal(parsed.overview.view, true);
    assert.equal(parsed.overview.edit, false);

    // Invalid JSON falls back safely to empty permissions
    const fallback = parsePermissionMap("{broken-json");
    assert.equal(hasMenuPermission(fallback, "overview", "view"), false);
  });

  it("evaluates role permissions accurately", () => {
    const adminPerms = getDefaultPermissionsForRole("admin");
    const supervisorPerms = getDefaultPermissionsForRole("supervisor");
    const viewerPerms = getDefaultPermissionsForRole("viewer");

    assert.equal(hasPermission("admin", "users:manage", adminPerms), true);
    assert.equal(
      hasPermission("supervisor", "zones:edit", supervisorPerms),
      true
    );
    assert.equal(
      hasPermission("supervisor", "users:manage", supervisorPerms),
      false
    );
    assert.equal(hasPermission("viewer", "dashboard:view", viewerPerms), true);
    assert.equal(hasPermission("viewer", "reports:export", viewerPerms), false);
    assert.equal(hasPermission("viewer", "models:manage", viewerPerms), false);
  });

  it("counts active permissions accurately", () => {
    const adminCounts = countActivePermissions(
      getDefaultPermissionsForRole("admin")
    );
    assert.equal(adminCounts.active, adminCounts.total);
    assert.equal(adminCounts.percent, 100);
  });

  it("prevents open-redirect paths in sanitizeNextPath", () => {
    assert.equal(sanitizeNextPath("/laporan"), "/laporan");
    assert.equal(sanitizeNextPath("/zona?cam=cctv-01"), "/zona?cam=cctv-01");
    assert.equal(sanitizeNextPath("https://evil.example"), "/");
    assert.equal(sanitizeNextPath("//evil.example"), "/");
    assert.equal(sanitizeNextPath("/unknown-route"), "/");
    assert.equal(sanitizeNextPath(null), "/");
  });

  it("redirects nextPath away from forbidden routes based on role permissions", () => {
    const viewerPerms = getDefaultPermissionsForRole("viewer");
    const adminPerms = getDefaultPermissionsForRole("admin");

    assert.equal(
      resolveAllowedNextPath("/user-management", viewerPerms, "viewer"),
      "/"
    );
    assert.equal(
      resolveAllowedNextPath("/laporan", viewerPerms, "viewer"),
      "/laporan"
    );
    assert.equal(
      resolveAllowedNextPath("/user-management", adminPerms, "admin"),
      "/user-management"
    );

    const reportOnlyPerms = createEmptyPermissionMap();
    reportOnlyPerms.laporan.view = true;
    assert.equal(getFirstAllowedRoute(reportOnlyPerms, "custom"), "/laporan");
    assert.equal(
      resolveAllowedNextPath("/", reportOnlyPerms, "custom"),
      "/laporan"
    );

    const noAccessPerms = createEmptyPermissionMap();
    assert.equal(getFirstAllowedRoute(noAccessPerms, "custom"), null);
  });
});

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  LayoutGrid,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import {
  countActivePermissions,
  createEmptyPermissionMap,
  createFullPermissionMap,
  createViewOnlyPermissionMap,
  getDefaultPermissionsForRole,
  MENU_GROUPS,
  MenuAction,
  MenuKey,
  RolePermissionMap,
  SCOPE_OPTIONS,
} from "@/lib/rbac-shared";

interface RbacRoleRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  scope: string;
  isSystem: boolean;
  userCount: number;
  permissions: RolePermissionMap;
  updatedAt: string;
}

interface ManagedUserRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  failedAttempts: number;
  isLocked: boolean;
}

export default function RolePermissionPage() {
  const { refreshSession } = useAuth();

  const [roles, setRoles] = useState<RbacRoleRecord[]>([]);
  const [users, setUsers] = useState<ManagedUserRecord[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"permissions" | "users">(
    "permissions"
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters & Collapse state
  const [searchQuery, setSearchQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [viewFilter, setViewFilter] = useState<"all" | "active">("all");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(
    {}
  );

  // Modals
  const [showNewModal, setShowNewModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRoleScope, setNewRoleScope] = useState("SEMUA SITE");
  const [newRoleTemplate, setNewRoleTemplate] = useState<
    "viewer" | "supervisor" | "admin" | "empty"
  >("viewer");

  const [showPreviewModal, setShowPreviewModal] = useState(false);

  // Quick user creation inside Users tab
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPass, setNewUserPass] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rolesRes, usersRes] = await Promise.all([
        fetch("/api/roles", { cache: "no-store" }),
        fetch("/api/users", { cache: "no-store" }),
      ]);
      const rolesJson = await rolesRes.json();
      const usersJson = await usersRes.json();

      if (rolesRes.ok && rolesJson.ok) {
        const list: RbacRoleRecord[] = rolesJson.roles;
        setRoles(list);
        setSelectedRoleId((prev) =>
          prev && list.some((r) => r.id === prev) ? prev : list[0]?.id ?? null
        );
        setErrorMsg(null);
      } else {
        setErrorMsg(rolesJson.error ?? "Gagal memuat data role.");
      }

      if (usersRes.ok && usersJson.ok) {
        setUsers(usersJson.users);
      }
    } catch {
      setErrorMsg("Gagal terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null,
    [roles, selectedRoleId]
  );

  const persistPermissions = async (
    roleId: string,
    nextPermissions: RolePermissionMap,
    toastLabel?: string
  ) => {
    // Optimistic update
    setRoles((prev) =>
      prev.map((r) =>
        r.id === roleId ? { ...r, permissions: nextPermissions } : r
      )
    );
    setSaving(true);
    try {
      const res = await fetch("/api/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: roleId, permissions: nextPermissions }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setRoles((prev) =>
          prev.map((r) => (r.id === roleId ? data.role : r))
        );
        setStatusMsg(toastLabel ?? "Perubahan izin tersimpan");
        await refreshSession();
      } else {
        setErrorMsg(data.error ?? "Gagal menyimpan izin.");
        await loadData();
      }
    } catch {
      setErrorMsg("Gagal menyimpan izin ke server.");
    } finally {
      setSaving(false);
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const handleToggleCell = (menuKey: MenuKey, action: MenuAction) => {
    if (!selectedRole) return;
    const current = selectedRole.permissions[menuKey];
    let next = { ...current };

    if (action === "full") {
      const target = !current.full;
      next = {
        ...current,
        view: target,
        edit: target,
        delete: target,
        full: target,
      };
    } else if (action === "view") {
      const target = !current.view;
      next = target
        ? { ...current, view: true }
        : { ...current, view: false, edit: false, delete: false, full: false };
    } else if (action === "edit") {
      const target = !current.edit;
      next.edit = target;
      if (target) next.view = true;
      next.full = next.view && next.edit && next.delete;
    } else if (action === "delete") {
      const target = !current.delete;
      next.delete = target;
      if (target) next.view = true;
      next.full = next.view && next.edit && next.delete;
    }

    const updatedMap: RolePermissionMap = {
      ...selectedRole.permissions,
      [menuKey]: next,
    };
    void persistPermissions(selectedRole.id, updatedMap);
  };

  const handleScopeChange = (menuKey: MenuKey, scope: string) => {
    if (!selectedRole) return;
    const updatedMap: RolePermissionMap = {
      ...selectedRole.permissions,
      [menuKey]: {
        ...selectedRole.permissions[menuKey],
        scope,
      },
    };
    void persistPermissions(selectedRole.id, updatedMap);
  };

  const handlePreset = (preset: "full" | "view" | "reset") => {
    if (!selectedRole) return;
    const map =
      preset === "full"
        ? createFullPermissionMap()
        : preset === "view"
        ? createViewOnlyPermissionMap()
        : createEmptyPermissionMap();
    const label =
      preset === "full"
        ? "Preset Full Akses diterapkan"
        : preset === "view"
        ? "Preset Hanya Lihat diterapkan"
        : "Semua izin direset";
    void persistPermissions(selectedRole.id, map, label);
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setSaving(true);
    const initialPermissions =
      newRoleTemplate === "admin"
        ? createFullPermissionMap()
        : newRoleTemplate === "supervisor"
        ? getDefaultPermissionsForRole("supervisor")
        : newRoleTemplate === "empty"
        ? createEmptyPermissionMap()
        : createViewOnlyPermissionMap();
    try {
      const res = await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newRoleName.trim(),
          description: newRoleDesc.trim(),
          scope: newRoleScope,
          permissions: initialPermissions,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setShowNewModal(false);
        setNewRoleName("");
        setNewRoleDesc("");
        await loadData();
        setSelectedRoleId(data.role.id);
        setStatusMsg(`Role "${data.role.name}" berhasil dibuat`);
      } else {
        setErrorMsg(data.error ?? "Gagal membuat role.");
      }
    } finally {
      setSaving(false);
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const handleDuplicateRole = async () => {
    if (!selectedRole) return;
    setSaving(true);
    try {
      const res = await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${selectedRole.name} (Salinan)`,
          description: selectedRole.description,
          scope: selectedRole.scope,
          permissions: selectedRole.permissions,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        await loadData();
        setSelectedRoleId(data.role.id);
        setStatusMsg(`Role diduplikat menjadi "${data.role.name}"`);
      } else {
        setErrorMsg(data.error ?? "Gagal menduplikat role.");
      }
    } finally {
      setSaving(false);
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const handleDeleteRole = async () => {
    if (!selectedRole || selectedRole.isSystem) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/roles?id=${encodeURIComponent(selectedRole.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (res.ok && data.ok) {
        setStatusMsg(`Role "${selectedRole.name}" dihapus`);
        setSelectedRoleId(null);
        await loadData();
      } else {
        setErrorMsg(data.error ?? "Gagal menghapus role.");
      }
    } finally {
      setSaving(false);
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const handleAssignUserRole = async (userId: string, roleSlug: string) => {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role: roleSlug }),
    });
    if (res.ok) {
      await loadData();
      await refreshSession();
      setStatusMsg("Role pengguna diperbarui");
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const handleUnlockUser = async (userId: string) => {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, unlock: true }),
    });
    if (res.ok) {
      await loadData();
      setStatusMsg("Kunci akun dibuka");
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const handleCreateUserInRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRole) return;
    setSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newUserName,
          email: newUserEmail,
          password: newUserPass,
          role: selectedRole.slug,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setNewUserName("");
        setNewUserEmail("");
        setNewUserPass("");
        await loadData();
        setStatusMsg(`Akun ditambahkan ke role ${selectedRole.name}`);
      } else {
        setErrorMsg(data.error ?? "Gagal membuat akun.");
      }
    } finally {
      setSaving(false);
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const selectedStats = selectedRole
    ? countActivePermissions(selectedRole.permissions)
    : { active: 0, total: 32, percent: 0 };

  const usersInSelectedRole = useMemo(
    () =>
      selectedRole
        ? users.filter((u) => u.role === selectedRole.slug)
        : [],
    [users, selectedRole]
  );

  const otherUsers = useMemo(
    () =>
      selectedRole
        ? users.filter((u) => u.role !== selectedRole.slug)
        : [],
    [users, selectedRole]
  );

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#16191e] tracking-tight">
              Role &amp; Permission
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kelola RBAC per menu: buat role baru, duplikat, hapus, dan
              checklist aksi tiap menu.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {saving && (
              <span className="px-2.5 py-1 rounded-md bg-orange-50 border border-orange-200 text-[11px] font-medium text-orange-700">
                Menyimpan...
              </span>
            )}
            {statusMsg && !saving && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-700">
                <Check className="w-3 h-3" />
                {statusMsg}
              </span>
            )}
            {errorMsg && (
              <span className="px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-medium text-rose-700">
                {errorMsg}
              </span>
            )}
          </div>
        </div>

        {/* Two-Column Role Manager Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: Daftar Peran */}
          <div className="lg:col-span-4 xl:col-span-3 bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                Daftar Peran
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={loadData}
                  disabled={loading}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${loading ? "animate-spin" : ""}`}
                  />
                  <span>SYNC</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#f18f38] hover:bg-[#d97724] text-white text-[11px] font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>PERAN BARU</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 max-h-[680px] overflow-y-auto pr-0.5">
              {roles.map((roleItem) => {
                const isSelected = selectedRole?.id === roleItem.id;
                const roleStats = countActivePermissions(roleItem.permissions);
                return (
                  <button
                    key={roleItem.id}
                    type="button"
                    onClick={() => setSelectedRoleId(roleItem.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                      isSelected
                        ? "bg-[#fff7ed] border-[#f18f38] shadow-2xs"
                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {roleItem.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[9px] font-bold uppercase tracking-wider text-slate-600 shrink-0">
                        {roleItem.scope}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-2 leading-snug">
                      {roleItem.description || "Peran kustom RBAC workshop."}
                    </p>
                    <div className="flex items-center gap-3 pt-1 text-[10px] font-medium text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {roleItem.userCount} user
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        {roleStats.active} izin
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Column: Selected Role Permissions & Users */}
          <div className="lg:col-span-8 xl:col-span-9 bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-4">
            {!selectedRole ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Memuat peran RBAC...
              </div>
            ) : (
              <>
                {/* Role Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">
                        {selectedRole.name}
                      </h3>
                      <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono font-semibold text-slate-600">
                        {selectedRole.slug}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {selectedRole.description ||
                        "Atur checklist izin akses tiap menu untuk role ini."}
                    </p>
                    <div className="flex items-center gap-3 pt-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-[11px] font-medium text-slate-600">
                        <ShieldCheck className="w-3 h-3 text-[#c96c1b]" />
                        {selectedStats.active} dari {selectedStats.total} izin
                        aktif
                      </span>
                      <div className="w-28 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-[#f18f38] transition-all duration-300"
                          style={{ width: `${selectedStats.percent}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono font-semibold text-slate-600">
                        {selectedStats.percent}%
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDuplicateRole}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>DUPLIKAT</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteRole}
                      disabled={selectedRole.isSystem}
                      title={
                        selectedRole.isSystem
                          ? "Role sistem bawaan tidak dapat dihapus"
                          : "Hapus role ini"
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>HAPUS</span>
                    </button>
                  </div>
                </div>

                {/* Tabs: Permissions | Users */}
                <div className="grid grid-cols-2 border border-slate-200 rounded-lg bg-slate-50 p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setActiveTab("permissions")}
                    className={`py-2 rounded-md flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      activeTab === "permissions"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Permissions</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("users")}
                    className={`py-2 rounded-md flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      activeTab === "users"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Users ({usersInSelectedRole.length})</span>
                  </button>
                </div>

                {activeTab === "permissions" ? (
                  <div className="space-y-3">
                    {/* Quick Preset Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handlePreset("full")}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-[#c96c1b]" />
                          <span>FULL AKSES</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePreset("view")}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-600" />
                          <span>HANYA LIHAT</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePreset("reset")}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                          <span>RESET SEMUA</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          VIEW
                        </span>
                        <select
                          value={viewFilter}
                          onChange={(e) =>
                            setViewFilter(e.target.value as "all" | "active")
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 outline-none"
                        >
                          <option value="all">Semua</option>
                          <option value="active">Aktif saja</option>
                        </select>
                      </div>
                    </div>

                    {/* Search + Group Filter + Preview Akses */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[200px]">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Cari menu, resource, atau URL..."
                          className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#f18f38]"
                        />
                      </div>

                      <select
                        value={groupFilter}
                        onChange={(e) => setGroupFilter(e.target.value)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 outline-none"
                      >
                        <option value="all">Semua menu</option>
                        {MENU_GROUPS.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => setShowPreviewModal(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>PREVIEW AKSES</span>
                      </button>
                    </div>

                    {/* Grouped Permission Matrix Tables */}
                    <div className="space-y-3">
                      {MENU_GROUPS.filter(
                        (g) => groupFilter === "all" || g.id === groupFilter
                      ).map((group) => {
                        const filteredItems = group.items.filter((item) => {
                          const perm = selectedRole.permissions[item.key];
                          if (
                            viewFilter === "active" &&
                            !perm.view &&
                            !perm.edit &&
                            !perm.delete &&
                            !perm.full
                          ) {
                            return false;
                          }
                          if (searchQuery.trim()) {
                            const q = searchQuery.toLowerCase();
                            return (
                              item.label.toLowerCase().includes(q) ||
                              item.resource.toLowerCase().includes(q) ||
                              item.href.toLowerCase().includes(q)
                            );
                          }
                          return true;
                        });

                        if (filteredItems.length === 0) return null;

                        const groupActive = filteredItems.reduce((acc, item) => {
                          const p = selectedRole.permissions[item.key];
                          return (
                            acc +
                            (p.view ? 1 : 0) +
                            (p.edit ? 1 : 0) +
                            (p.delete ? 1 : 0) +
                            (p.full ? 1 : 0)
                          );
                        }, 0);
                        const groupTotal = filteredItems.length * 4;
                        const isCollapsed = Boolean(collapsedGroups[group.id]);

                        return (
                          <div
                            key={group.id}
                            className="rounded-xl border border-slate-200 overflow-hidden"
                          >
                            {/* Group Accordion Header */}
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedGroups((prev) => ({
                                  ...prev,
                                  [group.id]: !prev[group.id],
                                }))
                              }
                              className="w-full px-4 py-2.5 bg-[#fff7ed] border-b border-slate-200 flex items-center justify-between text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5">
                                {isCollapsed ? (
                                  <ChevronDown className="w-4 h-4 text-slate-500" />
                                ) : (
                                  <ChevronUp className="w-4 h-4 text-slate-500" />
                                )}
                                <span className="p-1.5 rounded-md bg-white border border-slate-200 text-[#c96c1b]">
                                  <LayoutGrid className="w-3.5 h-3.5" />
                                </span>
                                <div>
                                  <div className="text-xs font-bold text-slate-900">
                                    {group.label}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {filteredItems.length} menu mengikuti urutan
                                    sidebar
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 text-[11px] font-mono">
                                <span className="text-slate-500">
                                  {groupActive}/{groupTotal}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-semibold text-slate-700">
                                  {isCollapsed ? "BUKA" : "TUTUP"}
                                </span>
                              </div>
                            </button>

                            {!isCollapsed && (
                              <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                    <tr>
                                      <th className="text-left px-4 py-2.5">
                                        MENU
                                      </th>
                                      <th className="text-center px-3 py-2.5">
                                        LIHAT
                                      </th>
                                      <th className="text-center px-3 py-2.5">
                                        UBAH
                                      </th>
                                      <th className="text-center px-3 py-2.5">
                                        HAPUS
                                      </th>
                                      <th className="text-center px-3 py-2.5">
                                        AKSES PENUH
                                      </th>
                                      <th className="text-center px-4 py-2.5">
                                        SCOPE DATA
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {filteredItems.map((item) => {
                                      const perm =
                                        selectedRole.permissions[item.key];
                                      return (
                                        <tr
                                          key={item.key}
                                          className="hover:bg-slate-50/70"
                                        >
                                          <td className="px-4 py-3">
                                            <div className="font-semibold text-slate-900">
                                              {item.label}
                                            </div>
                                            <div className="text-[11px] text-slate-400 font-mono">
                                              {item.resource}
                                            </div>
                                          </td>
                                          {(
                                            [
                                              "view",
                                              "edit",
                                              "delete",
                                              "full",
                                            ] as MenuAction[]
                                          ).map((act) => (
                                            <td
                                              key={act}
                                              className="text-center px-3 py-3"
                                            >
                                              <input
                                                type="checkbox"
                                                checked={perm[act]}
                                                onChange={() =>
                                                  handleToggleCell(
                                                    item.key,
                                                    act
                                                  )
                                                }
                                                aria-label={`${item.label} - ${act}`}
                                                className="w-4 h-4 rounded border-slate-300 accent-[#f18f38] cursor-pointer"
                                              />
                                            </td>
                                          ))}
                                          <td className="text-center px-4 py-3">
                                            <select
                                              value={perm.scope}
                                              onChange={(e) =>
                                                handleScopeChange(
                                                  item.key,
                                                  e.target.value
                                                )
                                              }
                                              aria-label={`Scope data ${item.label}`}
                                              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700 outline-none"
                                            >
                                              {SCOPE_OPTIONS.map((sc) => (
                                                <option key={sc} value={sc}>
                                                  {sc}
                                                </option>
                                              ))}
                                            </select>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  /* Users Tab */
                  <div className="space-y-4">
                    <form
                      onSubmit={handleCreateUserInRole}
                      className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs"
                    >
                      <input
                        type="text"
                        required
                        placeholder="Nama lengkap"
                        value={newUserName}
                        onChange={(e) => setNewUserName(e.target.value)}
                        className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
                      />
                      <input
                        type="email"
                        required
                        placeholder="Email akun"
                        value={newUserEmail}
                        onChange={(e) => setNewUserEmail(e.target.value)}
                        className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        placeholder="Password (min 6)"
                        value={newUserPass}
                        onChange={(e) => setNewUserPass(e.target.value)}
                        className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
                      />
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#f18f38] hover:bg-[#d97724] text-white font-semibold cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Tambah ke {selectedRole.name}</span>
                      </button>
                    </form>

                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden text-xs">
                      {usersInSelectedRole.length === 0 ? (
                        <div className="p-6 text-center text-slate-500">
                          Belum ada user pada role{" "}
                          <span className="font-semibold">
                            {selectedRole.name}
                          </span>
                          .
                        </div>
                      ) : (
                        usersInSelectedRole.map((u) => (
                          <div
                            key={u.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-white"
                          >
                            <div>
                              <div className="font-semibold text-slate-900 flex items-center gap-2">
                                <span>{u.name}</span>
                                {u.isLocked && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-mono font-bold">
                                    TERKUNCI (3/3)
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                {u.email}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {u.isLocked && (
                                <button
                                  type="button"
                                  onClick={() => handleUnlockUser(u.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-50 border border-amber-200 text-amber-700 font-semibold cursor-pointer"
                                >
                                  <Unlock className="w-3 h-3" />
                                  <span>Buka Kunci</span>
                                </button>
                              )}
                              <select
                                value={u.role}
                                onChange={(e) =>
                                  handleAssignUserRole(u.id, e.target.value)
                                }
                                className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 font-semibold text-slate-700"
                              >
                                {roles.map((r) => (
                                  <option key={r.slug} value={r.slug}>
                                    {r.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {otherUsers.length > 0 && (
                      <div className="space-y-2 pt-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Pindahkan User dari Role Lain
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {otherUsers.map((u) => (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() =>
                                handleAssignUserRole(u.id, selectedRole.slug)
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] text-slate-700 cursor-pointer"
                            >
                              <Plus className="w-3 h-3 text-[#c96c1b]" />
                              <span>{u.name}</span>
                              <span className="text-slate-400 font-mono">
                                ({u.role})
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Modal: + Peran Baru */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Buat Peran (Role) Baru
              </h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateRole} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Nama Peran
                </label>
                <input
                  type="text"
                  required
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="misal: Workshop Lead WS 1"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Deskripsi
                </label>
                <textarea
                  rows={2}
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Ringkasan tanggung jawab dan akses peran..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Scope Site
                </label>
                <select
                  value={newRoleScope}
                  onChange={(e) => setNewRoleScope(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
                >
                  <option value="SEMUA SITE">SEMUA SITE</option>
                  <option value="REPAIR WS 1">REPAIR WS 1</option>
                  <option value="REPAIR WS 2">REPAIR WS 2</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Template Izin Awal
                </label>
                <select
                  value={newRoleTemplate}
                  onChange={(e) =>
                    setNewRoleTemplate(
                      e.target.value as
                        | "viewer"
                        | "supervisor"
                        | "admin"
                        | "empty"
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
                >
                  <option value="viewer">Hanya Lihat (Viewer)</option>
                  <option value="supervisor">Operasional (Supervisor)</option>
                  <option value="admin">Full Akses (Admin)</option>
                  <option value="empty">Kosong (Atur Manual)</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#f18f38] hover:bg-[#d97724] text-white font-semibold cursor-pointer"
                >
                  Simpan Peran
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Preview Akses */}
      {showPreviewModal && selectedRole && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Preview Akses • {selectedRole.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Menu sidebar & izin efektif yang terlihat oleh pengguna
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
              {MENU_GROUPS.flatMap((g) => g.items).map((item) => {
                const perm = selectedRole.permissions[item.key];
                const actions = [
                  perm.view ? "Lihat" : null,
                  perm.edit ? "Ubah" : null,
                  perm.delete ? "Hapus" : null,
                ].filter(Boolean);
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 bg-slate-50"
                  >
                    <span className="font-semibold text-slate-800">
                      {item.label}
                    </span>
                    {actions.length > 0 ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono text-[11px]">
                        {actions.join(", ")} ({perm.scope})
                      </span>
                    ) : (
                      <span className="text-slate-400 font-mono text-[11px]">
                        Tersembunyi
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}

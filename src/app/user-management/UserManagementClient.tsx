"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Clock,
  Edit3,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
  X,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import { getBrowserTzOffsetMinutes } from "@/lib/date-utils";
import {
  createEmptyPermissionMap,
  createFullPermissionMap,
  createViewOnlyPermissionMap,
  getDefaultPermissionsForRole,
} from "@/lib/rbac-shared";

interface AuditLogRow {
  id: string;
  date: string;
  timestamp: string;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  target: string | null;
  detail: string | null;
  ipAddress: string | null;
  status: string;
}

interface ManagedUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  roleName: string;
  approved: boolean;
  failedAttempts: number;
  isLocked: boolean;
  lockedUntil: string | null;
  activeSessions: number;
  createdAt: string;
}

interface RoleOption {
  slug: string;
  name: string;
  scope: string;
}

export default function UserManagementClient() {
  const { user, loading: authLoading, canMenu, refreshSession } = useAuth();
  const canView = canMenu("user_management", "view");
  const canEdit = canMenu("user_management", "edit");
  const canDelete = canMenu("user_management", "delete");
  const canEditRoles = canMenu("role_permission", "edit");

  const [users, setUsers] = useState<ManagedUserRow[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "normal" | "locked"
  >("all");
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [auditStatusFilter, setAuditStatusFilter] = useState<
    "all" | "ok" | "warn" | "blocked"
  >("all");
  const [auditLoading, setAuditLoading] = useState(false);

  // Create Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createRole, setCreateRole] = useState("viewer");

  // Edit Modal
  const [editingUser, setEditingUser] = useState<ManagedUserRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("viewer");
  const [editPassword, setEditPassword] = useState("");

  // Create Role Modal
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRoleScope, setNewRoleScope] = useState("SEMUA SITE");
  const [newRoleTemplate, setNewRoleTemplate] = useState<
    "viewer" | "supervisor" | "admin" | "empty"
  >("viewer");

  const notify = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 2600);
  };

  const loadAuditLogs = useCallback(async (statusFilterVal = auditStatusFilter) => {
    setAuditLoading(true);
    try {
      const tzOffset = getBrowserTzOffsetMinutes();
      const res = await fetch(
        `/api/audit-logs?status=${encodeURIComponent(statusFilterVal)}&limit=30&tzOffset=${tzOffset}`,
        { cache: "no-store", credentials: "include" }
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.logs)) {
        setAuditLogs(data.logs);
      }
    } catch {
      // Keep existing logs
    } finally {
      setAuditLoading(false);
    }
  }, [auditStatusFilter]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/users", { cache: "no-store" });
      const data = await res.json();
      if (res.ok && data.ok) {
        setUsers(data.users ?? []);
        setRoles(data.roles ?? []);
        setCurrentUserId(data.currentUserId ?? null);
        setErrorMsg(null);
      } else {
        setErrorMsg(data.error ?? "Gagal memuat data pengguna.");
      }
    } catch {
      setErrorMsg("Gagal terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !user || !canView) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        loadData();
        loadAuditLogs(auditStatusFilter);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, canView, loadData, loadAuditLogs, auditStatusFilter]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter === "pending" && u.approved) return false;
      if (statusFilter === "locked" && !u.isLocked) return false;
      if (statusFilter === "normal" && (u.isLocked || !u.approved)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.roleName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [users, roleFilter, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    const total = users.length;
    const pending = users.filter((u) => !u.approved).length;
    const locked = users.filter((u) => u.isLocked).length;
    const totalSessions = users.reduce((acc, u) => acc + u.activeSessions, 0);
    const activeRoles = new Set(users.map((u) => u.role)).size;
    return { total, pending, locked, totalSessions, activeRoles };
  }, [users]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: createName.trim(),
          email: createEmail.trim(),
          password: createPassword,
          role: createRole,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setShowCreateModal(false);
        setCreateName("");
        setCreateEmail("");
        setCreatePassword("");
        setCreateRole("viewer");
        await loadData();
        notify("Akun baru berhasil dibuat");
      } else {
        setErrorMsg(data.error ?? "Gagal membuat akun.");
      }
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (u: ManagedUserRow) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditRole(u.role);
    setEditPassword("");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: editingUser.id,
          name: editName.trim(),
          role: editRole,
          newPassword:
            editPassword.trim().length >= 6 ? editPassword : undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setEditingUser(null);
        await loadData();
        await refreshSession();
        notify("Data pengguna diperbarui");
      } else {
        setErrorMsg(data.error ?? "Gagal memperbarui pengguna.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleQuickRole = async (userId: string, nextRole: string) => {
    const prevUsers = users;
    const nextRoleName =
      roles.find((r) => r.slug === nextRole)?.name ?? nextRole;

    // Optimistic UI update so <select> reflects the new role immediately
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId ? { ...u, role: nextRole, roleName: nextRoleName } : u
      )
    );
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role: nextRole }),
      });
      if (res.ok) {
        await Promise.all([loadData(), refreshSession()]);
        notify("Role pengguna diperbarui");
      } else {
        setUsers(prevUsers);
        const data = await res.json().catch(() => null);
        setErrorMsg(data?.error ?? "Gagal mengubah role pengguna.");
      }
    } catch {
      setUsers(prevUsers);
      setErrorMsg("Gagal terhubung ke server.");
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (userId: string, email: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, approved: true }),
      });
      if (res.ok) {
        await loadData();
        notify(`Akun ${email} disetujui`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleUnlock = async (userId: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, unlock: true }),
      });
      if (res.ok) {
        await loadData();
        notify("Kunci login (3x) berhasil dibuka");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeSessions = async (userId: string, email: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, revokeSessions: true }),
      });
      if (res.ok) {
        await loadData();
        await refreshSession();
        notify(`Semua sesi ${email} dicabut`);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async (u: ManagedUserRow) => {
    if (u.id === currentUserId) return;
    if (!window.confirm(`Hapus akun ${u.name} (${u.email})?`)) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/users?id=${encodeURIComponent(u.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        await loadData();
        notify(`Akun ${u.email} dihapus`);
      } else {
        setErrorMsg(data.error ?? "Gagal menghapus akun.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setSaving(true);
    setErrorMsg(null);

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
        setShowRoleModal(false);
        setNewRoleName("");
        setNewRoleDesc("");
        setCreateRole(data.role.slug);
        await loadData();
        notify(`Role "${data.role.name}" berhasil ditambahkan`);
      } else {
        setErrorMsg(data.error ?? "Gagal menambahkan role baru.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Header */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em]">
              User Management
            </h2>
            <p className="text-xs text-[#737373] mt-0.5">
              Akun pengguna, role RBAC, batas login 3x, dan sesi aktif
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {statusMsg && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
                <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                {statusMsg}
              </span>
            )}
            <Link
              href="/role-permission"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-black/[0.08] bg-white hover:bg-[#f4f4f5] text-xs font-medium text-[#525252] transition-colors duration-150"
            >
              <ShieldCheck
                className="w-3.5 h-3.5 text-[#c26213]"
                strokeWidth={1.5}
              />
              <span>Role &amp; Permission</span>
            </Link>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-black/[0.08] bg-white hover:bg-[#f4f4f5] text-xs font-medium text-[#525252] transition-colors duration-150 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
                strokeWidth={1.5}
              />
              <span>Refresh</span>
            </button>
            {canEditRoles && (
              <button
                type="button"
                onClick={() => setShowRoleModal(true)}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-black/[0.08] bg-[#fafafa] hover:bg-[#f4f4f5] text-[#171717] text-xs font-medium transition-colors duration-150 cursor-pointer"
              >
                <Plus
                  className="w-3.5 h-3.5 text-[#c26213]"
                  strokeWidth={1.5}
                />
                <span>Tambah Role</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-[#171717] hover:bg-[#262626] text-white text-xs font-medium transition-colors duration-150 cursor-pointer"
              >
                <Plus
                  className="w-3.5 h-3.5 text-[#f18f38]"
                  strokeWidth={1.5}
                />
                <span>Tambah User</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="bg-white rounded-lg border border-black/[0.08] p-3.5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-[#737373]">
                Total akun
              </div>
              <div className="text-xl font-medium text-[#171717] mt-0.5 tabular-nums">
                {stats.total}
              </div>
            </div>
            <span className="p-2 rounded-md bg-[#f4f4f5] text-[#525252]">
              <Users className="w-4 h-4" strokeWidth={1.5} />
            </span>
          </div>

          <div className="bg-white rounded-lg border border-black/[0.08] p-3.5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-[#737373]">
                Menunggu approve
              </div>
              <div
                className={`text-xl font-medium mt-0.5 tabular-nums ${
                  stats.pending > 0 ? "text-amber-700" : "text-[#171717]"
                }`}
              >
                {stats.pending}
              </div>
            </div>
            <span
              className={`p-2 rounded-md ${
                stats.pending > 0
                  ? "bg-amber-50 text-amber-700"
                  : "bg-[#f4f4f5] text-[#737373]"
              }`}
            >
              <Clock className="w-4 h-4" strokeWidth={1.5} />
            </span>
          </div>

          <div className="bg-white rounded-lg border border-black/[0.08] p-3.5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-[#737373]">
                Role terpakai
              </div>
              <div className="text-xl font-medium text-[#171717] mt-0.5 tabular-nums">
                {stats.activeRoles}
              </div>
            </div>
            <span className="p-2 rounded-md bg-[#f4f4f5] text-[#525252]">
              <Shield className="w-4 h-4" strokeWidth={1.5} />
            </span>
          </div>

          <div className="bg-white rounded-lg border border-black/[0.08] p-3.5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-[#737373]">
                Terkunci (3/3)
              </div>
              <div
                className={`text-xl font-medium mt-0.5 tabular-nums ${
                  stats.locked > 0 ? "text-rose-600" : "text-[#171717]"
                }`}
              >
                {stats.locked}
              </div>
            </div>
            <span
              className={`p-2 rounded-md ${
                stats.locked > 0
                  ? "bg-rose-50 text-rose-600"
                  : "bg-[#f4f4f5] text-[#737373]"
              }`}
            >
              <Lock className="w-4 h-4" strokeWidth={1.5} />
            </span>
          </div>

          <div className="bg-white rounded-lg border border-black/[0.08] p-3.5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-[#737373]">
                Sesi aktif
              </div>
              <div className="text-xl font-medium text-emerald-700 mt-0.5 tabular-nums">
                {stats.totalSessions}
              </div>
            </div>
            <span className="p-2 rounded-md bg-emerald-50 text-emerald-700">
              <KeyRound className="w-4 h-4" strokeWidth={1.5} />
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Filter Bar & Users Table */}
        <div className="bg-white rounded-lg border border-black/[0.08] overflow-hidden">
          <div className="p-3.5 border-b border-black/[0.06] flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2"
                strokeWidth={1.5}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, email, atau role..."
                className="w-full h-9 pl-8 pr-3 rounded-md border border-black/[0.10] text-xs outline-none focus:border-[#f18f38]"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-9 px-3 rounded-md border border-black/[0.10] bg-white text-xs font-medium text-[#525252] outline-none"
            >
              <option value="all">Semua Role</option>
              {roles.map((r) => (
                <option key={r.slug} value={r.slug}>
                  {r.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as "all" | "pending" | "normal" | "locked"
                )
              }
              className="h-9 px-3 rounded-md border border-black/[0.10] bg-white text-xs font-medium text-[#525252] outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="pending">Menunggu Approve</option>
              <option value="normal">Normal</option>
              <option value="locked">Terkunci (3/3)</option>
            </select>
          </div>

          <div className="overflow-x-auto w-full">
            <table className="w-full text-xs">
              <thead className="bg-[#fafafa] border-b border-black/[0.06] text-xs font-medium text-[#737373]">
                <tr>
                  <th className="text-left px-3 py-2.5 font-medium whitespace-nowrap">
                    Pengguna
                  </th>
                  <th className="text-left px-3 py-2.5 font-medium whitespace-nowrap">
                    Role (RBAC)
                  </th>
                  <th className="text-left px-3 py-2.5 font-medium whitespace-nowrap">
                    Status login
                  </th>
                  <th className="text-center px-3 py-2.5 font-medium whitespace-nowrap">
                    Sesi aktif
                  </th>
                  <th className="text-right px-3 py-2.5 font-medium whitespace-nowrap">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-8 text-center text-[#737373]"
                    >
                      {loading
                        ? "Memuat daftar pengguna..."
                        : "Tidak ada pengguna yang cocok dengan filter"}
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelf = u.id === currentUserId;
                    const initials = u.name
                      .split(" ")
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase();

                    return (
                      <tr key={u.id} className="hover:bg-[#fafafa]">
                        <td className="px-3 py-2.5 min-w-[180px] max-w-[260px]">
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-full bg-[#171717] text-white font-medium text-[11px] flex items-center justify-center shrink-0">
                              {initials || "U"}
                            </span>
                            <div className="min-w-0">
                              <div className="font-medium text-[#171717] flex items-center gap-1.5">
                                <span className="truncate">{u.name}</span>
                                {isSelf && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#fff7ed] border border-[#f18f38]/30 text-[#c26213] text-[10px] font-medium shrink-0 whitespace-nowrap">
                                    Anda
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#737373] font-mono truncate">
                                {u.email}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {canEdit ? (
                            <select
                              value={u.role}
                              disabled={saving}
                              onChange={(e) =>
                                handleQuickRole(u.id, e.target.value)
                              }
                              aria-label={`Ubah role ${u.email}`}
                              className="h-8 px-2 rounded-md border border-black/[0.08] bg-[#fafafa] font-medium text-[#171717] cursor-pointer outline-none focus:border-[#f18f38]"
                            >
                              {roles.map((r) => (
                                <option key={r.slug} value={r.slug}>
                                  {r.name}
                                </option>
                              ))}
                              {!roles.some((r) => r.slug === u.role) && (
                                <option value={u.role}>{u.roleName}</option>
                              )}
                            </select>
                          ) : (
                            <span className="inline-block whitespace-nowrap px-2 py-0.5 rounded bg-[#f4f4f5] border border-black/[0.08] font-medium text-[#525252]">
                              {u.roleName}
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {!u.approved ? (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                              <Clock className="w-3 h-3 shrink-0" strokeWidth={1.5} />
                              Menunggu approve
                            </span>
                          ) : u.isLocked ? (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 font-mono text-[11px] font-medium tabular-nums">
                              <Lock className="w-3 h-3 shrink-0" strokeWidth={1.5} />
                              Terkunci (3/3)
                            </span>
                          ) : u.failedAttempts > 0 ? (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-mono text-[11px] font-medium tabular-nums">
                              Gagal {u.failedAttempts}/3
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-medium">
                              Normal
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          <span className="inline-block whitespace-nowrap px-2 py-0.5 rounded bg-[#f4f4f5] border border-black/[0.08] font-mono text-[11px] font-medium text-[#525252] tabular-nums">
                            {u.activeSessions} sesi
                          </span>
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                            {canEdit && !u.approved && (
                              <button
                                type="button"
                                onClick={() => handleApprove(u.id, u.email)}
                                disabled={saving}
                                title="Setujui akun agar dapat login"
                                className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-medium transition-colors duration-150 cursor-pointer"
                              >
                                <Check className="w-3 h-3 shrink-0" strokeWidth={1.5} />
                                <span>Setujui</span>
                              </button>
                            )}
                            {canEdit && u.isLocked && (
                              <button
                                type="button"
                                onClick={() => handleUnlock(u.id)}
                                title="Buka kunci login 3x"
                                className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 rounded-md border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 font-medium transition-colors duration-150 cursor-pointer"
                              >
                                <Unlock className="w-3 h-3 shrink-0" strokeWidth={1.5} />
                                <span>Buka</span>
                              </button>
                            )}
                            {canEdit && u.activeSessions > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleRevokeSessions(u.id, u.email)
                                }
                                title="Cabut semua sesi aktif user ini"
                                className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-1 rounded-md border border-black/[0.08] bg-white hover:bg-[#f4f4f5] text-[#525252] font-medium transition-colors duration-150 cursor-pointer"
                              >
                                <LogOut className="w-3 h-3 shrink-0" strokeWidth={1.5} />
                                <span>Cabut Sesi</span>
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(u)}
                                title="Edit user / reset password"
                                className="p-1.5 rounded-md border border-black/[0.08] bg-white hover:bg-[#f4f4f5] text-[#525252] transition-colors duration-150 cursor-pointer shrink-0"
                              >
                                <Edit3 className="w-3.5 h-3.5" strokeWidth={1.5} />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => handleDeleteUser(u)}
                                title={
                                  isSelf
                                    ? "Tidak dapat menghapus akun sendiri"
                                    : "Hapus akun"
                                }
                                className="p-1.5 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Security & Audit Log Panel */}
        <div className="bg-white rounded-lg border border-black/[0.08] overflow-hidden">
          <div className="p-4 border-b border-black/[0.06] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#c26213]" strokeWidth={1.5} />
              <div>
                <h3 className="text-sm font-medium text-[#171717]">
                  Security &amp; Audit Log
                </h3>
                <p className="text-[11px] text-[#737373]">
                  Jejak aktivitas autentikasi, lockout 3x, perubahan role, zona, dan pengaturan sistem
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={auditStatusFilter}
                onChange={(e) =>
                  setAuditStatusFilter(
                    e.target.value as "all" | "ok" | "warn" | "blocked"
                  )
                }
                aria-label="Filter status audit log"
                className="h-8 px-2.5 rounded-md border border-black/[0.10] bg-white text-xs font-medium text-[#525252] outline-none"
              >
                <option value="all">Semua Kejadian</option>
                <option value="ok">Sukses / Normal</option>
                <option value="warn">Peringatan</option>
                <option value="blocked">Diblokir / Lockout</option>
              </select>
              <button
                type="button"
                onClick={() => loadAuditLogs(auditStatusFilter)}
                disabled={auditLoading}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-black/[0.08] bg-white hover:bg-[#f4f4f5] text-xs font-medium text-[#525252] cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${auditLoading ? "animate-spin" : ""}`}
                  strokeWidth={1.5}
                />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto w-full">
            <table className="w-full text-xs">
              <thead className="bg-[#fafafa] border-b border-black/[0.06] text-[#737373]">
                <tr>
                  <th className="text-left px-3 py-2 font-medium whitespace-nowrap">
                    Waktu
                  </th>
                  <th className="text-left px-3 py-2 font-medium whitespace-nowrap">
                    Aktor
                  </th>
                  <th className="text-left px-3 py-2 font-medium whitespace-nowrap">
                    Aksi
                  </th>
                  <th className="text-left px-3 py-2 font-medium whitespace-nowrap">
                    Status
                  </th>
                  <th className="text-left px-3 py-2 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-6 text-center text-[#737373]"
                    >
                      {auditLoading
                        ? "Memuat audit log..."
                        : "Belum ada catatan audit keamanan pada filter ini."}
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#fafafa]">
                      <td className="px-3 py-2 font-mono text-[11px] text-[#737373] whitespace-nowrap tabular-nums">
                        {log.date} {log.timestamp}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="font-mono text-[11px] text-[#171717]">
                          {log.actorEmail ?? "system"}
                        </span>
                        {log.actorRole && (
                          <span className="ml-1.5 text-[10px] font-mono text-[#737373]">
                            ({log.actorRole})
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] font-medium text-[#171717] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={`inline-block whitespace-nowrap px-2 py-0.5 rounded text-[10px] font-medium border ${
                            log.status === "blocked"
                              ? "bg-rose-50 border-rose-200 text-rose-700"
                              : log.status === "warn"
                              ? "bg-amber-50 border-amber-200 text-amber-800"
                              : "bg-emerald-50 border-emerald-200 text-emerald-700"
                          }`}
                        >
                          {log.status === "blocked"
                            ? "Blocked"
                            : log.status === "warn"
                            ? "Warning"
                            : "OK"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[#525252] min-w-[220px]">
                        {log.target ? (
                          <span className="font-mono text-[11px] text-[#171717] mr-1.5">
                            [{log.target}]
                          </span>
                        ) : null}
                        <span>{log.detail ?? "-"}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal: Tambah User */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-black/[0.10] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[#171717]">
                Tambah akun pengguna baru
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-md text-[#737373] hover:text-[#171717] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Nama lengkap
                </label>
                <input
                  type="text"
                  required
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Nama pengguna"
                  className="w-full h-9 px-3 rounded-md border border-black/[0.10] outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="nama@email.com"
                  className="w-full h-9 px-3 rounded-md border border-black/[0.10] outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full h-9 px-3 rounded-md border border-black/[0.10] outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Role (RBAC)
                </label>
                <select
                  value={createRole}
                  onChange={(e) => setCreateRole(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-black/[0.10] bg-white outline-none focus:border-[#f18f38]"
                >
                  {roles.map((r) => (
                    <option key={r.slug} value={r.slug}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="h-9 px-3 rounded-md border border-black/[0.08] text-[#525252] font-medium hover:bg-[#f4f4f5] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-md bg-[#171717] hover:bg-[#262626] text-white font-medium cursor-pointer"
                >
                  Simpan Akun
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit User */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-black/[0.10] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-medium text-[#171717]">
                  Edit pengguna
                </h3>
                <p className="text-[11px] font-mono text-[#737373]">
                  {editingUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 rounded-md text-[#737373] hover:text-[#171717] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Nama lengkap
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-black/[0.10] outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Role (RBAC)
                </label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  className="w-full h-9 px-3 rounded-md border border-black/[0.10] bg-white outline-none focus:border-[#f18f38]"
                >
                  {roles.map((r) => (
                    <option key={r.slug} value={r.slug}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Reset password (opsional)
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Kosongkan jika tidak ingin mengubah password"
                  className="w-full h-9 px-3 rounded-md border border-black/[0.10] outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="h-9 px-3 rounded-md border border-black/[0.08] text-[#525252] font-medium hover:bg-[#f4f4f5] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-md bg-[#171717] hover:bg-[#262626] text-white font-medium cursor-pointer"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Tambah Role Baru */}
      {showRoleModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg bg-white border border-black/[0.10] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-[#171717]">
                Tambah role baru (RBAC)
              </h3>
              <button
                type="button"
                onClick={() => setShowRoleModal(false)}
                className="p-1 rounded-md text-[#737373] hover:text-[#171717] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
            <form onSubmit={handleCreateRole} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Nama role
                </label>
                <input
                  type="text"
                  required
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="misal: Teknisi WS 1"
                  className="w-full h-9 px-3 rounded-md border border-black/[0.10] outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium text-[#525252] block">
                  Deskripsi
                </label>
                <textarea
                  rows={2}
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Ringkasan hak akses dan tugas role ini..."
                  className="w-full px-3 py-2 rounded-md border border-black/[0.10] outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-[#525252] block">
                    Scope site
                  </label>
                  <select
                    value={newRoleScope}
                    onChange={(e) => setNewRoleScope(e.target.value)}
                    className="w-full h-9 px-3 rounded-md border border-black/[0.10] bg-white outline-none focus:border-[#f18f38]"
                  >
                    <option value="SEMUA SITE">SEMUA SITE</option>
                    <option value="REPAIR WS 1">REPAIR WS 1</option>
                    <option value="REPAIR WS 2">REPAIR WS 2</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-[#525252] block">
                    Template izin awal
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
                    className="w-full h-9 px-3 rounded-md border border-black/[0.10] bg-white outline-none focus:border-[#f18f38]"
                  >
                    <option value="viewer">Hanya Lihat (Viewer)</option>
                    <option value="supervisor">Operasional (Supervisor)</option>
                    <option value="admin">Full Akses (Admin)</option>
                    <option value="empty">Kosong</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRoleModal(false)}
                  className="h-9 px-3 rounded-md border border-black/[0.08] text-[#525252] font-medium hover:bg-[#f4f4f5] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-md bg-[#171717] hover:bg-[#262626] text-white font-medium cursor-pointer"
                >
                  Simpan Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}

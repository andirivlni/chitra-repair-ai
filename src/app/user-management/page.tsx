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
import {
  createEmptyPermissionMap,
  createFullPermissionMap,
  createViewOnlyPermissionMap,
  getDefaultPermissionsForRole,
} from "@/lib/rbac-shared";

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

export default function UserManagementPage() {
  const { canMenu, refreshSession } = useAuth();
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
    loadData();
  }, [loadData]);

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
          newPassword: editPassword.trim().length >= 6 ? editPassword : undefined,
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

  const handleQuickRole = async (userId: string, role: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role }),
      });
      if (res.ok) {
        await loadData();
        await refreshSession();
        notify("Role pengguna diperbarui");
      }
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
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#16191e] tracking-tight">
              User Management
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kelola akun pengguna, role RBAC, status batas login 3x, dan cabut
              sesi aktif secara real-time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {statusMsg && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
                <Check className="w-3.5 h-3.5" />
                {statusMsg}
              </span>
            )}
            <Link
              href="/role-permission"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#c96c1b]" />
              <span>Role &amp; Permission</span>
            </Link>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>
            {canEditRoles && (
              <button
                type="button"
                onClick={() => setShowRoleModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#f18f38]/40 bg-[#fff7ed] hover:bg-orange-100/70 text-[#c96c1b] text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Role</span>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#f18f38] hover:bg-[#d97724] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah User</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Akun
              </div>
              <div className="text-xl font-bold text-[#16191e] mt-0.5 tabular-nums">
                {stats.total}
              </div>
            </div>
            <span className="p-2 rounded-lg bg-[#fff7ed] border border-[#f18f38]/20 text-[#c96c1b]">
              <Users className="w-4 h-4" />
            </span>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Menunggu Approve
              </div>
              <div
                className={`text-xl font-bold mt-0.5 tabular-nums ${
                  stats.pending > 0 ? "text-amber-600" : "text-[#16191e]"
                }`}
              >
                {stats.pending}
              </div>
            </div>
            <span
              className={`p-2 rounded-lg border ${
                stats.pending > 0
                  ? "bg-amber-50 border-amber-200 text-amber-600"
                  : "bg-slate-50 border-slate-200 text-slate-500"
              }`}
            >
              <Clock className="w-4 h-4" />
            </span>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Role Terpakai
              </div>
              <div className="text-xl font-bold text-[#16191e] mt-0.5 tabular-nums">
                {stats.activeRoles}
              </div>
            </div>
            <span className="p-2 rounded-lg bg-[#fff7ed] border border-[#f18f38]/20 text-[#c96c1b]">
              <Shield className="w-4 h-4" />
            </span>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Terkunci (3/3 Gagal)
              </div>
              <div
                className={`text-xl font-bold mt-0.5 tabular-nums ${
                  stats.locked > 0 ? "text-rose-600" : "text-[#16191e]"
                }`}
              >
                {stats.locked}
              </div>
            </div>
            <span
              className={`p-2 rounded-lg border ${
                stats.locked > 0
                  ? "bg-rose-50 border-rose-200 text-rose-600"
                  : "bg-slate-50 border-slate-200 text-slate-500"
              }`}
            >
              <Lock className="w-4 h-4" />
            </span>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs flex items-center justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Sesi Aktif (DB)
              </div>
              <div className="text-xl font-bold text-[#6fb43f] mt-0.5 tabular-nums">
                {stats.totalSessions}
              </div>
            </div>
            <span className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[#6fb43f]">
              <KeyRound className="w-4 h-4" />
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Filter Bar & Users Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, email, atau role..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs outline-none focus:border-[#f18f38]"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 outline-none"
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
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="pending">Menunggu Approve</option>
              <option value="normal">Normal</option>
              <option value="locked">Terkunci (3/3)</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="text-left px-4 py-3">Pengguna</th>
                  <th className="text-left px-4 py-3">Role (RBAC)</th>
                  <th className="text-left px-4 py-3">Status Login</th>
                  <th className="text-center px-4 py-3">Sesi Aktif</th>
                  <th className="text-right px-4 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      {loading
                        ? "Memuat daftar pengguna..."
                        : "Tidak ada pengguna yang cocok dengan filter."}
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
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-full bg-[#16191e] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                              {initials || "U"}
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                                <span className="truncate">{u.name}</span>
                                {isSelf && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#fff7ed] border border-[#f18f38]/30 text-[#c96c1b] text-[9px] font-bold uppercase">
                                    Anda
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono truncate">
                                {u.email}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          {canEdit ? (
                            <select
                              value={u.role}
                              disabled={saving}
                              onChange={(e) =>
                                handleQuickRole(u.id, e.target.value)
                              }
                              aria-label={`Ubah role ${u.email}`}
                              className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 font-semibold text-slate-800 cursor-pointer outline-none focus:border-[#f18f38]"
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
                            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-700">
                              {u.roleName}
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3">
                          {!u.approved ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-semibold">
                              <Clock className="w-3 h-3" />
                              Menunggu Approve
                            </span>
                          ) : u.isLocked ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 font-mono text-[11px] font-bold">
                              <Lock className="w-3 h-3" />
                              Terkunci (3/3)
                            </span>
                          ) : u.failedAttempts > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-700 font-mono text-[11px] font-semibold">
                              Gagal {u.failedAttempts}/3
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#4d8427] text-[11px] font-semibold">
                              Normal
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-center">
                          <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] font-semibold text-slate-700">
                            {u.activeSessions} sesi
                          </span>
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {canEdit && !u.approved && (
                              <button
                                type="button"
                                onClick={() => handleApprove(u.id, u.email)}
                                disabled={saving}
                                title="Setujui akun agar dapat login"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[#4d8427] font-semibold cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>Setujui</span>
                              </button>
                            )}
                            {canEdit && u.isLocked && (
                              <button
                                type="button"
                                onClick={() => handleUnlock(u.id)}
                                title="Buka kunci login 3x"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold cursor-pointer"
                              >
                                <Unlock className="w-3 h-3" />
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
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                              >
                                <LogOut className="w-3 h-3" />
                                <span>Cabut Sesi</span>
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(u)}
                                title="Edit user / reset password"
                                className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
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
                                className="p-1.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
      </div>

      {/* Modal: Tambah User */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#16191e]">
                Tambah Akun Pengguna Baru
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Nama pengguna"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="nama@chitraparatama.co.id"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Role (RBAC)
                </label>
                <select
                  value={createRole}
                  onChange={(e) => setCreateRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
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
                  className="px-3 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#f18f38] hover:bg-[#d97724] text-white font-semibold cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#16191e]">
                  Edit Pengguna
                </h3>
                <p className="text-[11px] font-mono text-slate-500">
                  {editingUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Role (RBAC)
                </label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
                >
                  {roles.map((r) => (
                    <option key={r.slug} value={r.slug}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Reset Password (opsional)
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Kosongkan jika tidak ingin mengubah password"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#f18f38] hover:bg-[#d97724] text-white font-semibold cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#16191e]">
                Tambah Role Baru (RBAC)
              </h3>
              <button
                type="button"
                onClick={() => setShowRoleModal(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateRole} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 block">
                  Nama Role
                </label>
                <input
                  type="text"
                  required
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="misal: Teknisi WS 1"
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
                  placeholder="Ringkasan hak akses dan tugas role ini..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-[#f18f38]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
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
                    <option value="empty">Kosong</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRoleModal(false)}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#f18f38] hover:bg-[#d97724] text-white font-semibold cursor-pointer"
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

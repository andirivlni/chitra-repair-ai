"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  RotateCcw,
  Settings,
  Shield,
  ShieldCheck,
  Unlock,
  UserPlus,
  Users,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import { getRoleLabel, UserRole } from "@/lib/rbac-shared";

interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  failedAttempts: number;
  isLocked: boolean;
  lockedUntil: string | null;
}

export default function PengaturanPage() {
  const { can } = useAuth();
  const { settings, updateSettings, resetDemoData } = useWorkshop();

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [roleOptions, setRoleOptions] = useState<
    Array<{ slug: string; name: string }>
  >([
    { slug: "admin", name: "Admin" },
    { slug: "supervisor", name: "Supervisor" },
    { slug: "viewer", name: "Viewer" },
  ]);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("viewer");
  const [creating, setCreating] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!can("users:manage")) return;
    try {
      const [res, rolesRes] = await Promise.all([
        fetch("/api/users", { cache: "no-store" }),
        fetch("/api/roles", { cache: "no-store" }),
      ]);
      const data = await res.json();
      if (res.ok && data.ok) {
        setUsers(data.users);
        setUsersError(null);
      } else {
        setUsersError(data.error ?? "Gagal memuat daftar akun.");
      }
      if (rolesRes.ok) {
        const rData = await rolesRes.json();
        if (rData.ok && Array.isArray(rData.roles)) {
          setRoleOptions(
            rData.roles.map((r: { slug: string; name: string }) => ({
              slug: r.slug,
              name: r.name,
            }))
          );
        }
      }
    } catch {
      setUsersError("Gagal memuat daftar akun.");
    }
  }, [can]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setUsersError(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          email: newEmail,
          password: newPassword,
          role: newRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setUsersError(data.error ?? "Gagal membuat akun.");
        return;
      }
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("viewer");
      await loadUsers();
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role }),
    });
    if (res.ok) {
      await loadUsers();
    }
  };

  const handleUnlock = async (userId: string) => {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, unlock: true }),
    });
    if (res.ok) {
      await loadUsers();
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-4 max-w-4xl">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-xs flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Pengaturan Dashboard & Sumber Data
            </h2>
            <p className="text-xs text-slate-500">
              Atur identitas workshop, jadwal shift, dan mode integrasi Afi
              Vision.
            </p>
          </div>
          <button
            type="button"
            onClick={resetDemoData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Konfigurasi
          </button>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-xs space-y-4 text-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Settings className="w-4 h-4 text-slate-600" />
            <span>Konfigurasi Umum</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 block">
                Nama Perusahaan
              </label>
              <input
                type="text"
                value={settings.companyName}
                onChange={(e) =>
                  updateSettings({ companyName: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-[#f18f38]"
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700 block">
                Nama Workshop
              </label>
              <input
                type="text"
                value={settings.workshopName}
                onChange={(e) =>
                  updateSettings({ workshopName: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:border-[#f18f38]"
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            <label className="font-semibold text-slate-700 block">
              Mode Sumber Data
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => updateSettings({ dataMode: "simulation" })}
                className={`p-3 rounded-xl border text-left cursor-pointer ${
                  settings.dataMode === "simulation"
                    ? "border-[#f18f38] bg-orange-50/50"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="font-bold text-slate-900">
                  Local Vision (mod2.pt)
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Deteksi langsung menggunakan model YOLO mod2.pt pada stream
                  CCTV workshop.
                </div>
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ dataMode: "afi_vision" })}
                className={`p-3 rounded-xl border text-left cursor-pointer ${
                  settings.dataMode === "afi_vision"
                    ? "border-emerald-500 bg-emerald-50/50"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="font-bold text-slate-900">
                  Afi Vision Live API
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Menerima event real-time dari workflow Afi Vision ke{" "}
                  <code>/api/events</code>.
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Admin-Only RBAC & Account Manager */}
        {can("users:manage") && (
          <div className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-xs space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Shield className="w-4 h-4 text-[#c96c1b]" />
                <span>Manajemen Akun & RBAC</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-slate-500">
                  Maks. 3x gagal login → Lock 15 menit
                </span>
                <Link
                  href="/role-permission"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#f18f38] hover:bg-[#d97724] text-white text-[11px] font-semibold"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Matrix Role & Permission</span>
                </Link>
              </div>
            </div>

            {usersError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                {usersError}
              </div>
            )}

            <form
              onSubmit={handleCreateUser}
              className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200"
            >
              <input
                type="text"
                required
                placeholder="Nama lengkap"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
              />
              <input
                type="email"
                required
                placeholder="Email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min 6)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white outline-none focus:border-[#f18f38]"
              >
                {roleOptions.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    {r.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#f18f38] hover:bg-[#d97724] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{creating ? "Menyimpan..." : "Tambah Akun"}</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-white"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      <span>{u.name}</span>
                      {u.isLocked ? (
                        <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-mono text-[10px] font-bold">
                          TERKUNCI (3/3 GAGAL)
                        </span>
                      ) : u.failedAttempts > 0 ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 font-mono text-[10px]">
                          Gagal: {u.failedAttempts}/3
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {u.email}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {u.isLocked && (
                      <button
                        type="button"
                        onClick={() => handleUnlock(u.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 font-semibold cursor-pointer"
                      >
                        <Unlock className="w-3 h-3" />
                        <span>Buka Kunci</span>
                      </button>
                    )}
                    <select
                      value={u.role}
                      onChange={(e) =>
                        handleRoleChange(u.id, e.target.value as UserRole)
                      }
                      aria-label={`Role untuk ${u.email}`}
                      className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 font-semibold text-slate-700 cursor-pointer"
                    >
                      {roleOptions.map((r) => (
                        <option key={r.slug} value={r.slug}>
                          {r.name}
                        </option>
                      ))}
                      {!roleOptions.some((r) => r.slug === u.role) && (
                        <option value={u.role}>{getRoleLabel(u.role)}</option>
                      )}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}

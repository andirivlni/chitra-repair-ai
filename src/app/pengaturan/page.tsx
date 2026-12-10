"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Camera,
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
  const { settings, updateSettings, cameras, updateCamera, resetDemoData } =
    useWorkshop();
  const canManageCameras = can("settings:manage") || can("cv:configure");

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
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        loadUsers();
      }
    });
    return () => {
      cancelled = true;
    };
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
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em]">
              Pengaturan Dashboard & Sumber Data
            </h2>
            <p className="text-xs text-[#737373] mt-0.5">
              Identitas workshop, jadwal shift, dan mode integrasi Afi Vision
            </p>
          </div>
          <button
            type="button"
            onClick={resetDemoData}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-black/[0.08] text-[#525252] hover:bg-[#f4f4f5] transition-colors duration-150 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
            Reset Konfigurasi
          </button>
        </div>

        <div className="bg-white rounded-lg border border-black/[0.08] p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
            <Settings className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
            <span>Konfigurasi Umum</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="font-medium text-[#525252] block">
                Nama Perusahaan
              </label>
              <input
                type="text"
                value={settings.companyName}
                onChange={(e) =>
                  updateSettings({ companyName: e.target.value })
                }
                className="w-full h-9 px-3 rounded-md border border-black/[0.10] text-[#171717] outline-none focus:border-[#f18f38] transition-colors duration-150"
              />
            </div>

            <div className="space-y-1">
              <label className="font-medium text-[#525252] block">
                Nama Workshop
              </label>
              <input
                type="text"
                value={settings.workshopName}
                onChange={(e) =>
                  updateSettings({ workshopName: e.target.value })
                }
                className="w-full h-9 px-3 rounded-md border border-black/[0.10] text-[#171717] outline-none focus:border-[#f18f38] transition-colors duration-150"
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-black/[0.06]">
            <label className="font-medium text-[#525252] block">
              Mode Sumber Data
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => updateSettings({ dataMode: "simulation" })}
                className={`p-3 rounded-lg border text-left transition-colors duration-150 cursor-pointer ${
                  settings.dataMode === "simulation"
                    ? "border-[#f18f38] bg-[#fff7ed]"
                    : "border-black/[0.08] hover:bg-[#fafafa]"
                }`}
              >
                <div className="font-medium text-[#171717]">
                  Local Vision (mod2.pt)
                </div>
                <div className="text-[11px] text-[#737373] mt-0.5">
                  Deteksi langsung menggunakan model YOLO mod2.pt pada stream
                  CCTV workshop
                </div>
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ dataMode: "afi_vision" })}
                className={`p-3 rounded-lg border text-left transition-colors duration-150 cursor-pointer ${
                  settings.dataMode === "afi_vision"
                    ? "border-emerald-500 bg-emerald-50/50"
                    : "border-black/[0.08] hover:bg-[#fafafa]"
                }`}
              >
                <div className="font-medium text-[#171717]">
                  Afi Vision Live API
                </div>
                <div className="text-[11px] text-[#737373] mt-0.5">
                  Menerima event real-time dari workflow Afi Vision ke{" "}
                  <code className="font-mono">/api/events</code>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Camera Configuration (PostgreSQL) */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-5 space-y-3.5 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
              <Camera className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
              <span>Kamera & Sumber Stream (Database)</span>
            </div>
            <span className="text-[11px] font-mono text-[#737373] tabular-nums">
              {cameras.length} kamera
            </span>
          </div>

          <div className="divide-y divide-black/[0.06] border border-black/[0.08] rounded-md overflow-hidden">
            {cameras.map((cam) => (
              <div
                key={cam.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-white"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[#171717] flex items-center gap-2">
                    <span>{cam.name}</span>
                    <span className="font-mono text-[11px] text-[#737373]">
                      ({cam.id})
                    </span>
                  </div>
                  <div className="text-[11px] text-[#737373]">
                    {cam.location} · {cam.streamType}
                    {cam.streamUrl ? ` · ${cam.streamUrl}` : ""}
                  </div>
                </div>

                {canManageCameras && (
                  <div className="flex items-center gap-2">
                    <select
                      value={cam.status}
                      onChange={(e) =>
                        updateCamera(cam.id, {
                          status: e.target.value as "online" | "offline",
                        })
                      }
                      aria-label={`Status ${cam.name}`}
                      className="h-8 px-2.5 rounded-md border border-black/[0.08] bg-[#fafafa] font-medium text-[#525252] cursor-pointer"
                    >
                      <option value="online">Online</option>
                      <option value="offline">Offline</option>
                    </select>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Admin-Only RBAC & Account Manager */}
        {can("users:manage") && (
          <div className="bg-white rounded-lg border border-black/[0.08] p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
                <Shield className="w-4 h-4 text-[#c26213]" strokeWidth={1.5} />
                <span>Manajemen Akun & RBAC</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-[#737373] tabular-nums">
                  Maks. 3x gagal login → lock 15m
                </span>
                <Link
                  href="/role-permission"
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-[#171717] hover:bg-[#262626] text-white text-[11px] font-medium transition-colors duration-150"
                >
                  <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Matrix Role & Permission</span>
                </Link>
              </div>
            </div>

            {usersError && (
              <div className="p-2.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                {usersError}
              </div>
            )}

            <form
              onSubmit={handleCreateUser}
              className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 bg-[#fafafa] p-3 rounded-md border border-black/[0.08]"
            >
              <input
                type="text"
                required
                placeholder="Nama lengkap"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="h-8 px-2.5 rounded-md border border-black/[0.10] bg-white outline-none focus:border-[#f18f38]"
              />
              <input
                type="email"
                required
                placeholder="Email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="h-8 px-2.5 rounded-md border border-black/[0.10] bg-white outline-none focus:border-[#f18f38]"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min 6)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-8 px-2.5 rounded-md border border-black/[0.10] bg-white outline-none focus:border-[#f18f38]"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="h-8 px-2.5 rounded-md border border-black/[0.10] bg-white outline-none focus:border-[#f18f38]"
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
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md bg-[#171717] hover:bg-[#262626] text-white font-medium transition-colors duration-150 cursor-pointer disabled:opacity-50"
              >
                <UserPlus className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>{creating ? "Menyimpan..." : "Tambah Akun"}</span>
              </button>
            </form>

            <div className="divide-y divide-black/[0.06] border border-black/[0.08] rounded-md overflow-hidden">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-white"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#171717] flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-[#737373]" strokeWidth={1.5} />
                      <span>{u.name}</span>
                      {u.isLocked ? (
                        <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-mono text-[10px] font-medium">
                          Terkunci (3/3)
                        </span>
                      ) : u.failedAttempts > 0 ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-mono text-[10px]">
                          Gagal: {u.failedAttempts}/3
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-[#737373] font-mono">
                      {u.email}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {u.isLocked && (
                      <button
                        type="button"
                        onClick={() => handleUnlock(u.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-medium cursor-pointer"
                      >
                        <Unlock className="w-3 h-3" strokeWidth={1.5} />
                        <span>Buka Kunci</span>
                      </button>
                    )}
                    <select
                      value={u.role}
                      onChange={(e) =>
                        handleRoleChange(u.id, e.target.value as UserRole)
                      }
                      aria-label={`Role untuk ${u.email}`}
                      className="h-8 px-2.5 rounded-md border border-black/[0.08] bg-[#fafafa] font-medium text-[#525252] cursor-pointer"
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

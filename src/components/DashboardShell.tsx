"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Cpu,
  Eye,
  LayoutDashboard,
  Layers,
  Lock,
  LogOut,
  Menu,
  Settings,
  Shield,
  ShieldCheck,
  Users,
  Video,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import { getRoleLabel, MenuKey } from "@/lib/rbac-shared";

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  menuKey: MenuKey;
}> = [
  { href: "/", label: "Overview", icon: LayoutDashboard, menuKey: "overview" },
  { href: "/live-cctv", label: "Live CCTV", icon: Video, menuKey: "live_cctv" },
  { href: "/zona", label: "Zona Workshop", icon: Layers, menuKey: "zona" },
  { href: "/cv-config", label: "Vision Studio", icon: Eye, menuKey: "cv_config" },
  { href: "/laporan", label: "Laporan Aktivitas", icon: BarChart3, menuKey: "laporan" },
  { href: "/model-ai", label: "Model AI", icon: Cpu, menuKey: "model_ai" },
  { href: "/pengaturan", label: "Pengaturan", icon: Settings, menuKey: "pengaturan" },
  {
    href: "/user-management",
    label: "User Management",
    icon: Users,
    menuKey: "user_management",
  },
  {
    href: "/role-permission",
    label: "Role & Permission",
    icon: ShieldCheck,
    menuKey: "role_permission",
  },
];

export function DashboardShell({
  children,
  tvFit = false,
}: {
  children: React.ReactNode;
  tvFit?: boolean;
}) {
  const pathname = usePathname();
  const { user, role, loading: authLoading, canMenu, logout } = useAuth();
  const { settings } = useWorkshop();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentItem = NAV_ITEMS.find((item) => item.href === pathname);
  const currentNav = currentItem?.label ?? "Overview";
  const visibleNavItems = NAV_ITEMS.filter((item) =>
    canMenu(item.menuKey, "view")
  );
  const hasRouteAccess = currentItem
    ? canMenu(currentItem.menuKey, "view")
    : true;

  return (
    <div
      className={`flex bg-[#f1f5f9] text-slate-900 ${
        tvFit ? "min-h-screen lg:h-screen lg:overflow-hidden" : "min-h-screen"
      }`}
    >
      {/* Mobile overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Corporate Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-56 bg-[#0b1f3a] text-slate-200 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 border-r border-slate-800 shrink-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div>
          {/* Official Chitra Paratama Logo Block */}
          <div className="bg-white px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2">
              <img
                src="/chitra-logo.png"
                alt="PT Chitra Paratama - Total Tire Solution"
                className="h-10 w-auto object-contain"
              />
            </Link>
            <button
              type="button"
              className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* System Label */}
          <div className="px-4 pt-5 pb-2">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Repair AI Monitoring
            </div>
          </div>

          {/* Navigation */}
          <nav className="px-3 space-y-1">
            {visibleNavItems.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`relative flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] font-medium transition-all ${
                    active
                      ? "bg-[#0089b6]/20 text-white font-semibold"
                      : "text-slate-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[#6fb43f]" />
                  )}
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? "text-[#38bdf8]" : "text-slate-400"
                    }`}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Corporate Footer Authenticated User */}
        {user && (
          <div className="p-3.5 border-t border-white/10">
            <div className="rounded-lg bg-white/5 border border-white/10 p-2.5 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white truncate">
                  {user.name}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#0089b6]/25 border border-[#0089b6]/40 text-[10px] font-mono font-bold uppercase text-sky-300 shrink-0">
                  {getRoleLabel(role)}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {user.email}
              </div>
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-rose-950/60 hover:bg-rose-900/80 border border-rose-800/60 text-rose-200 text-[11px] font-semibold cursor-pointer transition-colors"
              >
                <LogOut className="w-3 h-3" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top Corporate Command Bar */}
        <header className="bg-white border-b border-slate-200 px-4 lg:px-5 py-2.5 sticky top-0 z-20 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#0089b6]">
                    {currentNav}
                  </span>
                  <span className="text-slate-300">/</span>
                  <h1 className="text-base sm:text-lg font-bold text-[#0b1f3a] tracking-tight">
                    Workshop Repair Productivity
                  </h1>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase border ${
                      settings.dataMode === "simulation"
                        ? "bg-slate-100 text-slate-600 border-slate-200"
                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                    }`}
                  >
                    {settings.dataMode === "simulation"
                      ? "MOD2.PT ENGINE"
                      : "AFI VISION LIVE"}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Operational AI Monitoring • {settings.companyName}
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main
          className={`flex-1 w-full mx-auto ${
            tvFit
              ? "p-3 lg:p-4 lg:min-h-0 lg:overflow-hidden"
              : "p-4 lg:p-6 max-w-[1600px]"
          }`}
        >
          {authLoading ? (
            <div className="rounded-lg bg-white border border-slate-200 p-8 text-center text-xs text-slate-500 font-mono">
              Memverifikasi sesi & hak akses RBAC...
            </div>
          ) : !hasRouteAccess ? (
            <div className="max-w-lg mx-auto mt-10 rounded-lg bg-white border border-rose-200 p-6 text-center space-y-3 shadow-xs">
              <div className="w-10 h-10 rounded-full bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900">
                  403 • Akses Ditolak (RBAC)
                </h2>
                <p className="text-xs text-slate-600">
                  Akun Anda memiliki role{" "}
                  <span className="font-mono font-bold text-slate-900 uppercase">
                    {getRoleLabel(role)}
                  </span>{" "}
                  dan tidak memiliki izin untuk membuka halaman{" "}
                  <span className="font-semibold">{currentNav}</span>.
                </p>
              </div>
              <div className="pt-1 flex items-center justify-center gap-2">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0089b6] hover:bg-[#00749b] text-white text-xs font-semibold"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Kembali ke Overview</span>
                </Link>
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}

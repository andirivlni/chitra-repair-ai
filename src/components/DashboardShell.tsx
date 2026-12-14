"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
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
import {
  getFirstAllowedRoute,
  getRoleLabel,
  MenuKey,
} from "@/lib/rbac-shared";

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  menuKey: MenuKey;
}> = [
  { href: "/", label: "Overview", icon: LayoutDashboard, menuKey: "overview" },
  { href: "/live-cctv", label: "Live CCTV", icon: Video, menuKey: "live_cctv" },
  { href: "/zona", label: "Zona Workshop", icon: Layers, menuKey: "zona" },
  { href: "/cv-config", label: "Vision & Model AI", icon: Eye, menuKey: "cv_config" },
  { href: "/laporan", label: "Laporan Aktivitas", icon: BarChart3, menuKey: "laporan" },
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
  const router = useRouter();
  const {
    user,
    role,
    permissions,
    loading: authLoading,
    canMenu,
    logout,
  } = useAuth();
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
  const fallbackRoute = getFirstAllowedRoute(permissions, role);
  const shouldRedirectToAllowed =
    !authLoading &&
    Boolean(user) &&
    !hasRouteAccess &&
    Boolean(fallbackRoute) &&
    fallbackRoute !== pathname;

  useEffect(() => {
    if (shouldRedirectToAllowed && fallbackRoute) {
      router.replace(fallbackRoute);
    }
  }, [shouldRedirectToAllowed, fallbackRoute, router]);

  return (
    <div
      className={`flex bg-[#fafafa] text-[#171717] print:block print:bg-white ${
        tvFit ? "min-h-screen lg:h-screen lg:overflow-hidden" : "min-h-screen"
      }`}
    >
      {/* Mobile overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar (240px Graphite) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-[#111113] text-[#a1a1a6] flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 border-r border-white/[0.08] shrink-0 print:hidden ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div>
          {/* RAYIP Brand Header */}
          <div className="h-14 px-4 bg-[#17181d] border-b border-white/[0.08] flex items-center justify-between">
            <Link href={fallbackRoute ?? "/"} className="flex items-center">
              <img
                src="/rayip-logo.png"
                alt="RAYIP"
                className="h-6 w-auto object-contain"
              />
            </Link>
            <button
              type="button"
              className="lg:hidden p-1.5 rounded-md text-[#a1a1a6] hover:bg-white/[0.06]"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup menu"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          {/* Section Label (24px above, 8px below per spacing scale) */}
          <div className="px-4 pt-6 pb-2">
            <div className="text-xs font-medium text-[#76767d]">
              Navigasi
            </div>
          </div>

          {/* Navigation (36px uniform rows, 4px gap, 16px icons) */}
          <nav className="px-3 space-y-1">
            {visibleNavItems.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={true}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`relative h-9 flex items-center gap-2.5 px-3 rounded-lg text-[13px] font-medium transition-colors duration-150 ${
                    active
                      ? "bg-[#202024] text-[#ededed] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                      : "text-[#a1a1a6] hover:bg-white/[0.04] hover:text-[#ededed]"
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r-full bg-[#f18f38]" />
                  )}
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? "text-[#f18f38]" : "text-[#76767d]"
                    }`}
                    strokeWidth={1.5}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Footer Authenticated User */}
        {user && (
          <div className="p-4 border-t border-white/[0.08]">
            <div className="rounded-lg bg-[#17171a] border border-white/[0.08] p-3 text-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#ededed] truncate">
                  {user.name}
                </span>
                <span className="text-[11px] font-mono text-[#cfb28a] shrink-0">
                  {getRoleLabel(role)}
                </span>
              </div>
              <div className="text-[11px] text-[#76767d] truncate">
                {user.email}
              </div>
              <button
                type="button"
                onClick={logout}
                className="w-full h-8 flex items-center justify-center gap-1.5 rounded-md bg-[#202024] hover:bg-[#2a2a2f] border border-white/[0.08] text-[#ededed] text-xs font-medium cursor-pointer transition-colors duration-150"
              >
                <LogOut className="w-3.5 h-3.5 text-[#a1a1a6]" strokeWidth={1.5} />
                <span>Logout</span>
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 print:block">
        {/* Top Bar (56px, hairline border) */}
        <header className="h-14 bg-white border-b border-black/[0.08] px-4 lg:px-6 flex items-center sticky top-0 z-20 shrink-0 print:hidden">
          <div className="flex items-center gap-3 w-full">
            <button
              type="button"
              className="lg:hidden h-8 w-8 flex items-center justify-center rounded-lg border border-black/10 text-[#525252] hover:bg-[#f4f4f5]"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu"
            >
              <Menu className="w-4 h-4" strokeWidth={1.5} />
            </button>
            <div className="flex items-center gap-2 text-sm">
              <span className="font-medium text-[#171717]">{currentNav}</span>
              <span className="text-[#d4d4d8]">/</span>
              <span className="text-[#737373]">
                {settings.workshopName}
              </span>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main
          className={`flex-1 w-full mx-auto print:px-7 print:py-6 print:max-w-none print:w-full ${
            tvFit
              ? "p-4 lg:min-h-0 lg:overflow-hidden"
              : "p-4 lg:p-6 max-w-[1440px]"
          }`}
        >
          {authLoading || !user || shouldRedirectToAllowed ? (
            <div className="rounded-xl bg-white border border-black/[0.08] p-8 text-center text-xs text-[#737373]">
              {shouldRedirectToAllowed
                ? "Mengalihkan ke halaman yang sesuai dengan akses Anda..."
                : "Memuat sesi..."}
            </div>
          ) : !hasRouteAccess ? (
            <div className="max-w-md mx-auto mt-10 rounded-xl bg-white border border-black/[0.08] p-6 text-center space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="w-9 h-9 rounded-lg bg-[#f4f4f5] border border-black/[0.08] text-[#525252] flex items-center justify-center mx-auto">
                <Lock className="w-4 h-4" strokeWidth={1.5} />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-medium text-[#171717]">
                  Akses dibatasi
                </h2>
                <p className="text-xs text-[#525252]">
                  Role <span className="font-medium text-[#171717]">{getRoleLabel(role)}</span> belum memiliki izin untuk mengakses halaman mana pun. Hubungi Admin untuk mengatur izin menu.
                </p>
              </div>
              {fallbackRoute && (
                <div className="pt-1 flex items-center justify-center">
                  <Link
                    href={fallbackRoute}
                    className="inline-flex h-8 items-center gap-1.5 px-3.5 rounded-lg bg-[#171717] hover:bg-[#2a2a2e] text-white text-xs font-medium transition-colors duration-150"
                  >
                    <Shield className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Buka Halaman Tersedia</span>
                  </Link>
                </div>
              )}
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}

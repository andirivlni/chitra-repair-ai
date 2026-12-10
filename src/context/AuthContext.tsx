"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  getDefaultPermissionsForRole,
  hasMenuPermission,
  hasPermission,
  MenuAction,
  MenuKey,
  normalizeRole,
  Permission,
  RolePermissionMap,
  sanitizeNextPath,
  UserRole,
} from "@/lib/rbac-shared";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface AuthSessionSnapshot extends AuthUser {
  permissions: RolePermissionMap;
}

interface AuthContextValue {
  user: AuthUser | null;
  role: UserRole;
  permissions: RolePermissionMap | null;
  loading: boolean;
  isAuthenticated: boolean;
  can: (permission: Permission) => boolean;
  canMenu: (menuKey: MenuKey, action?: MenuAction) => boolean;
  refreshSession: () => Promise<AuthSessionSnapshot | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permissions, setPermissions] = useState<RolePermissionMap | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const lastSyncedAtRef = useRef<number>(0);
  const loggingOutRef = useRef<boolean>(false);

  const refreshSession =
    useCallback(async (): Promise<AuthSessionSnapshot | null> => {
      try {
        const res = await fetch("/api/auth/permissions", {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        });
        if (!res.ok) {
          setUser(null);
          setPermissions(null);
          return null;
        }
        const data = await res.json();
        lastSyncedAtRef.current = Date.now();
        if (data && data.authenticated && data.user) {
          loggingOutRef.current = false;
          const nextRole = normalizeRole(data.user.role);
          const nextPermissions: RolePermissionMap =
            data.permissions ?? getDefaultPermissionsForRole(nextRole);
          const nextUser: AuthUser = {
            id: data.user.id,
            name: data.user.name ?? "User",
            email: data.user.email ?? "",
            role: nextRole,
          };
          setUser(nextUser);
          setPermissions(nextPermissions);
          return { ...nextUser, permissions: nextPermissions };
        }
        setUser(null);
        setPermissions(null);
        return null;
      } catch {
        setUser(null);
        setPermissions(null);
        return null;
      } finally {
        setLoading(false);
      }
    }, []);

  // Avoid re-fetching DB permissions on every route click when already cached recently
  useEffect(() => {
    if (pathname === "/login" && lastSyncedAtRef.current > 0) return;
    const isStale = Date.now() - lastSyncedAtRef.current > 60_000;
    if (!user || isStale) {
      refreshSession();
    }
  }, [pathname, user, refreshSession]);

  // Redirect to /login if session was revoked in DB or missing on protected pages
  useEffect(() => {
    if (pathname === "/login") {
      loggingOutRef.current = false;
      return;
    }
    if (!loading && !user && !loggingOutRef.current) {
      const safePath = sanitizeNextPath(pathname);
      const nextParam =
        safePath !== "/" ? `?next=${encodeURIComponent(safePath)}` : "";
      router.replace(`/login${nextParam}`);
    }
  }, [loading, user, pathname, router]);

  const logout = useCallback(async () => {
    loggingOutRef.current = true;
    try {
      await fetch("/api/auth/sign-out", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
    } finally {
      setUser(null);
      setPermissions(null);
      router.replace("/login");
    }
  }, [router]);

  const role: UserRole = user?.role ?? "viewer";

  const can = useCallback(
    (permission: Permission) => {
      if (!user) return false;
      return hasPermission(user.role, permission, permissions);
    },
    [user, permissions]
  );

  const canMenu = useCallback(
    (menuKey: MenuKey, action: MenuAction = "view") => {
      if (!user) return false;
      const effective = permissions ?? getDefaultPermissionsForRole(user.role);
      return hasMenuPermission(effective, menuKey, action);
    },
    [user, permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        permissions,
        loading,
        isAuthenticated: Boolean(user),
        can,
        canMenu,
        refreshSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}

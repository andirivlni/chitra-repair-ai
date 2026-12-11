import React from "react";
import { AccessDeniedPage } from "@/components/AccessDeniedPage";
import { requirePageAccess } from "@/lib/rbac";
import RolePermissionClient from "./RolePermissionClient";

export default async function RolePermissionPage() {
  const access = await requirePageAccess("role_permission", "/role-permission");
  if (!access.allowed) {
    return <AccessDeniedPage role={access.role} />;
  }
  return <RolePermissionClient />;
}

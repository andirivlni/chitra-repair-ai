import React from "react";
import { AccessDeniedPage } from "@/components/AccessDeniedPage";
import { requirePageAccess } from "@/lib/rbac";
import UserManagementClient from "./UserManagementClient";

export default async function UserManagementPage() {
  const access = await requirePageAccess("user_management", "/user-management");
  if (!access.allowed) {
    return <AccessDeniedPage role={access.role} />;
  }
  return <UserManagementClient />;
}

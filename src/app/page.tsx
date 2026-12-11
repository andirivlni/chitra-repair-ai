import React from "react";
import { AccessDeniedPage } from "@/components/AccessDeniedPage";
import { requirePageAccess } from "@/lib/rbac";
import OverviewClient from "./OverviewClient";

export default async function OverviewPage() {
  const access = await requirePageAccess("overview", "/");
  if (!access.allowed) {
    return <AccessDeniedPage role={access.role} />;
  }
  return <OverviewClient />;
}

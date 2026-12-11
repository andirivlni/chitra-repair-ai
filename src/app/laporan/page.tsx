import React from "react";
import { AccessDeniedPage } from "@/components/AccessDeniedPage";
import { requirePageAccess } from "@/lib/rbac";
import LaporanClient from "./LaporanClient";

export default async function LaporanPage() {
  const access = await requirePageAccess("laporan", "/laporan");
  if (!access.allowed) {
    return <AccessDeniedPage role={access.role} />;
  }
  return <LaporanClient />;
}

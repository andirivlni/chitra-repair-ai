import React from "react";
import { AccessDeniedPage } from "@/components/AccessDeniedPage";
import { requirePageAccess } from "@/lib/rbac";
import PengaturanClient from "./PengaturanClient";

export default async function PengaturanPage() {
  const access = await requirePageAccess("pengaturan", "/pengaturan");
  if (!access.allowed) {
    return <AccessDeniedPage role={access.role} />;
  }
  return <PengaturanClient />;
}

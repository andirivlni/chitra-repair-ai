import React from "react";
import { AccessDeniedPage } from "@/components/AccessDeniedPage";
import { requirePageAccess } from "@/lib/rbac";
import ZonaClient from "./ZonaClient";

export default async function ZonaWorkshopPage() {
  const access = await requirePageAccess("zona", "/zona");
  if (!access.allowed) {
    return <AccessDeniedPage role={access.role} />;
  }
  return <ZonaClient />;
}

import React from "react";
import { AccessDeniedPage } from "@/components/AccessDeniedPage";
import { requirePageAccess } from "@/lib/rbac";
import CvConfigClient from "./CvConfigClient";

export default async function CvConfigPage() {
  const access = await requirePageAccess("cv_config", "/cv-config");
  if (!access.allowed) {
    return <AccessDeniedPage role={access.role} />;
  }
  return <CvConfigClient />;
}

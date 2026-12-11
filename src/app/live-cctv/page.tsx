import React from "react";
import { AccessDeniedPage } from "@/components/AccessDeniedPage";
import { requirePageAccess } from "@/lib/rbac";
import LiveCctvClient from "./LiveCctvClient";

export default async function LiveCctvPage() {
  const access = await requirePageAccess("live_cctv", "/live-cctv");
  if (!access.allowed) {
    return <AccessDeniedPage role={access.role} />;
  }
  return <LiveCctvClient />;
}

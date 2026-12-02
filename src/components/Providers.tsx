"use client";

import React from "react";
import { AuthProvider } from "@/context/AuthContext";
import { WorkshopProvider } from "@/context/WorkshopContext";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <WorkshopProvider>{children}</WorkshopProvider>
    </AuthProvider>
  );
}

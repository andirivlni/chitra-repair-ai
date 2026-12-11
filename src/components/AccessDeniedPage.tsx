import React from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { getRoleLabel } from "@/lib/rbac-shared";

export function AccessDeniedPage({ role }: { role: string }) {
  return (
    <div className="min-h-screen bg-[#fafafa] text-[#171717] flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-xl bg-white border border-black/[0.08] p-6 text-center space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="w-9 h-9 rounded-lg bg-[#f4f4f5] border border-black/[0.08] text-[#525252] flex items-center justify-center mx-auto">
          <Lock className="w-4 h-4" strokeWidth={1.5} />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-medium text-[#171717]">
            Akses dibatasi (403)
          </h2>
          <p className="text-xs text-[#525252]">
            Role <span className="font-medium text-[#171717]">{getRoleLabel(role)}</span> belum memiliki izin untuk membuka halaman ini. Hubungi Admin untuk mengatur izin menu.
          </p>
        </div>
        <div className="pt-1 flex items-center justify-center">
          <Link
            href="/login"
            className="inline-flex h-8 items-center px-3.5 rounded-lg bg-[#171717] hover:bg-[#2a2a2e] text-white text-xs font-medium transition-colors duration-150"
          >
            Kembali ke Login
          </Link>
        </div>
      </div>
    </div>
  );
}

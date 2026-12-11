import { NextResponse } from "next/server";
import { getRolePermissionsFromDb, getServerAuthSession } from "@/lib/rbac";

export async function GET() {
  const current = await getServerAuthSession();
  if (!current) {
    return NextResponse.json(
      {
        ok: false,
        authenticated: false,
        code: "UNAUTHORIZED",
        error: "Belum ada sesi aktif.",
        user: null,
        permissions: null,
      },
      { status: 401 }
    );
  }

  const permissions = await getRolePermissionsFromDb(current.role);

  return NextResponse.json({
    ok: true,
    authenticated: true,
    user: current.user,
    role: current.role,
    permissions,
  });
}

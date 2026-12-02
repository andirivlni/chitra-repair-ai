import { NextResponse } from "next/server";
import { getRolePermissionsFromDb, getServerAuthSession } from "@/lib/rbac";

export async function GET() {
  const current = await getServerAuthSession();
  if (!current) {
    return NextResponse.json({
      ok: true,
      authenticated: false,
      user: null,
      permissions: null,
    });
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

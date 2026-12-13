import { prisma } from "@/lib/prisma";

export interface AuditLogInput {
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  target?: string | null;
  detail?: string | null;
  ipAddress?: string | null;
  status?: "ok" | "warn" | "blocked";
}

export function extractRequestIp(request?: Request | null): string | null {
  if (!request) return null;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp ? realIp.slice(0, 64) : null;
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorEmail: input.actorEmail ? input.actorEmail.slice(0, 160) : null,
        actorRole: input.actorRole ? input.actorRole.slice(0, 64) : null,
        action: input.action.slice(0, 64),
        target: input.target ? input.target.slice(0, 160) : null,
        detail: input.detail ? input.detail.slice(0, 400) : null,
        ipAddress: input.ipAddress ? input.ipAddress.slice(0, 64) : null,
        status: input.status ?? "ok",
      },
    });
  } catch {
    // Never let audit log write failures break primary user/API flows
  }
}

import { NextRequest, NextResponse } from "next/server";
import { toNextJsHandler } from "better-auth/next-js";
import { extractRequestIp, recordAuditLog } from "@/lib/audit-log";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  checkLoginLimit,
  formatRetryDuration,
  recordFailedLogin,
  resetLoginAttempts,
} from "@/lib/login-limiter";

const handler = toNextJsHandler(auth);

export const GET = handler.GET;

export async function POST(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Enforce 3-attempt login limit on email/password sign-in
  if (pathname.endsWith("/sign-in/email")) {
    const rawBody = await request.text();
    let email = "";
    try {
      const parsed = JSON.parse(rawBody) as { email?: unknown };
      if (typeof parsed.email === "string") {
        email = parsed.email.trim().toLowerCase();
      }
    } catch {
      // Let Better Auth handle invalid JSON payloads
    }

    if (email) {
      const status = await checkLoginLimit(email);
      if (status.locked) {
        await recordAuditLog({
          actorEmail: email,
          action: "LOGIN_LOCKED",
          detail: "Percobaan login ditolak karena akun terkunci (3x gagal).",
          ipAddress: extractRequestIp(request),
          status: "blocked",
        });
        return NextResponse.json(
          {
            code: "ACCOUNT_LOCKED",
            message: `Batas percobaan login (3x) tercapai. Akun terkunci sementara, coba lagi dalam ${formatRetryDuration(
              status.retryAfterSeconds
            )}.`,
            attempts: status.attempts,
            maxAttempts: status.maxAttempts,
            remainingAttempts: 0,
            lockedUntil: status.lockedUntil?.toISOString() ?? null,
          },
          { status: 429 }
        );
      }
    }

    // Forward cloned request to Better Auth
    const forwardedRequest = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: rawBody,
    });
    const authResponse = await handler.POST(forwardedRequest);

    if (email) {
      if (authResponse.ok) {
        const userRecord = await prisma.user.findUnique({
          where: { email },
          select: { id: true, approved: true, role: true },
        });
        if (userRecord && !userRecord.approved) {
          await Promise.all([
            prisma.session
              .deleteMany({ where: { userId: userRecord.id } })
              .catch(() => {}),
            resetLoginAttempts(email),
            recordAuditLog({
              actorId: userRecord.id,
              actorEmail: email,
              actorRole: userRecord.role,
              action: "LOGIN_PENDING_APPROVAL",
              detail: "Login ditolak karena akun belum disetujui Admin.",
              ipAddress: extractRequestIp(request),
              status: "warn",
            }),
          ]);
          return NextResponse.json(
            {
              code: "PENDING_APPROVAL",
              message:
                "Akun Anda masih menunggu persetujuan Admin. Silakan hubungi Admin sebelum login.",
            },
            { status: 403 }
          );
        }

        await Promise.all([
          resetLoginAttempts(email),
          recordAuditLog({
            actorId: userRecord?.id ?? null,
            actorEmail: email,
            actorRole: userRecord?.role ?? null,
            action: "LOGIN_SUCCESS",
            detail: "Login berhasil ke konsol RAYIP.",
            ipAddress: extractRequestIp(request),
            status: "ok",
          }),
        ]);
        return authResponse;
      }

      // Only count credential failures (401/403/400)
      if (authResponse.status >= 400 && authResponse.status < 500) {
        const updated = await recordFailedLogin(email);
        if (updated.locked) {
          await recordAuditLog({
            actorEmail: email,
            action: "LOGIN_LOCKED",
            detail: `Gagal login ${updated.attempts}/${updated.maxAttempts}x; akun dikunci sementara.`,
            ipAddress: extractRequestIp(request),
            status: "blocked",
          });
          return NextResponse.json(
            {
              code: "ACCOUNT_LOCKED",
              message: `Login gagal ${updated.maxAttempts}x berturut-turut. Akun terkunci selama ${formatRetryDuration(
                updated.retryAfterSeconds
              )}.`,
              attempts: updated.attempts,
              maxAttempts: updated.maxAttempts,
              remainingAttempts: 0,
              lockedUntil: updated.lockedUntil?.toISOString() ?? null,
            },
            { status: 429 }
          );
        }

        await recordAuditLog({
          actorEmail: email,
          action: "LOGIN_FAILED",
          detail: `Kredensial salah (${updated.attempts}/${updated.maxAttempts}).`,
          ipAddress: extractRequestIp(request),
          status: "warn",
        });

        return NextResponse.json(
          {
            code: "INVALID_CREDENTIALS",
            message: `Email atau password salah. Percobaan ${updated.attempts}/${updated.maxAttempts} (sisa ${updated.remainingAttempts}x).`,
            attempts: updated.attempts,
            maxAttempts: updated.maxAttempts,
            remainingAttempts: updated.remainingAttempts,
          },
          { status: 401 }
        );
      }
    }

    return authResponse;
  }

  // Require admin approval for public self-registration ("Daftar"):
  // ensure approved=false and revoke any auto-created session immediately
  if (pathname.endsWith("/sign-up/email")) {
    const rawBody = await request.text();
    let email = "";
    try {
      const parsed = JSON.parse(rawBody) as { email?: unknown };
      if (typeof parsed.email === "string") {
        email = parsed.email.trim().toLowerCase();
      }
    } catch {
      // Let Better Auth handle invalid JSON payloads
    }

    const forwardedRequest = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: rawBody,
    });
    const authResponse = await handler.POST(forwardedRequest);

    if (!authResponse.ok) {
      return authResponse;
    }

    if (email) {
      const createdUser = await prisma.user
        .update({
          where: { email },
          data: { approved: false },
          select: { id: true },
        })
        .catch(() => null);

      if (createdUser) {
        await prisma.session
          .deleteMany({ where: { userId: createdUser.id } })
          .catch(() => {});
      }
      await recordAuditLog({
        actorId: createdUser?.id ?? null,
        actorEmail: email,
        action: "SIGNUP_PENDING",
        detail: "Registrasi akun baru (menunggu persetujuan Admin).",
        ipAddress: extractRequestIp(request),
        status: "warn",
      });
    }

    const res = NextResponse.json(
      {
        ok: true,
        pendingApproval: true,
        message:
          "Pendaftaran berhasil. Akun Anda menunggu persetujuan Admin sebelum dapat login.",
      },
      { status: 201 }
    );
    res.cookies.delete("better-auth.session_token");
    res.cookies.delete("__Secure-better-auth.session_token");
    return res;
  }

  // Ensure session is strictly revoked in DB on sign-out
  if (pathname.endsWith("/sign-out")) {
    const rawCookieToken =
      request.cookies.get("better-auth.session_token")?.value ??
      request.cookies.get("__Secure-better-auth.session_token")?.value;

    const authResponse = await handler.POST(request);

    if (rawCookieToken) {
      const token = rawCookieToken.split(".")[0];
      if (token) {
        const sess = await prisma.session
          .findUnique({
            where: { token },
            include: { user: { select: { id: true, email: true, role: true } } },
          })
          .catch(() => null);
        await prisma.session
          .deleteMany({ where: { token } })
          .catch(() => {});
        if (sess?.user) {
          await recordAuditLog({
            actorId: sess.user.id,
            actorEmail: sess.user.email,
            actorRole: sess.user.role,
            action: "SIGNOUT",
            detail: "Sesi dicabut saat logout.",
            ipAddress: extractRequestIp(request),
            status: "ok",
          });
        }
      }
    }

    return authResponse;
  }

  return handler.POST(request);
}

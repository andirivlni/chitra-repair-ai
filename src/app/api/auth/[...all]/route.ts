import { NextRequest, NextResponse } from "next/server";
import { toNextJsHandler } from "better-auth/next-js";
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
          select: { id: true, approved: true },
        });
        if (userRecord && !userRecord.approved) {
          await Promise.all([
            prisma.session
              .deleteMany({ where: { userId: userRecord.id } })
              .catch(() => {}),
            resetLoginAttempts(email),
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

        await resetLoginAttempts(email);
        return authResponse;
      }

      // Only count credential failures (401/403/400)
      if (authResponse.status >= 400 && authResponse.status < 500) {
        const updated = await recordFailedLogin(email);
        if (updated.locked) {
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
        await prisma.session
          .deleteMany({ where: { token } })
          .catch(() => {});
      }
    }

    return authResponse;
  }

  return handler.POST(request);
}

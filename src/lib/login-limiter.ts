import { prisma } from "@/lib/prisma";

export const MAX_LOGIN_ATTEMPTS = 3;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

export interface LoginLimitStatus {
  locked: boolean;
  attempts: number;
  maxAttempts: number;
  remainingAttempts: number;
  lockedUntil: Date | null;
  retryAfterSeconds: number;
}

export function normalizeLoginIdentifier(email: string): string {
  return email.trim().toLowerCase();
}

export async function checkLoginLimit(
  email: string
): Promise<LoginLimitStatus> {
  const identifier = normalizeLoginIdentifier(email);
  const record = await prisma.loginAttempt.findUnique({
    where: { identifier },
  });

  if (!record) {
    return {
      locked: false,
      attempts: 0,
      maxAttempts: MAX_LOGIN_ATTEMPTS,
      remainingAttempts: MAX_LOGIN_ATTEMPTS,
      lockedUntil: null,
      retryAfterSeconds: 0,
    };
  }

  const now = Date.now();
  if (record.lockedUntil && record.lockedUntil.getTime() > now) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((record.lockedUntil.getTime() - now) / 1000)
    );
    return {
      locked: true,
      attempts: MAX_LOGIN_ATTEMPTS,
      maxAttempts: MAX_LOGIN_ATTEMPTS,
      remainingAttempts: 0,
      lockedUntil: record.lockedUntil,
      retryAfterSeconds,
    };
  }

  // If previous lockout already expired, reset attempts cleanly
  if (record.lockedUntil && record.lockedUntil.getTime() <= now) {
    await prisma.loginAttempt.update({
      where: { identifier },
      data: { attempts: 0, lockedUntil: null },
    });
    return {
      locked: false,
      attempts: 0,
      maxAttempts: MAX_LOGIN_ATTEMPTS,
      remainingAttempts: MAX_LOGIN_ATTEMPTS,
      lockedUntil: null,
      retryAfterSeconds: 0,
    };
  }

  const attempts = Math.min(record.attempts, MAX_LOGIN_ATTEMPTS);
  return {
    locked: false,
    attempts,
    maxAttempts: MAX_LOGIN_ATTEMPTS,
    remainingAttempts: Math.max(0, MAX_LOGIN_ATTEMPTS - attempts),
    lockedUntil: null,
    retryAfterSeconds: 0,
  };
}

export async function recordFailedLogin(
  email: string
): Promise<LoginLimitStatus> {
  const identifier = normalizeLoginIdentifier(email);
  const now = new Date();
  const existing = await prisma.loginAttempt.findUnique({
    where: { identifier },
  });

  // Reset count if an old lockout had already expired
  const baseAttempts =
    existing &&
    (!existing.lockedUntil || existing.lockedUntil.getTime() > now.getTime())
      ? existing.attempts
      : 0;

  const nextAttempts = Math.min(MAX_LOGIN_ATTEMPTS, baseAttempts + 1);
  const shouldLock = nextAttempts >= MAX_LOGIN_ATTEMPTS;
  const lockedUntil = shouldLock
    ? new Date(now.getTime() + LOCKOUT_DURATION_MS)
    : null;

  await prisma.loginAttempt.upsert({
    where: { identifier },
    update: {
      attempts: nextAttempts,
      lockedUntil,
      lastAttempt: now,
    },
    create: {
      identifier,
      attempts: nextAttempts,
      lockedUntil,
      lastAttempt: now,
    },
  });

  return {
    locked: shouldLock,
    attempts: nextAttempts,
    maxAttempts: MAX_LOGIN_ATTEMPTS,
    remainingAttempts: Math.max(0, MAX_LOGIN_ATTEMPTS - nextAttempts),
    lockedUntil,
    retryAfterSeconds: shouldLock ? Math.ceil(LOCKOUT_DURATION_MS / 1000) : 0,
  };
}

export async function resetLoginAttempts(email: string): Promise<void> {
  const identifier = normalizeLoginIdentifier(email);
  await prisma.loginAttempt.deleteMany({
    where: { identifier },
  });
}

export function formatRetryDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins > 0 && secs > 0) return `${mins} menit ${secs} detik`;
  if (mins > 0) return `${mins} menit`;
  return `${secs} detik`;
}

"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  User,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { resolveAllowedNextPath, sanitizeNextPath } from "@/lib/rbac-shared";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, permissions, loading: authLoading, refreshSession } = useAuth();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [attemptsInfo, setAttemptsInfo] = useState<{
    attempts: number;
    maxAttempts: number;
    remainingAttempts: number;
    locked: boolean;
    lockedUntil?: string | null;
  } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const nextPath = sanitizeNextPath(searchParams.get("next"));

  useEffect(() => {
    if (!authLoading && user) {
      const target = resolveAllowedNextPath(nextPath, permissions, user.role);
      router.replace(target);
    }
  }, [authLoading, user, permissions, nextPath, router]);

  useEffect(() => {
    if (!attemptsInfo?.locked || !attemptsInfo.lockedUntil) {
      return;
    }
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [attemptsInfo]);

  const countdownSec =
    attemptsInfo?.locked && attemptsInfo.lockedUntil
      ? Math.max(
          0,
          Math.ceil(
            (new Date(attemptsInfo.lockedUntil).getTime() - nowMs) / 1000
          )
        )
      : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        const res = await fetch("/api/auth/sign-in/email", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim(),
            password,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 403 || data.code === "PENDING_APPROVAL") {
            setAttemptsInfo(null);
            setErrorMsg(
              data.message ||
                "Akun Anda masih menunggu persetujuan Admin sebelum dapat masuk."
            );
            return;
          }

          const isLocked = res.status === 429 || data.code === "ACCOUNT_LOCKED";
          setAttemptsInfo({
            attempts: data.attempts ?? (isLocked ? 3 : 1),
            maxAttempts: data.maxAttempts ?? 3,
            remainingAttempts: data.remainingAttempts ?? (isLocked ? 0 : 2),
            locked: isLocked,
            lockedUntil: data.lockedUntil ?? null,
          });
          setErrorMsg(
            data.message ||
              "Login gagal. Periksa kembali email dan password Anda."
          );
          return;
        }

        setAttemptsInfo(null);
        const session = await refreshSession();
        const target = session
          ? resolveAllowedNextPath(nextPath, session.permissions, session.role)
          : "/";
        router.replace(target);
      } else {
        const res = await fetch("/api/auth/sign-up/email", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorMsg(
            data.message || "Pendaftaran gagal. Pastikan email belum terdaftar."
          );
          return;
        }

        setPassword("");
        setName("");
        setAttemptsInfo(null);
        setMode("login");
        setSuccessMsg(
          data.message ||
            "Pendaftaran berhasil. Akun Anda menunggu persetujuan Admin sebelum dapat masuk."
        );
      }
    } catch {
      setErrorMsg("Gagal terhubung ke server autentikasi.");
    } finally {
      setSubmitting(false);
    }
  };

  const formatSec = (s: number) => {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  };

  return (
    <div className="min-h-screen bg-[#fafafa] text-[#171717] flex flex-col lg:flex-row overflow-x-hidden">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[44%] xl:w-[42%] bg-[#111113] text-[#ededed] p-12 xl:p-16 flex-col justify-between border-r border-white/[0.08]">
        <div className="inline-flex self-start bg-[#16191e] px-3.5 py-2 rounded-lg border border-white/[0.08]">
          <img
            src="/rayip-logo.png"
            alt="RAYIP"
            className="h-7 w-auto object-contain"
          />
        </div>

        <div className="space-y-3.5 max-w-md">
          <h1 className="text-[28px] font-medium tracking-[-0.015em] leading-[1.22] text-[#ededed]">
            Pemantauan Aktivitas Workshop Secara Real-Time
          </h1>
          <p className="text-sm text-[#a1a1a6] leading-relaxed">
            Pantau kinerja mekanik, penggunaan bay perbaikan, dan ringkasan laporan harian langsung dari kamera CCTV dalam satu konsol.
          </p>
        </div>

        <div className="text-xs text-[#76767d] tabular-nums">
          RAYIP Operations Console
        </div>
      </div>

      {/* Right Login Card Container */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-8">
        <div className="w-full max-w-[400px] space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex lg:hidden flex-col items-center text-center gap-3">
            <div className="bg-[#16191e] px-3.5 py-2 rounded-lg border border-black/10">
              <span
                role="img"
                aria-label="RAYIP"
                className="block h-7 w-24 bg-[url('/rayip-logo.png')] bg-contain bg-no-repeat bg-center"
              />
            </div>
            <div>
              <h1 className="text-base font-medium text-[#171717]">RAYIP</h1>
              <p className="text-xs text-[#737373]">
                Pemantauan aktivitas workshop secara real-time
              </p>
            </div>
          </div>

          {/* Login Form Card */}
          <div className="bg-white rounded-xl border border-black/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)] p-6 space-y-5">
            <h2 className="text-lg font-medium text-[#171717] tracking-[-0.01em]">
              {mode === "login" ? "Masuk ke sistem" : "Daftar akun"}
            </h2>

            {/* Mode Switch */}
            <div className="grid grid-cols-2 bg-[#f4f4f5] p-1 rounded-lg border border-black/[0.06] text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className={`h-8 rounded-md flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150 ${
                  mode === "login"
                    ? "bg-white text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                    : "text-[#737373] hover:text-[#171717]"
                }`}
              >
                <LogIn className="w-4 h-4" strokeWidth={1.5} />
                <span>Masuk</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  setAttemptsInfo(null);
                }}
                className={`h-8 rounded-md flex items-center justify-center gap-2 cursor-pointer transition-colors duration-150 ${
                  mode === "register"
                    ? "bg-white text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                    : "text-[#737373] hover:text-[#171717]"
                }`}
              >
                <UserPlus className="w-4 h-4" strokeWidth={1.5} />
                <span>Daftar</span>
              </button>
            </div>

            {successMsg && (
              <div className="rounded-lg border p-3 text-xs bg-emerald-50 border-emerald-200/80 text-emerald-800">
                <div className="flex items-start gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.5} />
                  <span>{successMsg}</span>
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                className={`rounded-lg border p-3 text-xs space-y-2 ${
                  attemptsInfo?.locked
                    ? "bg-rose-50 border-rose-200/80 text-rose-800"
                    : "bg-amber-50 border-amber-200/80 text-amber-800"
                }`}
              >
                <div className="flex items-start gap-2 font-medium">
                  {attemptsInfo?.locked ? (
                    <Lock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" strokeWidth={1.5} />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.5} />
                  )}
                  <span>{errorMsg}</span>
                </div>
                {attemptsInfo && (
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums pt-2 border-t border-black/[0.06]">
                    <span>
                      Percobaan {attemptsInfo.attempts}/{attemptsInfo.maxAttempts}
                    </span>
                    {attemptsInfo.locked && countdownSec > 0 ? (
                      <span className="text-rose-700 font-medium">
                        Terkunci {formatSec(countdownSec)}
                      </span>
                    ) : (
                      <span>Sisa {attemptsInfo.remainingAttempts}x</span>
                    )}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {mode === "register" && (
                <div className="space-y-1.5">
                  <label className="block font-medium text-[#525252]">
                    Nama lengkap
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Nama lengkap"
                      className="w-full h-9 pl-9 pr-3 rounded-lg bg-white border border-black/15 focus:border-[#f18f38] focus:ring-2 focus:ring-[#f18f38]/20 outline-none text-[#171717] placeholder:text-[#737373] transition-colors duration-150"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block font-medium text-[#525252]">
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full h-9 pl-9 pr-3 rounded-lg bg-white border border-black/15 focus:border-[#f18f38] focus:ring-2 focus:ring-[#f18f38]/20 outline-none text-[#171717] placeholder:text-[#737373] transition-colors duration-150"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-[#525252]">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full h-9 pl-9 pr-10 rounded-lg bg-white border border-black/15 focus:border-[#f18f38] focus:ring-2 focus:ring-[#f18f38]/20 outline-none text-[#171717] placeholder:text-[#737373] transition-colors duration-150"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword
                        ? "Sembunyikan password"
                        : "Tampilkan password"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#737373] hover:text-[#171717] cursor-pointer transition-colors duration-150"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.5} />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.5} />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={
                  submitting ||
                  (mode === "login" &&
                    Boolean(attemptsInfo?.locked && countdownSec > 0))
                }
                className="w-full h-9 rounded-lg bg-[#171717] hover:bg-[#2a2a2e] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium cursor-pointer transition-[background-color,transform] duration-150"
              >
                {submitting
                  ? "Memproses..."
                  : mode === "login"
                  ? "Masuk"
                  : "Daftar"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#fafafa] text-[#737373] flex items-center justify-center text-xs">
          Memuat halaman login...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}

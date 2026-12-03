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
import { sanitizeNextPath } from "@/lib/rbac-shared";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading, refreshSession } = useAuth();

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
  const [countdownSec, setCountdownSec] = useState<number>(0);

  const nextPath = sanitizeNextPath(searchParams.get("next"));

  useEffect(() => {
    if (!authLoading && user) {
      router.replace(nextPath);
    }
  }, [authLoading, user, nextPath, router]);

  useEffect(() => {
    if (!attemptsInfo?.locked || !attemptsInfo.lockedUntil) {
      setCountdownSec(0);
      return;
    }
    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.ceil(
          (new Date(attemptsInfo.lockedUntil!).getTime() - Date.now()) / 1000
        )
      );
      setCountdownSec(diff);
    };
    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [attemptsInfo]);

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
        await refreshSession();
        router.replace(nextPath);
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
    <div className="min-h-screen bg-zinc-100 text-slate-900 flex flex-col lg:flex-row">
      {/* Left Brand Panel (Corporate Navy matching DashboardShell) */}
      <div className="hidden lg:flex lg:w-[44%] xl:w-[42%] bg-[#16191e] text-white p-10 xl:p-14 flex-col justify-center border-r border-zinc-800">
        <div className="space-y-8 max-w-md">
          <div className="inline-flex bg-[#17181d] px-4 py-2.5 rounded-lg border border-slate-700/80 shadow-xs">
            <img
              src="/rayip-logo.png"
              alt="RAYIP"
              className="h-9 w-auto object-contain"
            />
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl font-bold tracking-tight leading-tight text-white">
              RAYIP
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Workshop Repair Productivity Monitoring — Sistem pemantauan
              aktivitas workshop dan CCTV terintegrasi PT Chitra Paratama.
            </p>
          </div>
        </div>
      </div>

      {/* Right Login Card Container */}
      <div className="flex-1 flex items-center justify-center p-5 sm:p-8">
        <div className="w-full max-w-[420px] space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex lg:hidden flex-col items-center text-center space-y-2.5">
            <div className="bg-[#17181d] px-4 py-2 rounded-lg border border-zinc-800 shadow-2xs">
              <img
                src="/rayip-logo.png"
                alt="RAYIP"
                className="h-8 w-auto object-contain"
              />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#16191e]">RAYIP</h1>
              <p className="text-xs text-slate-500">
                Workshop Repair Monitoring — PT Chitra Paratama
              </p>
            </div>
          </div>

          {/* Login Form Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-7 space-y-5">
            <h2 className="text-xl font-bold text-[#16191e] tracking-tight">
              {mode === "login" ? "Masuk ke Sistem" : "Daftar Akun"}
            </h2>

            {/* Mode Switch */}
            <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-lg border border-slate-200/80 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className={`py-2 rounded-md flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  mode === "login"
                    ? "bg-white text-[#16191e] shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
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
                className={`py-2 rounded-md flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  mode === "register"
                    ? "bg-white text-[#16191e] shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Daftar</span>
              </button>
            </div>

            {successMsg && (
              <div className="rounded-xl border p-3.5 text-xs bg-emerald-50 border-emerald-200 text-emerald-800">
                <div className="flex items-start gap-2 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                  attemptsInfo?.locked
                    ? "bg-rose-50 border-rose-200 text-rose-800"
                    : "bg-amber-50 border-amber-200 text-amber-800"
                }`}
              >
                <div className="flex items-start gap-2 font-semibold">
                  {attemptsInfo?.locked ? (
                    <Lock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <span>{errorMsg}</span>
                </div>
                {attemptsInfo && (
                  <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-black/5">
                    <span>
                      Percobaan: {attemptsInfo.attempts}/
                      {attemptsInfo.maxAttempts}
                    </span>
                    {attemptsInfo.locked && countdownSec > 0 ? (
                      <span className="text-rose-700 font-bold">
                        Terkunci: {formatSec(countdownSec)}
                      </span>
                    ) : (
                      <span>Sisa: {attemptsInfo.remainingAttempts}x</span>
                    )}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {mode === "register" && (
                <div className="space-y-1.5">
                  <label className="block font-semibold text-slate-700">
                    Nama Lengkap
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Nama lengkap Anda"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white border border-slate-300 focus:border-[#f18f38] focus:ring-2 focus:ring-[#f18f38]/15 outline-none text-slate-900 placeholder:text-slate-400"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block font-semibold text-slate-700">
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@chitraparatama.co.id"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white border border-slate-300 focus:border-[#f18f38] focus:ring-2 focus:ring-[#f18f38]/15 outline-none text-slate-900 placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block font-semibold text-slate-700">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-white border border-slate-300 focus:border-[#f18f38] focus:ring-2 focus:ring-[#f18f38]/15 outline-none text-slate-900 placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword
                        ? "Sembunyikan password"
                        : "Tampilkan password"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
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
                className="w-full py-2.5 rounded-lg bg-[#f18f38] hover:bg-[#d97724] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-2xs cursor-pointer transition-colors"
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
        <div className="min-h-screen bg-zinc-100 text-slate-500 flex items-center justify-center text-xs font-mono">
          Memuat halaman login...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}

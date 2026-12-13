"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Info,
  Printer,
  RefreshCw,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import {
  formatLocalTimeString,
  getBrowserTzOffsetMinutes,
} from "@/lib/date-utils";
import { formatDurationID } from "@/lib/mock-data";

interface ReportDurationRow {
  zoneId: string;
  zoneLabel: string;
  zoneColor: string;
  cameraId: string;
  cameraName: string;
  repairingMinutes: number;
  notRepairingMinutes: number;
}

interface ReportEventRow {
  id: string;
  timestamp: string;
  timestampIso?: string;
  date: string;
  cameraId: string;
  cameraName: string;
  zoneId: string;
  zoneLabel: string;
  zoneColor: string;
  label: string;
  confidence: number;
  trackId?: string;
  durationSec?: number;
}

const PAGE_SIZE = 25;

const CLASS_META: Array<{ key: string; label: string; color: string }> = [
  { key: "Repairing", label: "Repairing", color: "#0089b6" },
  { key: "Moving Tire", label: "Moving Tire", color: "#8b5cf6" },
  { key: "Sweeping", label: "Sweeping", color: "#eab308" },
  { key: "Not Working", label: "Not Working", color: "#e5484d" },
  { key: "Not Repairing", label: "Not Repairing", color: "#71717a" },
];

export default function LaporanClient() {
  const { can } = useAuth();
  const { cameras, settings, selectedDate, setSelectedDate } = useWorkshop();

  const [dateFilter, setDateFilter] = useState<string>(selectedDate);
  const [cameraFilter, setCameraFilter] = useState<string>("all");
  const [page, setPage] = useState<number>(1);
  const [totalEvents, setTotalEvents] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [durations, setDurations] = useState<ReportDurationRow[]>([]);
  const [durationSource, setDurationSource] = useState<
    "daily_summary" | "events_derived" | "empty"
  >("empty");
  const [events, setEvents] = useState<ReportEventRow[]>([]);
  const [classBreakdown, setClassBreakdown] = useState<Record<string, number>>(
    {}
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadReports = useCallback(
    async (targetDate: string, cameraId: string, targetPage: number) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams({
          date: targetDate,
          cameraId,
          tzOffset: String(getBrowserTzOffsetMinutes()),
          page: String(targetPage),
          limit: String(PAGE_SIZE),
        });
        const res = await fetch(`/api/reports?${params.toString()}`, {
          cache: "no-store",
          credentials: "include",
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          setErrorMsg(data?.error ?? "Gagal memuat laporan dari database.");
          return;
        }
        if (Array.isArray(data.availableDates)) {
          setAvailableDates(data.availableDates);
        }
        if (typeof data.date === "string" && targetDate === "latest") {
          setDateFilter(data.date);
          setSelectedDate(data.date);
        }
        setDurations(Array.isArray(data.durations) ? data.durations : []);
        setDurationSource(data.durationSource ?? "empty");
        setEvents(Array.isArray(data.events) ? data.events : []);
        setClassBreakdown(data.classBreakdown ?? {});
        if (data.pagination) {
          setTotalEvents(data.pagination.totalEvents ?? 0);
          setTotalPages(data.pagination.totalPages ?? 1);
        } else {
          setTotalEvents(Array.isArray(data.events) ? data.events.length : 0);
          setTotalPages(1);
        }
      } catch {
        setErrorMsg("Gagal terhubung ke server laporan.");
      } finally {
        setLoading(false);
      }
    },
    [setSelectedDate]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        loadReports(dateFilter, cameraFilter, page);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dateFilter, cameraFilter, page, loadReports]);

  const totalEventCount = useMemo(
    () =>
      Object.values(classBreakdown).reduce((acc, n) => acc + (n || 0), 0),
    [classBreakdown]
  );

  const activeDateLabel =
    dateFilter === "all"
      ? "Semua Tanggal"
      : dateFilter === "latest"
      ? selectedDate
      : dateFilter;

  const handleExportCsv = () => {
    const lines: string[] = [];
    if (durations.length > 0) {
      lines.push(
        "Zona,Kamera,Tanggal,Repairing (Menit),Not Repairing (Menit),Rasio (%)"
      );
      for (const r of durations) {
        const total = r.repairingMinutes + r.notRepairingMinutes;
        const ratio =
          total > 0 ? Math.round((r.repairingMinutes / total) * 100) : 0;
        lines.push(
          `"${r.zoneLabel}","${r.cameraName}","${activeDateLabel}",${r.repairingMinutes},${r.notRepairingMinutes},${ratio}`
        );
      }
    } else {
      lines.push("Tanggal,Waktu,Kamera,Track ID,Zona,Kelas,Confidence (%)");
      for (const evt of events) {
        const timeStr = evt.timestampIso
          ? formatLocalTimeString(new Date(evt.timestampIso))
          : evt.timestamp;
        lines.push(
          `"${evt.date}","${timeStr}","${evt.cameraName}","${evt.trackId ?? "-"}","${evt.zoneLabel}","${evt.label}",${Math.round(evt.confidence * 100)}`
        );
      }
    }

    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `laporan-repair-${activeDateLabel.replace(/\s+/g, "-").toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    window.print();
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Print-only Report Masthead */}
        <div className="hidden print:block border-b border-black/20 pb-3 mb-2">
          <div className="text-xs uppercase tracking-wider text-[#525252]">
            {settings.companyName} · {settings.workshopName}
          </div>
          <h1 className="text-lg font-semibold text-[#171717]">
            Laporan Produktivitas Workshop ({activeDateLabel})
          </h1>
          <div className="text-xs text-[#525252]">
            Filter Kamera:{" "}
            {cameraFilter === "all"
              ? "Semua Kamera"
              : cameras.find((c) => c.id === cameraFilter)?.name ?? cameraFilter}
          </div>
        </div>

        {/* Header + Filter Controls */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em] tabular-nums">
                Laporan Aktivitas & Durasi ({activeDateLabel})
              </h2>
              <p className="text-xs text-[#737373] mt-0.5">
                Ringkasan durasi harian dan riwayat deteksi langsung dari Neon PostgreSQL
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => loadReports(dateFilter, cameraFilter, page)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-black/[0.08] bg-white text-[#525252] hover:bg-[#f4f4f5] transition-colors duration-150 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
                  strokeWidth={1.5}
                />
                <span>Refresh</span>
              </button>
              {can("reports:export") ? (
                <>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    disabled={durations.length === 0 && events.length === 0}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-black/[0.08] bg-white text-[#171717] hover:bg-[#f4f4f5] transition-colors duration-150 cursor-pointer disabled:opacity-50"
                  >
                    <Printer className="w-3.5 h-3.5" strokeWidth={1.5} />
                    Export PDF
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={durations.length === 0 && events.length === 0}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171717] text-white hover:bg-[#262626] transition-colors duration-150 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                    Export CSV
                  </button>
                </>
              ) : (
                <span className="px-2.5 py-1 rounded-md bg-[#f4f4f5] border border-black/[0.08] text-xs font-medium text-[#525252]">
                  Mode hanya lihat
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-black/[0.06] text-xs">
            <label className="inline-flex items-center gap-1.5 text-[#525252]">
              <Calendar
                className="w-3.5 h-3.5 text-[#737373]"
                strokeWidth={1.5}
              />
              <span>Tanggal:</span>
              <select
                value={dateFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setDateFilter(val);
                  setPage(1);
                  if (val !== "all" && val !== "latest") {
                    setSelectedDate(val);
                  }
                }}
                className="h-8 px-2.5 rounded-md border border-black/[0.10] bg-white text-[#171717] font-mono outline-none focus:border-[#f18f38] cursor-pointer"
              >
                <option value="all">Semua Tanggal</option>
                {availableDates.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[#525252]">
              <Camera className="w-3.5 h-3.5 text-[#737373]" strokeWidth={1.5} />
              <span>Kamera:</span>
              <select
                value={cameraFilter}
                onChange={(e) => {
                  setCameraFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8 px-2.5 rounded-md border border-black/[0.10] bg-white text-[#171717] outline-none focus:border-[#f18f38] cursor-pointer"
              >
                <option value="all">Semua Kamera</option>
                {cameras.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.name} · {cam.location}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-medium text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Zone Duration Breakdown */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
              <BarChart3 className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
              <span>Proporsi durasi per zona</span>
            </div>
            {durationSource === "events_derived" && (
              <span className="text-[11px] font-mono text-[#737373]">
                Sinkron Rekap &amp; DetectionEvent
              </span>
            )}
            {durationSource === "daily_summary" && (
              <span className="text-[11px] font-mono text-[#737373]">
                Rekap Harian
              </span>
            )}
          </div>

          {loading ? (
            <div className="py-6 text-center text-xs text-[#737373]">
              Memuat data durasi...
            </div>
          ) : durations.length === 0 ? (
            <div className="rounded-md bg-[#fafafa] border border-black/[0.06] px-4 py-5 text-center text-xs text-[#737373] space-y-2">
              <p>
                Belum ada aktivitas tercatat pada{" "}
                <span className="font-medium text-[#171717]">
                  {activeDateLabel}
                </span>
                . Buka halaman Overview terlebih dahulu agar deteksi mulai tersimpan otomatis ke database.
              </p>
              <Link
                href="/"
                className="inline-flex items-center h-7 px-3 rounded-md bg-[#171717] text-white text-xs font-medium hover:bg-[#262626] transition-colors"
              >
                Buka Overview Monitor →
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {durations.map((row) => {
                const total = row.repairingMinutes + row.notRepairingMinutes;
                const repairPct =
                  total > 0
                    ? Math.round((row.repairingMinutes / total) * 100)
                    : 0;
                const notRepairPct = 100 - repairPct;

                return (
                  <div key={row.zoneId} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#171717] flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: row.zoneColor }}
                        />
                        {row.zoneLabel}
                        <span className="text-[11px] font-normal text-[#737373]">
                          ({row.cameraName})
                        </span>
                      </span>
                      <span className="text-[#525252] tabular-nums">
                        Repairing:{" "}
                        <span className="font-medium text-[#0089b6]">
                          {formatDurationID(row.repairingMinutes)}
                        </span>{" "}
                        ({repairPct}%) · Idle:{" "}
                        <span className="font-medium text-[#525252]">
                          {formatDurationID(row.notRepairingMinutes)}
                        </span>{" "}
                        ({notRepairPct}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-[#f4f4f5] overflow-hidden flex">
                      <div
                        className="h-full bg-[#0089b6] transition-colors duration-150"
                        style={{ width: `${repairPct}%` }}
                      />
                      <div
                        className="h-full bg-[#d4d4d8] transition-colors duration-150"
                        style={{ width: `${notRepairPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-1.5 text-xs text-[#737373] pt-1">
            <Info
              className="w-3.5 h-3.5 text-[#737373] shrink-0"
              strokeWidth={1.5}
            />
            <span>Menampilkan data real dari database Neon PostgreSQL</span>
          </div>
        </div>

        {/* 4-Class Activity Distribution from Real Events */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
              <Activity
                className="w-4 h-4 text-[#737373]"
                strokeWidth={1.5}
              />
              <span>Distribusi kelas deteksi (DetectionEvent)</span>
            </div>
            <span className="text-xs font-mono text-[#737373] tabular-nums">
              {totalEventCount} event
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-black/[0.08] border border-black/[0.08] rounded-md overflow-hidden bg-[#fafafa] text-xs">
            {CLASS_META.map((cls) => {
              const count = classBreakdown[cls.key] ?? 0;
              const pct =
                totalEventCount > 0
                  ? Math.round((count / totalEventCount) * 100)
                  : 0;
              return (
                <div key={cls.key} className="px-3 py-2.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-[#525252]">
                    <span
                      className="w-1.5 h-1.5 rounded-xs shrink-0"
                      style={{ backgroundColor: cls.color }}
                    />
                    <span className="truncate">{cls.label}</span>
                  </div>
                  <div className="flex items-baseline justify-between tabular-nums">
                    <span className="text-base font-medium text-[#171717]">
                      {count}
                    </span>
                    <span className="text-[11px] font-mono text-[#737373]">
                      {pct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Full Event Log with Pagination */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
              <Clock className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
              <span className="tabular-nums">
                Riwayat event deteksi ({totalEvents})
              </span>
            </div>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-7 px-2 rounded border border-black/[0.08] bg-white hover:bg-[#f4f4f5] text-[#525252] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Prev</span>
                </button>
                <span className="px-2 font-mono text-[#525252] tabular-nums">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-7 px-2 rounded border border-black/[0.08] bg-white hover:bg-[#f4f4f5] text-[#525252] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
              </div>
            )}
          </div>

          {events.length === 0 ? (
            <div className="rounded-md bg-[#fafafa] border border-black/[0.06] px-4 py-6 text-center text-xs text-[#737373]">
              Tidak ada event deteksi pada filter tanggal/kamera ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-black/[0.08] text-[#737373] text-left">
                    <th className="py-2 font-medium">Tanggal</th>
                    <th className="py-2 font-medium">Waktu</th>
                    <th className="py-2 font-medium">Kamera</th>
                    <th className="py-2 font-medium">Track ID</th>
                    <th className="py-2 font-medium">Zona</th>
                    <th className="py-2 font-medium">Kelas</th>
                    <th className="py-2 font-medium text-right">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {events.map((evt) => {
                    const displayTime = evt.timestampIso
                      ? formatLocalTimeString(new Date(evt.timestampIso))
                      : evt.timestamp;
                    return (
                      <tr key={evt.id} className="hover:bg-[#fafafa]">
                        <td className="py-2 font-mono text-[#737373] tabular-nums">
                          {evt.date}
                        </td>
                        <td className="py-2 font-mono text-[#525252] tabular-nums">
                          {displayTime}
                        </td>
                        <td className="py-2 text-[#525252]">{evt.cameraName}</td>
                        <td className="py-2 font-mono text-[#737373] tabular-nums">
                          {evt.trackId ?? "-"}
                        </td>
                        <td className="py-2 font-medium text-[#171717]">
                          <span className="inline-flex items-center gap-2">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: evt.zoneColor }}
                            />
                            {evt.zoneLabel}
                          </span>
                        </td>
                        <td className="py-2 font-medium">
                          <span
                            className={
                              evt.label === "Repairing"
                                ? "text-[#0089b6]"
                                : evt.label === "Moving Tire"
                                ? "text-violet-600"
                                : evt.label === "Sweeping"
                                ? "text-amber-600"
                                : "text-rose-600"
                            }
                          >
                            {evt.label}
                          </span>
                        </td>
                        <td className="py-2 text-right font-mono text-[#525252] tabular-nums">
                          {Math.round(evt.confidence * 100)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}

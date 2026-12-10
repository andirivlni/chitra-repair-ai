"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Calendar,
  Camera,
  Clock,
  Download,
  Info,
  RefreshCw,
} from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import { formatDurationID } from "@/lib/mock-data";
import { ShiftOption } from "@/types/workshop";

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

const CLASS_META: Array<{ key: string; label: string; color: string }> = [
  { key: "Repairing", label: "Repairing", color: "#0089b6" },
  { key: "Moving Tire", label: "Moving Tire", color: "#8b5cf6" },
  { key: "Sweeping", label: "Sweeping", color: "#eab308" },
  { key: "Not Working", label: "Not Working", color: "#e5484d" },
  { key: "Not Repairing", label: "Not Repairing", color: "#71717a" },
];

export default function LaporanPage() {
  const { can } = useAuth();
  const {
    cameras,
    selectedShift,
    setSelectedShift,
    selectedDate,
    setSelectedDate,
  } = useWorkshop();

  const [dateFilter, setDateFilter] = useState<string>("latest");
  const [cameraFilter, setCameraFilter] = useState<string>("all");
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [shiftDurations, setShiftDurations] = useState<ReportDurationRow[]>([]);
  const [events, setEvents] = useState<ReportEventRow[]>([]);
  const [classBreakdown, setClassBreakdown] = useState<Record<string, number>>(
    {}
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadReports = useCallback(
    async (targetDate: string, shift: ShiftOption, cameraId: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams({
          date: targetDate,
          shift,
          cameraId,
          limit: "200",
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
        setShiftDurations(
          Array.isArray(data.shiftDurations) ? data.shiftDurations : []
        );
        setEvents(Array.isArray(data.events) ? data.events : []);
        setClassBreakdown(data.classBreakdown ?? {});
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
        loadReports(dateFilter, selectedShift, cameraFilter);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dateFilter, selectedShift, cameraFilter, loadReports]);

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
    if (shiftDurations.length > 0) {
      lines.push(
        "Zona,Kamera,Shift,Tanggal,Repairing (Menit),Not Repairing (Menit),Rasio (%)"
      );
      for (const r of shiftDurations) {
        const total = r.repairingMinutes + r.notRepairingMinutes;
        const ratio =
          total > 0 ? Math.round((r.repairingMinutes / total) * 100) : 0;
        lines.push(
          `"${r.zoneLabel}","${r.cameraName}","${selectedShift}","${activeDateLabel}",${r.repairingMinutes},${r.notRepairingMinutes},${ratio}`
        );
      }
    } else {
      lines.push("Tanggal,Waktu,Kamera,Track ID,Zona,Kelas,Confidence (%)");
      for (const evt of events) {
        lines.push(
          `"${evt.date}","${evt.timestamp}","${evt.cameraName}","${evt.trackId ?? "-"}","${evt.zoneLabel}","${evt.label}",${Math.round(evt.confidence * 100)}`
        );
      }
    }

    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `laporan-repair-${activeDateLabel.replace(/\s+/g, "-").toLowerCase()}-${selectedShift.replace(/\s+/g, "-").toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Header + Filter Controls */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em] tabular-nums">
                Laporan Aktivitas & Durasi · {selectedShift} ({activeDateLabel})
              </h2>
              <p className="text-xs text-[#737373] mt-0.5">
                Data durasi shift dan riwayat deteksi langsung dari Neon PostgreSQL
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  loadReports(dateFilter, selectedShift, cameraFilter)
                }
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
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={shiftDurations.length === 0 && events.length === 0}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171717] text-white hover:bg-[#262626] transition-colors duration-150 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Export CSV
                </button>
              ) : (
                <span className="px-2.5 py-1 rounded-md bg-[#f4f4f5] border border-black/[0.08] text-xs font-medium text-[#525252]">
                  Mode hanya lihat
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-black/[0.06] text-xs">
            <label className="inline-flex items-center gap-1.5 text-[#525252]">
              <Calendar className="w-3.5 h-3.5 text-[#737373]" strokeWidth={1.5} />
              <span>Tanggal:</span>
              <select
                value={dateFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setDateFilter(val);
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
              <Clock className="w-3.5 h-3.5 text-[#737373]" strokeWidth={1.5} />
              <span>Shift:</span>
              <select
                value={selectedShift}
                onChange={(e) =>
                  setSelectedShift(e.target.value as ShiftOption)
                }
                className="h-8 px-2.5 rounded-md border border-black/[0.10] bg-white text-[#171717] outline-none focus:border-[#f18f38] cursor-pointer"
              >
                <option value="Shift 1">Shift 1</option>
                <option value="Shift 2">Shift 2</option>
                <option value="Shift 3">Shift 3</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[#525252]">
              <Camera className="w-3.5 h-3.5 text-[#737373]" strokeWidth={1.5} />
              <span>Kamera:</span>
              <select
                value={cameraFilter}
                onChange={(e) => setCameraFilter(e.target.value)}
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

        {/* Shift Duration Breakdown */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
            <BarChart3 className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
            <span>Proporsi durasi per zona (ShiftDuration)</span>
          </div>

          {loading ? (
            <div className="py-6 text-center text-xs text-[#737373]">
              Memuat data durasi shift...
            </div>
          ) : shiftDurations.length === 0 ? (
            <div className="rounded-md bg-[#fafafa] border border-black/[0.06] px-4 py-5 text-center text-xs text-[#737373]">
              Belum ada catatan rekap <code className="font-mono">ShiftDuration</code> untuk{" "}
              <span className="font-medium text-[#171717]">{selectedShift}</span> pada filter{" "}
              <span className="font-medium text-[#171717]">{activeDateLabel}</span>.
            </div>
          ) : (
            <div className="space-y-4">
              {shiftDurations.map((row) => {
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
            <Info className="w-3.5 h-3.5 text-[#737373] shrink-0" strokeWidth={1.5} />
            <span>
              Menampilkan data real dari tabel <code className="font-mono">ShiftDuration</code> &{" "}
              <code className="font-mono">DetectionEvent</code> di Neon PostgreSQL
            </span>
          </div>
        </div>

        {/* 4-Class Activity Distribution from Real Events */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
              <Activity className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
              <span>Distribusi kelas deteksi (DetectionEvent)</span>
            </div>
            <span className="text-xs font-mono text-[#737373] tabular-nums">
              {totalEventCount} event
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            {CLASS_META.map((cls) => {
              const count = classBreakdown[cls.key] ?? 0;
              const pct =
                totalEventCount > 0
                  ? Math.round((count / totalEventCount) * 100)
                  : 0;
              return (
                <div
                  key={cls.key}
                  className="p-2.5 rounded-lg bg-[#fafafa] border border-black/[0.06] space-y-1"
                >
                  <div className="flex items-center gap-1.5 text-[#525252]">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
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

        {/* Full Event Log */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
            <Clock className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
            <span className="tabular-nums">
              Riwayat event deteksi ({events.length})
            </span>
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
                  {events.map((evt) => (
                    <tr key={evt.id} className="hover:bg-[#fafafa]">
                      <td className="py-2 font-mono text-[#737373] tabular-nums">
                        {evt.date}
                      </td>
                      <td className="py-2 font-mono text-[#525252] tabular-nums">
                        {evt.timestamp}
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
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}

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
  FileSpreadsheet,
  Info,
  Loader2,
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
import {
  computeReportSummaryTotals,
  downloadWorkshopReportExcel,
  sanitizeReportFilenameSlug,
} from "@/lib/report-export";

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
  const [exportingType, setExportingType] = useState<"excel" | "pdf" | null>(
    null
  );
  const [printEvents, setPrintEvents] = useState<ReportEventRow[] | null>(null);
  const [printedAtLabel, setPrintedAtLabel] = useState<string>("");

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

  const summaryTotals = useMemo(
    () => computeReportSummaryTotals(durations, classBreakdown, totalEvents),
    [durations, classBreakdown, totalEvents]
  );

  const activeDateLabel =
    dateFilter === "all"
      ? "Semua Tanggal"
      : dateFilter === "latest"
      ? selectedDate
      : dateFilter;

  const activeCameraLabel =
    cameraFilter === "all"
      ? "Semua Kamera"
      : cameras.find((c) => c.id === cameraFilter)?.name ?? cameraFilter;

  const durationSourceLabel =
    durationSource === "daily_summary"
      ? "Rekap Harian"
      : durationSource === "events_derived"
      ? "Sinkron Rekap & DetectionEvent"
      : "Belum Ada Data";

  const printableEvents = printEvents ?? events;

  const formatGeneratedNow = () =>
    new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date());

  const fetchAllFilteredEvents = useCallback(async (): Promise<
    ReportEventRow[]
  > => {
    if (totalEvents <= events.length && events.length > 0) {
      return events;
    }
    const params = new URLSearchParams({
      date: dateFilter,
      cameraId: cameraFilter,
      tzOffset: String(getBrowserTzOffsetMinutes()),
      page: "1",
      limit: "500",
    });
    const res = await fetch(`/api/reports?${params.toString()}`, {
      cache: "no-store",
      credentials: "include",
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok && Array.isArray(data.events)) {
      return data.events;
    }
    return events;
  }, [dateFilter, cameraFilter, events, totalEvents]);

  const handleExportExcel = async () => {
    setExportingType("excel");
    setErrorMsg(null);
    try {
      const fullEvents = await fetchAllFilteredEvents();
      await downloadWorkshopReportExcel({
        companyName: settings.companyName,
        workshopName: settings.workshopName,
        dateLabel: activeDateLabel,
        cameraLabel: activeCameraLabel,
        durationSourceLabel,
        generatedAtLabel: formatGeneratedNow(),
        durations,
        classBreakdown,
        classOrder: CLASS_META.map((c) => ({ key: c.key, label: c.label })),
        events: fullEvents,
      });
    } catch {
      setErrorMsg("Gagal membuat file Excel laporan.");
    } finally {
      setExportingType(null);
    }
  };

  const handleExportPdf = async () => {
    setExportingType("pdf");
    setErrorMsg(null);
    try {
      const fullEvents = await fetchAllFilteredEvents();
      setPrintEvents(fullEvents);
      setPrintedAtLabel(formatGeneratedNow());

      const prevTitle = document.title;
      const slug = sanitizeReportFilenameSlug(activeDateLabel) || "workshop";
      document.title = `Laporan-Produktivitas-RAYIP-${slug}`;

      const restoreTitle = () => {
        document.title = prevTitle;
      };
      window.addEventListener("afterprint", restoreTitle, { once: true });

      requestAnimationFrame(() => {
        setTimeout(() => {
          window.print();
          setExportingType(null);
          setTimeout(restoreTitle, 1500);
        }, 80);
      });
    } catch {
      setErrorMsg("Gagal menyiapkan tampilan cetak PDF.");
      setExportingType(null);
    }
  };

  const renderEventRows = (
    rows: ReportEventRow[],
    showIndexColumn = false
  ) =>
    rows.map((evt, idx) => {
      const displayTime = evt.timestampIso
        ? formatLocalTimeString(new Date(evt.timestampIso))
        : evt.timestamp;
      return (
        <tr
          key={`${showIndexColumn ? "print" : "web"}-${evt.id}`}
          className="hover:bg-[#fafafa] print:even:bg-[#fafafa]"
        >
          {showIndexColumn && (
            <td className="py-1.5 px-2 font-mono text-[#737373] tabular-nums text-center">
              {idx + 1}
            </td>
          )}
          <td className="py-2 print:py-2 print:px-2 font-mono text-[#737373] tabular-nums whitespace-nowrap">
            {evt.date}
          </td>
          <td className="py-2 print:py-2 print:px-2 font-mono text-[#525252] tabular-nums whitespace-nowrap">
            {displayTime}
          </td>
          <td className="py-2 print:py-2 print:px-2 text-[#525252] whitespace-nowrap">
            {evt.cameraName}
          </td>
          <td className="py-2 print:py-2 print:px-2 font-mono text-[#737373] tabular-nums whitespace-nowrap">
            {evt.trackId ?? "-"}
          </td>
          <td className="py-2 print:py-2 print:px-2 font-medium text-[#171717]">
            <span className="inline-flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: evt.zoneColor }}
              />
              <span>{evt.zoneLabel}</span>
            </span>
          </td>
          <td className="py-2 print:py-2 print:px-2 font-medium whitespace-nowrap">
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
          <td className="py-2 print:py-2 print:px-2 text-right font-mono text-[#525252] tabular-nums whitespace-nowrap">
            {Math.round(evt.confidence * 100)}%
          </td>
        </tr>
      );
    });

  return (
    <DashboardShell>
      <div className="space-y-4 print:space-y-5 print:w-full print:box-border">
        {/* Print-only Report Masthead & Summary KPIs */}
        <div className="hidden print:block space-y-3.5 pb-4 border-b-2 border-[#171717]">
          <div className="flex items-start justify-between gap-6">
            <div className="space-y-1 min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-widest text-[#737373]">
                {settings.companyName} · {settings.workshopName}
              </div>
              <h1 className="text-xl font-bold text-[#171717] tracking-tight">
                Laporan Produktivitas &amp; Aktivitas Workshop
              </h1>
              <div className="text-[11px] text-[#525252]">
                Periode:{" "}
                <span className="font-semibold text-[#171717]">
                  {activeDateLabel}
                </span>{" "}
                · Kamera:{" "}
                <span className="font-semibold text-[#171717]">
                  {activeCameraLabel}
                </span>{" "}
                · Sumber:{" "}
                <span className="font-medium text-[#171717]">
                  {durationSourceLabel}
                </span>
              </div>
            </div>
            <div className="text-right shrink-0 space-y-1">
              <div className="inline-block px-2.5 py-0.5 rounded bg-[#171717] text-white text-[10px] font-semibold tracking-wide">
                RAYIP REPORT
              </div>
              {printedAtLabel && (
                <div className="text-[10px] text-[#737373] whitespace-nowrap">
                  Dicetak: {printedAtLabel}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 pt-1">
            <div className="rounded-md border border-[#d4d4d8] bg-[#fafafa] px-3.5 py-2.5">
              <div className="text-[10px] text-[#737373]">Total Zona</div>
              <div className="text-sm font-bold text-[#171717] tabular-nums mt-0.5">
                {summaryTotals.zoneCount} zona
              </div>
            </div>
            <div className="rounded-md border border-[#d4d4d8] bg-[#fafafa] px-3.5 py-2.5">
              <div className="text-[10px] text-[#737373]">Total Repairing</div>
              <div className="text-sm font-bold text-[#0089b6] tabular-nums mt-0.5">
                {formatDurationID(summaryTotals.repairingMinutes)}
              </div>
            </div>
            <div className="rounded-md border border-[#d4d4d8] bg-[#fafafa] px-3.5 py-2.5">
              <div className="text-[10px] text-[#737373]">
                Idle / Not Repairing
              </div>
              <div className="text-sm font-bold text-[#525252] tabular-nums mt-0.5">
                {formatDurationID(summaryTotals.notRepairingMinutes)}
              </div>
            </div>
            <div className="rounded-md border border-[#d4d4d8] bg-[#fafafa] px-3.5 py-2.5">
              <div className="text-[10px] text-[#737373]">
                Efisiensi Rata-rata
              </div>
              <div className="text-sm font-bold text-[#171717] tabular-nums mt-0.5">
                {summaryTotals.efficiencyPct}% ({summaryTotals.totalEvents} event)
              </div>
            </div>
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
                    disabled={
                      exportingType !== null ||
                      (durations.length === 0 && events.length === 0)
                    }
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-black/[0.08] bg-white text-[#171717] hover:bg-[#f4f4f5] transition-colors duration-150 cursor-pointer disabled:opacity-50"
                  >
                    {exportingType === "pdf" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                    ) : (
                      <Printer className="w-3.5 h-3.5" strokeWidth={1.5} />
                    )}
                    <span>
                      {exportingType === "pdf" ? "Menyiapkan..." : "Export PDF"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    disabled={
                      exportingType !== null ||
                      (durations.length === 0 && events.length === 0)
                    }
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171717] text-white hover:bg-[#262626] transition-colors duration-150 cursor-pointer disabled:opacity-50"
                  >
                    {exportingType === "excel" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                    ) : (
                      <FileSpreadsheet className="w-3.5 h-3.5" strokeWidth={1.5} />
                    )}
                    <span>
                      {exportingType === "excel" ? "Menyiapkan..." : "Export Excel"}
                    </span>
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
                  setPrintEvents(null);
                  if (val !== "all" && val !== "latest") {
                    setSelectedDate(val);
                  }
                }}
                className="h-8 px-2.5 rounded-md border border-black/[0.10] bg-white text-[#171717] font-mono outline-none focus:border-[#f18f38] cursor-pointer"
              >
                {(availableDates.length > 0
                  ? availableDates
                  : [activeDateLabel]
                ).map((d) => (
                  <option key={d} value={d}>
                    {d} (Hari Ini)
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
                  setPrintEvents(null);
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
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-4 print-avoid-break print:border-[#d4d4d8] print:p-4">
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

          <div className="flex items-center gap-1.5 text-xs text-[#737373] pt-1 print:hidden">
            <Info
              className="w-3.5 h-3.5 text-[#737373] shrink-0"
              strokeWidth={1.5}
            />
            <span>Menampilkan data real dari database Neon PostgreSQL</span>
          </div>
        </div>

        {/* 4-Class Activity Distribution from Real Events */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3 print-avoid-break print:border-[#d4d4d8] print:p-4 print:space-y-3.5">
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

          <div className="grid grid-cols-2 sm:grid-cols-5 print:grid-cols-5 divide-y sm:divide-y-0 print:divide-y-0 sm:divide-x print:divide-x divide-black/[0.08] border border-black/[0.08] print:border-[#d4d4d8] rounded-md overflow-hidden bg-[#fafafa] text-xs">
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
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3 print:border-0 print:rounded-none print:p-0 print:pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
              <Clock className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
              <span className="tabular-nums">
                Riwayat event deteksi ({totalEvents})
              </span>
            </div>
            <span className="hidden print:inline text-[11px] font-mono text-[#525252] tabular-nums">
              Menampilkan {printableEvents.length} dari {totalEvents} event
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5 text-xs print:hidden">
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
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-xs border-collapse print:border print:border-[#d4d4d8]">
                <thead>
                  <tr className="border-b border-black/[0.08] print:border-b print:border-[#d4d4d8] print:bg-[#f4f4f5] text-[#737373] print:text-[#171717] text-left">
                    <th className="hidden print:table-cell py-2 px-2 font-semibold text-center w-9">
                      No
                    </th>
                    <th className="py-2 print:py-2 print:px-2 font-medium print:font-semibold">
                      Tanggal
                    </th>
                    <th className="py-2 print:py-2 print:px-2 font-medium print:font-semibold">
                      Waktu
                    </th>
                    <th className="py-2 print:py-2 print:px-2 font-medium print:font-semibold">
                      Kamera
                    </th>
                    <th className="py-2 print:py-2 print:px-2 font-medium print:font-semibold">
                      Track ID
                    </th>
                    <th className="py-2 print:py-2 print:px-2 font-medium print:font-semibold">
                      Zona
                    </th>
                    <th className="py-2 print:py-2 print:px-2 font-medium print:font-semibold">
                      Kelas
                    </th>
                    <th className="py-2 print:py-2 print:px-2 font-medium print:font-semibold text-right">
                      Confidence
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] print:hidden">
                  {renderEventRows(events, false)}
                </tbody>
                <tbody className="hidden print:table-row-group divide-y divide-black/[0.08]">
                  {renderEventRows(printableEvents, true)}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Print-only Document Footer */}
        <div className="hidden print:flex items-center justify-between text-[10px] text-[#737373] border-t border-black/15 pt-2">
          <span>
            RAYIP Vision Analytics · {settings.companyName} ({settings.workshopName})
          </span>
          <span>
            Filter: {activeDateLabel} · {activeCameraLabel}
          </span>
        </div>
      </div>
    </DashboardShell>
  );
}

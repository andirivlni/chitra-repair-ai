"use client";

import React from "react";
import { BarChart3, Clock, Download, Info } from "lucide-react";
import { DashboardShell } from "@/components/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import { useWorkshop } from "@/context/WorkshopContext";
import { formatDurationID } from "@/lib/mock-data";

export default function LaporanPage() {
  const { can } = useAuth();
  const { durationByShift, events, selectedShift, selectedDate } =
    useWorkshop();
  const shiftDurations = durationByShift[selectedShift] ?? [];

  const handleExportCsv = () => {
    const header = "Zona,Shift,Tanggal,Repairing (Menit),Not Repairing (Menit),Rasio (%)\n";
    const rows = shiftDurations
      .map((r) => {
        const total = r.repairingMinutes + r.notRepairingMinutes;
        const ratio = total > 0 ? Math.round((r.repairingMinutes / total) * 100) : 0;
        return `"${r.zoneLabel}","${selectedShift}","${selectedDate}",${r.repairingMinutes},${r.notRepairingMinutes},${ratio}`;
      })
      .join("\n");

    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `laporan-repair-${selectedDate}-${selectedShift.replace(/\s+/g, "-").toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-medium text-[#171717] tracking-[-0.01em] tabular-nums">
              Laporan Aktivitas & Durasi · {selectedShift} ({selectedDate})
            </h2>
            <p className="text-xs text-[#737373] mt-0.5">
              Ringkasan durasi Repairing vs Not Repairing per zona dan riwayat deteksi
            </p>
          </div>
          {can("reports:export") ? (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#171717] text-white hover:bg-[#262626] transition-colors duration-150 cursor-pointer"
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

        {/* Visual Bar Breakdown */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
            <BarChart3 className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
            <span>Proporsi durasi per zona</span>
          </div>

          <div className="space-y-4">
            {shiftDurations.map((row) => {
              const total = row.repairingMinutes + row.notRepairingMinutes;
              const repairPct =
                total > 0 ? Math.round((row.repairingMinutes / total) * 100) : 0;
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

          <div className="flex items-center gap-1.5 text-xs text-[#737373] pt-1">
            <Info className="w-3.5 h-3.5 text-[#737373] shrink-0" strokeWidth={1.5} />
            <span>
              Agregasi laporan menarik riwayat durasi per tanggal dan shift dari database
            </span>
          </div>
        </div>

        {/* Full Event Log */}
        <div className="bg-white rounded-lg border border-black/[0.08] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-[#171717]">
            <Clock className="w-4 h-4 text-[#737373]" strokeWidth={1.5} />
            <span className="tabular-nums">Riwayat event deteksi ({events.length})</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-black/[0.08] text-[#737373] text-left">
                  <th className="py-2 font-medium">Waktu</th>
                  <th className="py-2 font-medium">Track ID</th>
                  <th className="py-2 font-medium">Zona</th>
                  <th className="py-2 font-medium">Kelas</th>
                  <th className="py-2 font-medium text-right">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05]">
                {events.map((evt) => (
                  <tr key={evt.id} className="hover:bg-[#fafafa]">
                    <td className="py-2 font-mono text-[#525252] tabular-nums">
                      {evt.timestamp}
                    </td>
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
                            : "text-[#525252]"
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
        </div>
      </div>
    </DashboardShell>
  );
}


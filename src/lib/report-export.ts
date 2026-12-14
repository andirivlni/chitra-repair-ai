import type ExcelJS from "exceljs";
import { formatLocalTimeString } from "./date-utils.ts";
import { formatDurationID } from "./mock-data.ts";

export interface ExportDurationRow {
  zoneId: string;
  zoneLabel: string;
  zoneColor: string;
  cameraId: string;
  cameraName: string;
  repairingMinutes: number;
  notRepairingMinutes: number;
}

export interface ExportEventRow {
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

export interface ReportClassMeta {
  key: string;
  label: string;
}

export interface ReportExportPayload {
  companyName: string;
  workshopName: string;
  dateLabel: string;
  cameraLabel: string;
  durationSourceLabel: string;
  generatedAtLabel: string;
  durations: ExportDurationRow[];
  classBreakdown: Record<string, number>;
  classOrder: ReportClassMeta[];
  events: ExportEventRow[];
}

export interface ReportSummaryTotals {
  zoneCount: number;
  repairingMinutes: number;
  notRepairingMinutes: number;
  totalMinutes: number;
  efficiencyPct: number;
  totalEvents: number;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFE4E4E7" } },
  left: { style: "thin", color: { argb: "FFE4E4E7" } },
  bottom: { style: "thin", color: { argb: "FFE4E4E7" } },
  right: { style: "thin", color: { argb: "FFE4E4E7" } },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF18181B" },
};

const BANNER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF111113" },
};

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF4F4F5" },
};

const ZEBRA_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFAFAFA" },
};

export function computeReportSummaryTotals(
  durations: ExportDurationRow[],
  classBreakdown: Record<string, number>,
  fallbackEventCount: number
): ReportSummaryTotals {
  let repairingMinutes = 0;
  let notRepairingMinutes = 0;

  for (const row of durations) {
    repairingMinutes += Math.max(0, row.repairingMinutes || 0);
    notRepairingMinutes += Math.max(0, row.notRepairingMinutes || 0);
  }

  const totalMinutes = repairingMinutes + notRepairingMinutes;
  const efficiencyPct =
    totalMinutes > 0 ? Math.round((repairingMinutes / totalMinutes) * 100) : 0;

  const breakdownSum = Object.values(classBreakdown).reduce(
    (acc, val) => acc + (val || 0),
    0
  );

  return {
    zoneCount: durations.length,
    repairingMinutes,
    notRepairingMinutes,
    totalMinutes,
    efficiencyPct,
    totalEvents: breakdownSum > 0 ? breakdownSum : fallbackEventCount,
  };
}

export function sanitizeReportFilenameSlug(dateLabel: string): string {
  return dateLabel
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .toLowerCase();
}

function autoFitWorksheetColumns(
  sheet: ExcelJS.Worksheet,
  minWidths: number[] = []
): void {
  sheet.columns.forEach((col, idx) => {
    let maxLen = minWidths[idx] ?? 10;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      // Skip wide merged banner rows when sizing data columns
      if (cell.isMerged && Number(cell.row) <= 2) return;
      const val = cell.value;
      const text =
        val == null
          ? ""
          : typeof val === "object" && "richText" in val
          ? val.richText.map((r) => r.text).join("")
          : String(val);
      const len = text.length;
      if (len > maxLen) {
        maxLen = len;
      }
    });
    col.width = Math.min(48, Math.max(minWidths[idx] ?? 10, maxLen + 4));
  });
}

function styleTableHeaderRow(row: ExcelJS.Row, colCount: number): void {
  row.height = 24;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: "middle", horizontal: c === 1 ? "center" : "left" };
    cell.border = THIN_BORDER;
  }
}

function styleDataRow(
  row: ExcelJS.Row,
  colCount: number,
  isAlt: boolean,
  numericCols: number[] = [],
  centerCols: number[] = []
): void {
  row.height = 20;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = { size: 10, color: { argb: "FF171717" } };
    if (isAlt) cell.fill = ZEBRA_FILL;
    cell.border = THIN_BORDER;
    const horizontal = centerCols.includes(c)
      ? "center"
      : numericCols.includes(c)
      ? "right"
      : "left";
    cell.alignment = { vertical: "middle", horizontal };
  }
}

/**
 * Builds a styled multi-sheet Excel workbook (.xlsx) with zone durations,
 * class breakdown, and full event history.
 */
export async function buildWorkshopReportWorkbook(
  payload: ReportExportPayload
): Promise<ExcelJS.Workbook> {
  const ExcelJSModule = (await import("exceljs")).default;
  const workbook = new ExcelJSModule.Workbook();
  workbook.creator = "RAYIP Vision Analytics";
  workbook.created = new Date();

  const summary = computeReportSummaryTotals(
    payload.durations,
    payload.classBreakdown,
    payload.events.length
  );

  // Sheet 1: Ringkasan & Zona
  const wsSummary = workbook.addWorksheet("Ringkasan & Zona", {
    views: [{ state: "frozen", ySplit: 8 }],
  });

  wsSummary.mergeCells("A1:J1");
  const titleCell = wsSummary.getCell("A1");
  titleCell.value = `RAYIP — Laporan Produktivitas Workshop (${payload.dateLabel})`;
  titleCell.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  titleCell.fill = BANNER_FILL;
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsSummary.getRow(1).height = 28;

  wsSummary.mergeCells("A2:J2");
  const metaCell = wsSummary.getCell("A2");
  metaCell.value = `${payload.companyName} • ${payload.workshopName} | Kamera: ${payload.cameraLabel} | Sumber: ${payload.durationSourceLabel} | Dicetak: ${payload.generatedAtLabel}`;
  metaCell.font = { size: 9.5, color: { argb: "FF525252" } };
  metaCell.fill = SUBHEADER_FILL;
  metaCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsSummary.getRow(2).height = 20;

  wsSummary.getRow(3).height = 8;

  const kpiHeaders = [
    "Total Zona",
    "Total Repairing",
    "Total Idle",
    "Total Durasi",
    "Efisiensi Rata-rata",
    "Total Event Deteksi",
  ];
  const kpiValues = [
    summary.zoneCount,
    formatDurationID(summary.repairingMinutes),
    formatDurationID(summary.notRepairingMinutes),
    formatDurationID(summary.totalMinutes),
    `${summary.efficiencyPct}%`,
    summary.totalEvents,
  ];
  const kpiHeaderRow = wsSummary.getRow(4);
  kpiHeaderRow.height = 19;
  const kpiValueRow = wsSummary.getRow(5);
  kpiValueRow.height = 22;

  kpiHeaders.forEach((label, idx) => {
    const col = idx + 1;
    const hCell = kpiHeaderRow.getCell(col);
    hCell.value = label;
    hCell.font = { bold: true, size: 9, color: { argb: "FF525252" } };
    hCell.fill = SUBHEADER_FILL;
    hCell.alignment = { vertical: "middle", horizontal: "center" };
    hCell.border = THIN_BORDER;

    const vCell = kpiValueRow.getCell(col);
    vCell.value = kpiValues[idx];
    vCell.font = { bold: true, size: 11, color: { argb: "FF171717" } };
    vCell.alignment = { vertical: "middle", horizontal: "center" };
    vCell.border = THIN_BORDER;
  });

  wsSummary.getRow(6).height = 10;

  const zoneSectionTitle = wsSummary.getCell("A7");
  zoneSectionTitle.value = "Proporsi Durasi per Zona";
  zoneSectionTitle.font = { bold: true, size: 11, color: { argb: "FF171717" } };
  wsSummary.getRow(7).height = 20;

  const zoneHeaders = [
    "No",
    "Zona",
    "Kamera",
    "Tanggal",
    "Repairing (Menit)",
    "Durasi Repairing",
    "Idle / Not Repairing (Menit)",
    "Durasi Idle",
    "Total (Menit)",
    "Efisiensi (%)",
  ];
  const zoneHeaderRow = wsSummary.getRow(8);
  zoneHeaders.forEach((h, i) => {
    zoneHeaderRow.getCell(i + 1).value = h;
  });
  styleTableHeaderRow(zoneHeaderRow, zoneHeaders.length);
  [5, 7, 9, 10].forEach((c) => {
    zoneHeaderRow.getCell(c).alignment = {
      vertical: "middle",
      horizontal: "right",
    };
  });

  let rowIdx = 9;
  payload.durations.forEach((r, idx) => {
    const total = r.repairingMinutes + r.notRepairingMinutes;
    const ratio = total > 0 ? Math.round((r.repairingMinutes / total) * 100) : 0;
    const row = wsSummary.getRow(rowIdx);
    row.values = [
      idx + 1,
      r.zoneLabel,
      r.cameraName,
      payload.dateLabel,
      r.repairingMinutes,
      formatDurationID(r.repairingMinutes),
      r.notRepairingMinutes,
      formatDurationID(r.notRepairingMinutes),
      total,
      ratio,
    ];
    styleDataRow(row, zoneHeaders.length, idx % 2 === 1, [5, 7, 9, 10], [1, 4]);
    row.getCell(5).numFmt = "#,##0";
    row.getCell(7).numFmt = "#,##0";
    row.getCell(9).numFmt = "#,##0";
    row.getCell(10).numFmt = '0"%"';
    rowIdx += 1;
  });

  if (payload.durations.length > 0) {
    const totalRow = wsSummary.getRow(rowIdx);
    totalRow.values = [
      "",
      "TOTAL KESELURUHAN",
      `${payload.durations.length} zona`,
      payload.dateLabel,
      summary.repairingMinutes,
      formatDurationID(summary.repairingMinutes),
      summary.notRepairingMinutes,
      formatDurationID(summary.notRepairingMinutes),
      summary.totalMinutes,
      summary.efficiencyPct,
    ];
    totalRow.height = 22;
    for (let c = 1; c <= zoneHeaders.length; c += 1) {
      const cell = totalRow.getCell(c);
      cell.font = { bold: true, size: 10, color: { argb: "FF171717" } };
      cell.fill = SUBHEADER_FILL;
      cell.border = THIN_BORDER;
      cell.alignment = {
        vertical: "middle",
        horizontal: [5, 7, 9, 10].includes(c)
          ? "right"
          : c === 4
          ? "center"
          : "left",
      };
    }
    totalRow.getCell(5).numFmt = "#,##0";
    totalRow.getCell(7).numFmt = "#,##0";
    totalRow.getCell(9).numFmt = "#,##0";
    totalRow.getCell(10).numFmt = '0"%"';
  } else {
    const emptyRow = wsSummary.getRow(rowIdx);
    wsSummary.mergeCells(`A${rowIdx}:J${rowIdx}`);
    emptyRow.getCell(1).value =
      "Belum ada data durasi tercatat untuk filter tanggal/kamera ini.";
    emptyRow.getCell(1).font = { italic: true, size: 10, color: { argb: "FF737373" } };
    emptyRow.height = 22;
  }

  autoFitWorksheetColumns(wsSummary, [6, 22, 16, 16, 19, 18, 25, 16, 14, 14]);

  // Sheet 2: Distribusi Kelas
  const wsClasses = workbook.addWorksheet("Distribusi Kelas", {
    views: [{ state: "frozen", ySplit: 4 }],
  });

  wsClasses.mergeCells("A1:D1");
  wsClasses.getCell("A1").value = `Distribusi Kelas Deteksi AI (${payload.dateLabel})`;
  wsClasses.getCell("A1").font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
  wsClasses.getCell("A1").fill = BANNER_FILL;
  wsClasses.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsClasses.getRow(1).height = 26;

  wsClasses.mergeCells("A2:D2");
  wsClasses.getCell("A2").value = `Kamera: ${payload.cameraLabel} | Total Event: ${summary.totalEvents}`;
  wsClasses.getCell("A2").font = { size: 9.5, color: { argb: "FF525252" } };
  wsClasses.getCell("A2").fill = SUBHEADER_FILL;
  wsClasses.getCell("A2").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsClasses.getRow(2).height = 20;
  wsClasses.getRow(3).height = 8;

  const classHeaders = ["No", "Kelas Aktivitas", "Jumlah Event", "Persentase (%)"];
  const classHeaderRow = wsClasses.getRow(4);
  classHeaders.forEach((h, i) => {
    classHeaderRow.getCell(i + 1).value = h;
  });
  styleTableHeaderRow(classHeaderRow, classHeaders.length);
  [3, 4].forEach((c) => {
    classHeaderRow.getCell(c).alignment = {
      vertical: "middle",
      horizontal: "right",
    };
  });

  let clsRowIdx = 5;
  payload.classOrder.forEach((cls, idx) => {
    const count = payload.classBreakdown[cls.key] ?? 0;
    const pct =
      summary.totalEvents > 0
        ? Math.round((count / summary.totalEvents) * 100)
        : 0;
    const row = wsClasses.getRow(clsRowIdx);
    row.values = [idx + 1, cls.label, count, pct];
    styleDataRow(row, classHeaders.length, idx % 2 === 1, [3, 4], [1]);
    row.getCell(3).numFmt = "#,##0";
    row.getCell(4).numFmt = '0"%"';
    clsRowIdx += 1;
  });

  const clsTotalRow = wsClasses.getRow(clsRowIdx);
  clsTotalRow.values = [
    "",
    "TOTAL",
    summary.totalEvents,
    summary.totalEvents > 0 ? 100 : 0,
  ];
  clsTotalRow.height = 22;
  for (let c = 1; c <= classHeaders.length; c += 1) {
    const cell = clsTotalRow.getCell(c);
    cell.font = { bold: true, size: 10, color: { argb: "FF171717" } };
    cell.fill = SUBHEADER_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = {
      vertical: "middle",
      horizontal: [3, 4].includes(c) ? "right" : "left",
    };
  }
  clsTotalRow.getCell(3).numFmt = "#,##0";
  clsTotalRow.getCell(4).numFmt = '0"%"';
  autoFitWorksheetColumns(wsClasses, [6, 24, 16, 16]);

  // Sheet 3: Riwayat Deteksi
  const wsEvents = workbook.addWorksheet("Riwayat Deteksi", {
    views: [{ state: "frozen", ySplit: 4 }],
  });

  wsEvents.mergeCells("A1:H1");
  wsEvents.getCell("A1").value = `Riwayat Event Deteksi (${payload.dateLabel})`;
  wsEvents.getCell("A1").font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
  wsEvents.getCell("A1").fill = BANNER_FILL;
  wsEvents.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsEvents.getRow(1).height = 26;

  wsEvents.mergeCells("A2:H2");
  wsEvents.getCell("A2").value = `${payload.companyName} • ${payload.workshopName} | Kamera: ${payload.cameraLabel} | Baris diekspor: ${payload.events.length}`;
  wsEvents.getCell("A2").font = { size: 9.5, color: { argb: "FF525252" } };
  wsEvents.getCell("A2").fill = SUBHEADER_FILL;
  wsEvents.getCell("A2").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsEvents.getRow(2).height = 20;
  wsEvents.getRow(3).height = 8;

  const evtHeaders = [
    "No",
    "Tanggal",
    "Waktu",
    "Kamera",
    "Track ID",
    "Zona",
    "Kelas Aktivitas",
    "Confidence (%)",
  ];
  const evtHeaderRow = wsEvents.getRow(4);
  evtHeaders.forEach((h, i) => {
    evtHeaderRow.getCell(i + 1).value = h;
  });
  styleTableHeaderRow(evtHeaderRow, evtHeaders.length);
  evtHeaderRow.getCell(8).alignment = { vertical: "middle", horizontal: "right" };
  wsEvents.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: Math.max(4, 4 + payload.events.length), column: evtHeaders.length },
  };

  payload.events.forEach((evt, idx) => {
    const timeStr = evt.timestampIso
      ? formatLocalTimeString(new Date(evt.timestampIso))
      : evt.timestamp;
    const row = wsEvents.getRow(5 + idx);
    row.values = [
      idx + 1,
      evt.date,
      timeStr,
      evt.cameraName,
      evt.trackId ?? "-",
      evt.zoneLabel,
      evt.label,
      Math.round((evt.confidence || 0) * 100),
    ];
    styleDataRow(row, evtHeaders.length, idx % 2 === 1, [8], [1, 2, 3, 5]);
    row.getCell(8).numFmt = '0"%"';
  });

  autoFitWorksheetColumns(wsEvents, [6, 14, 12, 14, 12, 22, 18, 16]);

  return workbook;
}

/**
 * Generates and downloads a formatted .xlsx workbook in the browser.
 */
export async function downloadWorkshopReportExcel(
  payload: ReportExportPayload
): Promise<void> {
  const workbook = await buildWorkshopReportWorkbook(payload);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const slug = sanitizeReportFilenameSlug(payload.dateLabel) || "workshop";
  a.href = url;
  a.download = `Laporan-Produktivitas-RAYIP-${slug}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

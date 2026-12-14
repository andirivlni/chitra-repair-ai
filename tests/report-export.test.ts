import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildWorkshopReportWorkbook,
  computeReportSummaryTotals,
  sanitizeReportFilenameSlug,
} from "../src/lib/report-export.ts";

describe("report-export", () => {
  it("computes zone duration totals, efficiency, and event counts", () => {
    const totals = computeReportSummaryTotals(
      [
        {
          zoneId: "z1",
          zoneLabel: "Z1 • Area IZ1",
          zoneColor: "#0089b6",
          cameraId: "cctv-01",
          cameraName: "CCTV 01",
          repairingMinutes: 3,
          notRepairingMinutes: 4,
        },
        {
          zoneId: "z2",
          zoneLabel: "Z2 • Area IZ2",
          zoneColor: "#10b981",
          cameraId: "cctv-02",
          cameraName: "CCTV 02",
          repairingMinutes: 5,
          notRepairingMinutes: 0,
        },
      ],
      {
        Repairing: 39,
        "Moving Tire": 0,
        Sweeping: 0,
        "Not Working": 0,
        "Not Repairing": 0,
      },
      0
    );

    assert.equal(totals.zoneCount, 2);
    assert.equal(totals.repairingMinutes, 8);
    assert.equal(totals.notRepairingMinutes, 4);
    assert.equal(totals.totalMinutes, 12);
    assert.equal(totals.efficiencyPct, 67);
    assert.equal(totals.totalEvents, 39);
  });

  it("sanitizes filename date slugs safely", () => {
    assert.equal(sanitizeReportFilenameSlug("2026-12-14"), "2026-12-14");
    assert.equal(sanitizeReportFilenameSlug("Semua Tanggal"), "semua-tanggal");
    assert.equal(sanitizeReportFilenameSlug("2026/12/14?"), "20261214");
  });

  it("builds a 3-sheet styled .xlsx workbook without truncation or mojibake", async () => {
    const workbook = await buildWorkshopReportWorkbook({
      companyName: "PT Chitra Paratama",
      workshopName: "Workshop Repair",
      dateLabel: "2026-12-14",
      cameraLabel: "Semua Kamera",
      durationSourceLabel: "Sinkron Rekap & DetectionEvent",
      generatedAtLabel: "14 Des 2026, 09.40",
      durations: [
        {
          zoneId: "z1",
          zoneLabel: "Z1 • Area IZ1",
          zoneColor: "#0089b6",
          cameraId: "cctv-01",
          cameraName: "CCTV 01",
          repairingMinutes: 3,
          notRepairingMinutes: 4,
        },
      ],
      classBreakdown: {
        Repairing: 2,
        "Moving Tire": 1,
        Sweeping: 0,
        "Not Working": 0,
        "Not Repairing": 0,
      },
      classOrder: [
        { key: "Repairing", label: "Repairing" },
        { key: "Moving Tire", label: "Moving Tire" },
        { key: "Sweeping", label: "Sweeping" },
        { key: "Not Working", label: "Not Working" },
        { key: "Not Repairing", label: "Not Repairing" },
      ],
      events: [
        {
          id: "evt-1",
          timestamp: "09:37:28",
          date: "2026-12-14",
          cameraId: "cctv-01",
          cameraName: "CCTV 01",
          zoneId: "z1",
          zoneLabel: "Z1 • Area IZ1",
          zoneColor: "#0089b6",
          label: "Repairing",
          confidence: 0.84,
          trackId: "T-04",
        },
      ],
    });

    assert.deepEqual(
      workbook.worksheets.map((ws) => ws.name),
      ["Ringkasan & Zona", "Distribusi Kelas", "Riwayat Deteksi"]
    );

    const summarySheet = workbook.getWorksheet("Ringkasan & Zona");
    assert.ok(summarySheet);
    assert.equal(summarySheet.getCell("B9").value, "Z1 • Area IZ1");
    assert.equal(summarySheet.getCell("D9").value, "2026-12-14");
    assert.ok((summarySheet.getColumn("D").width ?? 0) >= 14);
    assert.ok((summarySheet.getColumn("E").width ?? 0) >= 19);

    const eventsSheet = workbook.getWorksheet("Riwayat Deteksi");
    assert.ok(eventsSheet);
    assert.equal(eventsSheet.getCell("F5").value, "Z1 • Area IZ1");
    assert.equal(eventsSheet.getCell("H5").value, 84);

    const buffer = await workbook.xlsx.writeBuffer();
    assert.ok(buffer.byteLength > 1000);
  });
});

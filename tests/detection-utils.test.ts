import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  insertLongestEdgePoint,
  insertPolygonPoint,
  removePolygonPoint,
  resolveBoxZone,
  summarizeDetections,
} from "../src/lib/detection-utils.ts";
import type { DetectionBox, Zone } from "../src/types/workshop.ts";

const sampleZones: Zone[] = [
  {
    id: "z1",
    code: "Z1",
    name: "Repair Bay 1",
    color: "#38bdf8",
    cameraId: "cctv-01",
    points: [
      { x: 10, y: 10 },
      { x: 50, y: 10 },
      { x: 50, y: 80 },
      { x: 10, y: 80 },
    ],
  },
];

describe("detection-utils", () => {
  it("resolves detection box into polygon zone or explicit zoneId", () => {
    const insideBox: DetectionBox = {
      id: "b1",
      trackId: "1",
      zoneId: "",
      label: "Repairing",
      confidence: 0.9,
      x: 20,
      y: 20,
      w: 10,
      h: 20,
    };
    assert.equal(resolveBoxZone(insideBox, sampleZones)?.id, "z1");

    const explicitBox: DetectionBox = {
      ...insideBox,
      zoneId: "z1",
      x: 80,
      y: 80,
    };
    assert.equal(resolveBoxZone(explicitBox, sampleZones)?.id, "z1");
  });

  it("summarizes activity counts and repairing efficiency ratio", () => {
    const boxes: DetectionBox[] = [
      {
        id: "1",
        trackId: "1",
        zoneId: "z1",
        label: "Repairing",
        confidence: 0.9,
        x: 20,
        y: 20,
        w: 10,
        h: 20,
      },
      {
        id: "2",
        trackId: "2",
        zoneId: "z1",
        label: "Repairing",
        confidence: 0.85,
        x: 30,
        y: 20,
        w: 10,
        h: 20,
      },
      {
        id: "3",
        trackId: "3",
        zoneId: "z1",
        label: "Moving Tire",
        confidence: 0.8,
        x: 40,
        y: 20,
        w: 10,
        h: 20,
      },
      {
        id: "4",
        trackId: "4",
        zoneId: "z1",
        label: "Not Repairing",
        confidence: 0.78,
        x: 45,
        y: 20,
        w: 10,
        h: 20,
      },
    ];

    const summary = summarizeDetections(boxes);
    assert.deepEqual(summary, {
      total: 4,
      repairing: 2,
      movingTire: 1,
      sweeping: 0,
      notWorking: 1,
      ratio: 50,
    });
    assert.equal(summarizeDetections([]).ratio, 0);
  });

  it("supports adding and removing polygon points while preserving at least 3 vertices", () => {
    const rect = [
      { x: 10, y: 10 },
      { x: 50, y: 10 },
      { x: 50, y: 50 },
      { x: 10, y: 50 },
    ];
    const fivePts = insertPolygonPoint(rect, 0);
    assert.equal(fivePts.length, 5);
    assert.deepEqual(fivePts[1], { x: 30, y: 10 });

    const sixPts = insertLongestEdgePoint(fivePts);
    assert.equal(sixPts.length, 6);

    const reduced = removePolygonPoint(fivePts, 1);
    assert.equal(reduced.length, 4);

    const triangle = rect.slice(0, 3);
    assert.equal(removePolygonPoint(triangle, 0).length, 3);
  });
});

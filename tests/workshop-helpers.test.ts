import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_CAMERAS,
  DEFAULT_MODELS,
  DEFAULT_ZONES,
  formatDurationID,
} from "../src/lib/mock-data.ts";

describe("workshop mock/default helpers", () => {
  it("formats minutes into Indonesian hours/minutes string", () => {
    assert.equal(formatDurationID(0), "0j 0m");
    assert.equal(formatDurationID(45), "0j 45m");
    assert.equal(formatDurationID(60), "1j 0m");
    assert.equal(formatDurationID(320), "5j 20m");
  });

  it("keeps default zones consistent with default cameras and polygon bounds", () => {
    const camIds = new Set(DEFAULT_CAMERAS.map((c) => c.id));
    assert.ok(DEFAULT_ZONES.length > 0);
    for (const z of DEFAULT_ZONES) {
      assert.ok(camIds.has(z.cameraId), `Unknown cameraId ${z.cameraId}`);
      assert.ok(z.points.length >= 3, `Zone ${z.id} must have >= 3 points`);
      for (const pt of z.points) {
        assert.ok(pt.x >= 0 && pt.x <= 100);
        assert.ok(pt.y >= 0 && pt.y <= 100);
      }
    }
  });

  it("has exactly one active default AI model with valid thresholds", () => {
    const active = DEFAULT_MODELS.filter((m) => m.active);
    assert.equal(active.length, 1);
    for (const m of DEFAULT_MODELS) {
      assert.ok(m.confidenceThreshold > 0 && m.confidenceThreshold < 1);
      assert.ok(m.classes.length > 0);
    }
  });
});

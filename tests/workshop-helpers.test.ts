import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_WORKSHOP_TZ_OFFSET_MINUTES,
  formatLocalDateKey,
  formatLocalDateTimeClock,
  formatLocalTimeString,
  getLocalDayBoundsUtc,
  resolveTzOffset,
  toLocalDateKeyFromUtc,
  toLocalTimeStringFromUtc,
} from "../src/lib/date-utils.ts";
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

describe("date-utils", () => {
  it("formats local date key and UTC day bounds for UTC+8", () => {
    assert.equal(formatLocalDateKey(new Date(2026, 11, 10, 8, 0)), "2026-12-10");
    // UTC+8 => getTimezoneOffset() = -480
    const bounds = getLocalDayBoundsUtc("2026-12-10", -480);
    assert.equal(bounds.start.toISOString(), "2026-12-09T16:00:00.000Z");
    assert.equal(bounds.end.toISOString(), "2026-12-10T15:59:59.999Z");

    const sampleUtc = new Date("2026-12-10T00:34:00.000Z"); // 08:34:00 UTC+8
    assert.equal(toLocalDateKeyFromUtc(sampleUtc, -480), "2026-12-10");
    assert.equal(toLocalTimeStringFromUtc(sampleUtc, -480), "08:34:00");
  });

  it("defaults tzOffset to WITA (-480) and formats local time/clock strings", () => {
    assert.equal(DEFAULT_WORKSHOP_TZ_OFFSET_MINUTES, -480);
    assert.equal(resolveTzOffset(undefined), -480);
    assert.equal(resolveTzOffset(""), -480);
    assert.equal(resolveTzOffset("not-a-number"), -480);
    assert.equal(resolveTzOffset("-420"), -420);
    assert.equal(resolveTzOffset(-540), -540);

    const localSample = new Date(2026, 11, 11, 14, 53, 59);
    assert.equal(formatLocalTimeString(localSample), "14:53:59");
    assert.equal(formatLocalDateTimeClock(localSample), "11/12/2026 14:53:59");
  });
});

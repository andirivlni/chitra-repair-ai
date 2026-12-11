/**
 * Default workshop timezone offset in minutes (matching `Date.prototype.getTimezoneOffset()`):
 * WITA (Asia/Makassar, UTC+8) = -480.
 */
export const DEFAULT_WORKSHOP_TZ_OFFSET_MINUTES = -480;

export function resolveTzOffset(raw?: string | number | null): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(-840, Math.min(840, Math.trunc(raw)));
  }
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number.parseInt(raw.trim(), 10);
    if (Number.isFinite(parsed)) {
      return Math.max(-840, Math.min(840, Math.trunc(parsed)));
    }
  }
  return DEFAULT_WORKSHOP_TZ_OFFSET_MINUTES;
}

export function getBrowserTzOffsetMinutes(): number {
  if (typeof window === "undefined") {
    return DEFAULT_WORKSHOP_TZ_OFFSET_MINUTES;
  }
  return new Date().getTimezoneOffset();
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function formatLocalTimeString(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mi}:${ss}`;
}

export function formatLocalDateTimeClock(date: Date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy} ${formatLocalTimeString(date)}`;
}

/**
 * Computes UTC start/end timestamps corresponding to a local calendar day
 * (`YYYY-MM-DD`) given `Date.prototype.getTimezoneOffset()` (minutes).
 * For UTC+8, `tzOffsetMinutes` is -480, so 2026-12-10 00:00 local = 2026-12-09T16:00:00.000Z.
 */
export function getLocalDayBoundsUtc(
  dateKey: string,
  tzOffsetMinutes = 0
): { start: Date; end: Date } {
  const [y, m, d] = dateKey.split("-").map((n) => Number.parseInt(n, 10));
  const safeOffset = Number.isFinite(tzOffsetMinutes)
    ? Math.max(-840, Math.min(840, Math.trunc(tzOffsetMinutes)))
    : 0;
  const startUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) + safeOffset * 60_000;
  const endUtcMs =
    Date.UTC(y, m - 1, d, 23, 59, 59, 999) + safeOffset * 60_000;
  return {
    start: new Date(startUtcMs),
    end: new Date(endUtcMs),
  };
}

export function toLocalDateKeyFromUtc(
  utcDate: Date,
  tzOffsetMinutes = 0
): string {
  const safeOffset = Number.isFinite(tzOffsetMinutes)
    ? Math.max(-840, Math.min(840, Math.trunc(tzOffsetMinutes)))
    : 0;
  const shifted = new Date(utcDate.getTime() - safeOffset * 60_000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function toLocalTimeStringFromUtc(
  utcDate: Date,
  tzOffsetMinutes = 0
): string {
  const safeOffset = Number.isFinite(tzOffsetMinutes)
    ? Math.max(-840, Math.min(840, Math.trunc(tzOffsetMinutes)))
    : 0;
  const shifted = new Date(utcDate.getTime() - safeOffset * 60_000);
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mi = String(shifted.getUTCMinutes()).padStart(2, "0");
  const ss = String(shifted.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mi}:${ss}`;
}

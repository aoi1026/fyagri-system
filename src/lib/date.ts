import { formatInTimeZone, toZonedTime, fromZonedTime } from "date-fns-tz";
import { addDays, differenceInMinutes, startOfMonth, subMonths } from "date-fns";

export const TZ = process.env.APP_TZ ?? "Asia/Tokyo";

/**
 * The farm's "work date" is the JST calendar date, stored as a @db.Date column.
 *
 * Postgres `date` columns come back from Prisma as UTC-midnight Date objects, so
 * every conversion in this module goes through explicit UTC-midnight anchoring
 * rather than local-time formatting. Getting this wrong shifts a 06:00 JST
 * harvest onto the previous day, which would quietly corrupt every daily total.
 */

/** JST calendar date of an instant, as "YYYY-MM-DD". */
export function workDateKey(instant: Date = new Date()): string {
  return formatInTimeZone(instant, TZ, "yyyy-MM-dd");
}

/**
 * Convert a "YYYY-MM-DD" key into the UTC-midnight Date that Prisma stores in a
 * `@db.Date` column. Use this ONLY against date columns (`workDate`).
 *
 * For a `timestamp` column holding a real instant (`appliedAt`, `startedAt`,
 * `harvestedAt`) this is the wrong value: UTC midnight is 09:00 JST, so a
 * `gte` bound built from it silently drops that morning's records. Use
 * `dateKeyToInstant` there. The two functions exist separately because one name
 * serving both column types is exactly how that bug gets written.
 */
export function dateKeyToUtc(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

/**
 * Convert a "YYYY-MM-DD" JST work-date key into the instant JST midnight
 * actually is — the correct lower bound for a `timestamp` column.
 */
export function dateKeyToInstant(key: string): Date {
  return fromZonedTime(`${key}T00:00:00`, TZ);
}

/** UTC-midnight Date for the JST work date of an instant. */
export function workDate(instant: Date = new Date()): Date {
  return dateKeyToUtc(workDateKey(instant));
}

/** Read a @db.Date column back as a "YYYY-MM-DD" key. */
export function dateColumnToKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Inclusive start / exclusive end UTC-midnight bounds for a key range. */
export function dateRange(fromKey: string, toKey: string) {
  return { gte: dateKeyToUtc(fromKey), lt: addDays(dateKeyToUtc(toKey), 1) };
}

/** "YYYY-MM" period key for monthly rollups (inventory, MoM comparisons). */
export function periodKey(instant: Date = new Date()): string {
  return formatInTimeZone(instant, TZ, "yyyy-MM");
}

/** First and last work-date keys of a "YYYY-MM" period. */
export function periodBounds(period: string): { from: string; to: string } {
  const [y, m] = period.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

/** Previous "YYYY-MM" period, for 前月比. */
export function previousPeriod(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return formatInTimeZone(subMonths(new Date(Date.UTC(y, m - 1, 1)), 1), "UTC", "yyyy-MM");
}

/** Last N work-date keys ending today (oldest first) — for trend sparklines. */
export function recentDateKeys(n: number, endKey = workDateKey()): string[] {
  const end = dateKeyToUtc(endKey);
  return Array.from({ length: n }, (_, i) =>
    addDays(end, i - n + 1).toISOString().slice(0, 10),
  );
}

/** Clock time in JST, e.g. "14:05". */
export function clockJst(instant: Date): string {
  return formatInTimeZone(instant, TZ, "HH:mm");
}

/** Human date+time in JST, e.g. "8/13 14:05". */
export function stampJst(instant: Date): string {
  return formatInTimeZone(instant, TZ, "M/d HH:mm");
}

/** Full JST timestamp for audit / traceability exports. */
export function fullStampJst(instant: Date): string {
  return formatInTimeZone(instant, TZ, "yyyy-MM-dd HH:mm:ss");
}

/** Elapsed whole minutes, floored at 0. */
export function minutesBetween(start: Date, end: Date): number {
  return Math.max(0, differenceInMinutes(end, start));
}

/** Format a minute count as "2時間15分" / "45分". */
export function formatDuration(min: number | null | undefined): string {
  if (min == null) return "—";
  if (min < 60) return `${min}分`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}時間` : `${h}時間${m}分`;
}

export { toZonedTime, fromZonedTime, startOfMonth, addDays };

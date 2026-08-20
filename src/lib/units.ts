import type { Unit, HarvestGrade } from "@prisma/client";

/**
 * 大葉 is counted in 束 (bunches), いちご in kg, ベビーリーフ in kg.
 * Productivity has to be shown in the unit the worker actually counts in —
 * telling a 大葉 picker their rate in "kg/h" is meaningless on the floor.
 * We therefore keep both the native quantity and a kg-normalised value, and
 * render the native unit everywhere a human reads a number.
 */

export const UNIT_LABEL: Record<Unit, string> = {
  KG: "kg",
  BUNCH: "束",
  PIECE: "本",
  TRAY: "トレイ",
  CASE: "ケース",
  M2: "㎡",
  L: "L",
  MIN: "分",
};

export const GRADE_LABEL: Record<HarvestGrade, string> = {
  A: "秀",
  B: "優",
  C: "良",
  OUT: "規格外",
};

export const GRADE_COLOR: Record<HarvestGrade, string> = {
  A: "#16a34a",
  B: "#65a30d",
  C: "#ca8a04",
  OUT: "#dc2626",
};

export function unitLabel(u: Unit | null | undefined): string {
  return u ? UNIT_LABEL[u] : "";
}

/** Native quantity → kg, using the crop's conversion factor. */
export function toKg(quantity: number, unitToKg: number): number {
  return Math.round(quantity * unitToKg * 1000) / 1000;
}

/**
 * Rate per hour from a quantity and a minute count. Null when either side of the
 * ratio is unusable.
 *
 * Both guards matter. A missing denominator is obvious; a missing *numerator* is
 * the subtle one — minutes logged with no harvest recorded yields a literal 0,
 * which looks like a measurement ("this person picked nothing per hour") when it
 * is in fact the absence of one. Downstream that 0 becomes a real −100% 前月比
 * badge and a marker pinned below the whole farm, which is precisely the scoring
 * this system is designed not to do. Null renders as "—" everywhere instead.
 */
export function ratePerHour(quantity: number, minutes: number | null | undefined): number | null {
  if (!minutes || minutes <= 0) return null;
  if (!quantity || quantity <= 0) return null;
  return quantity / (minutes / 60);
}

/** Compact number formatting for dense dashboard tiles. */
export function fmtNum(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 10000) return `${(n / 1000).toFixed(1)}k`;
  return n.toFixed(digits).replace(/\.0+$/, "");
}

export function fmtQty(n: number | null | undefined, unit: Unit | null | undefined): string {
  if (n == null) return "—";
  return `${fmtNum(n)} ${unitLabel(unit)}`.trim();
}

export function fmtJpy(n: number | null | undefined): string {
  if (n == null) return "—";
  return `¥${n.toLocaleString("ja-JP")}`;
}

/** Percentage delta vs a baseline, e.g. 前月比 / 農場平均比. */
export function pctDelta(value: number | null, baseline: number | null): number | null {
  if (value == null || baseline == null || baseline === 0) return null;
  return ((value - baseline) / baseline) * 100;
}

export function fmtPctDelta(d: number | null): string {
  if (d == null) return "—";
  const sign = d > 0 ? "+" : "";
  return `${sign}${d.toFixed(0)}%`;
}

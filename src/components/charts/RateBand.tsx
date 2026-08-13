"use client";

import { fmtNum } from "@/lib/units";
import type { RateDistribution } from "@/lib/metrics";

/**
 * Where this worker sits in the farm's range for one crop — shown as a band,
 * never a rank.
 *
 * The brief asked for productivity that feeds evaluation and training rather
 * than a leaderboard, and the visual carries that: no names, no position
 * number, no ordering of people. A worker sees the spread of what is achievable
 * here and their own marker inside it, which is the information you actually
 * need to improve. The median is labelled because "the middle of the farm" is a
 * fair, legible target; the maximum is deliberately left unlabelled so it does
 * not read as a score to beat.
 */
export function RateBand({
  distribution,
  myRate,
  unit,
  color,
}: {
  distribution: RateDistribution;
  myRate: number | null;
  unit: string;
  color: string;
}) {
  const { min, p25, median, p75, max } = distribution;
  const span = Math.max(max - min, 0.0001);
  const pos = (v: number) => ((v - min) / span) * 100;
  const clamp = (n: number) => Math.min(100, Math.max(0, n));

  return (
    <div className="pt-6">
      <div className="relative h-4 rounded-full bg-earth-100">
        {/* Interquartile range — where most of the farm actually works. */}
        <div
          className="absolute h-4 rounded-full opacity-30"
          style={{
            left: `${clamp(pos(p25))}%`,
            width: `${clamp(pos(p75) - pos(p25))}%`,
            background: color,
          }}
        />
        <div
          className="absolute h-4 w-0.5 bg-muted"
          style={{ left: `${clamp(pos(median))}%` }}
          aria-hidden
        />

        {myRate != null && (
          <div
            className="absolute -top-1 h-6 w-6 -translate-x-1/2 rounded-full border-4 border-white shadow-md"
            style={{ left: `${clamp(pos(myRate))}%`, background: color }}
            role="img"
            aria-label={`あなた ${fmtNum(myRate)} ${unit}`}
          />
        )}
      </div>

      <div className="mt-2 flex justify-between text-xs font-bold text-muted">
        <span>{fmtNum(min)}</span>
        <span>
          みんなの真ん中 {fmtNum(median)} {unit}
        </span>
        <span>{fmtNum(max)}</span>
      </div>
    </div>
  );
}

"use client";

import type { CSSProperties } from "react";
import type { Lang } from "@prisma/client";
import { fmtNum } from "@/lib/units";
import type { RateDistribution } from "@/lib/metrics";
import { useChartDict } from "./chart-i18n";

/**
 * Where this worker sits in the farm's range for one crop — shown as a band,
 * never a rank.
 *
 * The brief asked for productivity that feeds evaluation and training rather
 * than a leaderboard, and the visual carries that: no names, no position
 * number, no ordering of people. A worker sees the spread of what is achievable
 * here and their own marker inside it, which is the information you actually
 * need to improve. The median is labelled because "the middle of the farm" is a
 * fair, legible target; the maximum is deliberately left unlabelled as a goal —
 * it is only the right-hand end of the axis, not a score to beat.
 *
 * Two rules hold the tone in place and must survive any restyle:
 *
 *   1. The marker is ALWAYS the crop colour. Colour here encodes *which crop*,
 *      never *how well*. There is no threshold, no red end, no green end — a
 *      worker at the bottom of the band and a worker at the top get pixel-for
 *      -pixel the same marker. The moment position drives colour, this becomes
 *      a scoreboard.
 *   2. Nothing is drawn as "progress". The saturated band is the middle half of
 *      the farm floating inside the full range, with track visible on both
 *      sides, so it cannot be misread as a bar filling up towards a target.
 *
 * Laid out with DOM boxes rather than an SVG on purpose: percentage-positioned
 * divs are resolution-independent by construction, so the hairlines and the
 * marker ring stay crisp on a high-DPI phone without any viewBox/stroke-scaling
 * gymnastics, and the labels can use real text wrapping.
 *
 * Label collision on a 320px screen is prevented structurally, not by measuring:
 * every row carries AT MOST ONE position-dependent element. Row 1 is the two
 * axis ends (static, opposite ends of a flex row), row 2 is the track, row 3 is
 * the "you" pill alone, and the legend below is static flow text. Nothing can
 * ever overlap anything else, at any width, for any distribution.
 *
 * The legend, the "you" pill and the composed aria-label are localized through
 * ./chart-i18n: this is the worker-facing multilingual screen, and a chart whose
 * only text is Japanese is unreadable to nearly half the people it describes.
 */
export function RateBand({
  distribution,
  myRate,
  unit,
  color,
  lang,
}: {
  distribution: RateDistribution;
  myRate: number | null;
  unit: string;
  color: string;
  /** The reader's language. Optional: without it the chart follows <html lang>,
   *  which the root layout sets from the session. Pass it from a server
   *  component that already has the session to get it right in the first paint. */
  lang?: Lang;
}) {
  const d = useChartDict(lang);
  const { min, p25, median, p75, max } = distribution;

  // Degenerate input (a NaN out of an empty aggregate) draws nothing rather
  // than a chart of garbage positions.
  if (![min, p25, median, p75, max].every((v) => Number.isFinite(v))) return null;

  const span = max - min;
  // Everyone at the same rate: there is no spread to plot, so the band fills the
  // whole track and every marker sits in the centre. Dividing by an epsilon
  // instead would pile the entire farm on the left edge, which reads as "all of
  // you are at the bottom" — the exact misreading this component exists to avoid.
  const flat = !(span > 1e-9);
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const pos = (v: number) => (flat ? 50 : clamp(((v - min) / span) * 100));

  // The interquartile band keeps a visible minimum width so a farm that works
  // very consistently still shows a band rather than a hairline.
  const q1 = flat ? 0 : pos(p25);
  const q3 = flat ? 100 : pos(p75);
  const bandWidth = Math.max(q3 - q1, 4);
  const bandLeft = Math.min(q1, 100 - bandWidth);

  const medianPos = pos(median);
  const myPos = myRate == null ? null : pos(myRate);

  const label = [
    `${d.farmRange} ${fmtNum(min)} ${d.from} ${fmtNum(max)} ${unit}`,
    `${d.middleHalf} ${fmtNum(p25)} ${d.from} ${fmtNum(p75)}`,
    `${d.median} ${fmtNum(median)}`,
    myRate == null ? null : `${d.you} ${fmtNum(myRate)}`,
  ]
    .filter(Boolean)
    .join(d.sep);

  return (
    <div role="img" aria-label={label} className="pt-2">
      {/*
        The rows that share a horizontal coordinate system are inset by 16px so
        the 24px "you" marker at 0% or 100% still lands inside the card instead
        of hanging over its padding.
      */}
      <div className="px-4">
        {/* Axis ends. Static, at opposite ends of a flex row — never collide. */}
        <div className="flex items-end justify-between gap-4 text-xs font-bold text-muted">
          <span className="num">{fmtNum(min)}</span>
          <span className="num">{fmtNum(max)}</span>
        </div>

        <div className="relative mt-1 h-5 rounded-full bg-earth-100 ring-1 ring-inset ring-line-strong">
          {/* The middle half of the farm — solid, not a 30% tint. A pastel band
              disappears on a cheap screen in a greenhouse. */}
          <div
            className="absolute inset-y-0 rounded-full"
            style={{ left: `${bandLeft}%`, width: `${bandWidth}%`, background: color }}
            aria-hidden
          />

          {/* Median notch. White outer / ink inner so it stays visible whatever
              hue the crop was given — white alone vanishes on a pale crop
              colour, ink alone vanishes on a dark one. */}
          <div
            className="absolute inset-y-0 flex w-1.5 -translate-x-1/2 justify-center rounded-full bg-white"
            style={{ left: `${medianPos}%` }}
            aria-hidden
          >
            <span className="h-full w-0.5 rounded-full bg-ink" />
          </div>
          {/* …and a tick continuing below the track, so the median stays locatable
              even in the pathological case where it sits on the band's edge. */}
          <div
            className="absolute -bottom-1.5 h-1.5 w-0.5 -translate-x-1/2 rounded-full bg-ink/50"
            style={{ left: `${medianPos}%` }}
            aria-hidden
          />

          {myPos != null && (
            <div
              className="absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white ring-2 ring-ink/25"
              style={{ left: `${myPos}%`, background: color }}
              aria-hidden
            />
          )}
        </div>

        {/* "You", labelled. The only positioned element in its row, and anchored
            to the container edge near the ends so a long value never runs off a
            narrow screen. The pill is white with a coloured border rather than
            filled: crop colours are admin-chosen hexes, and white-on-arbitrary
            -hex is a contrast lottery this screen cannot afford in sunlight. */}
        {myRate != null && (
          <div className="relative mt-2 h-8">
            <span
              className="absolute top-0 inline-flex items-center gap-1.5 whitespace-nowrap rounded-chip border-2 bg-white px-2.5 py-1 text-sm font-bold text-ink"
              style={{ borderColor: color, ...anchor(myPos ?? 50) }}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
              {d.you}
              <span className="num">
                {fmtNum(myRate)} {unit}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Legend: static flow text, so it wraps instead of colliding. The glyphs
          are miniatures of the marks above, which is what ties the words to the
          drawing without needing a positioned label. */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
          {d.middleHalf}
          <span className="num text-ink">
            {fmtNum(p25)}–{fmtNum(p75)}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="flex h-2.5 w-5 shrink-0 justify-center rounded-full"
            style={{ background: color }}
            aria-hidden
          >
            <span className="h-full w-1.5 rounded-full bg-white">
              <span className="mx-auto block h-full w-0.5 rounded-full bg-ink" />
            </span>
          </span>
          {d.median}
          <span className="num text-ink">
            {fmtNum(median)} {unit}
          </span>
        </span>
      </div>
    </div>
  );
}

/**
 * Anchor a label to a position without measuring it: centre it over its value
 * in the middle of the track, but pin it to the container edge once the value
 * is close enough to an end that a centred label would overhang. Deterministic,
 * SSR-safe, and correct at any container width.
 */
function anchor(pct: number): CSSProperties {
  if (pct <= 12) return { left: 0 };
  if (pct >= 88) return { right: 0 };
  return { left: `${pct}%`, transform: "translateX(-50%)" };
}

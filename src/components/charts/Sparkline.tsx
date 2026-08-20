"use client";

import { useId } from "react";
import type { Lang } from "@prisma/client";
import { fmtNum } from "@/lib/units";
import type { TrendPoint } from "@/lib/metrics";
import { useChartDict } from "./chart-i18n";

/**
 * Hand-rolled SVG trend line. No chart library on the field bundle — Recharts
 * is ~100 KB gzipped and this is a polyline; the admin console can afford it,
 * a worker's phone on rural LTE should not have to.
 *
 * Days with no logged work are gaps, not zeros: drawing a plunge to zero for a
 * day off would misrepresent someone's trend. Every unlogged day still consumes
 * its slot on the x axis — the line breaks and resumes further right, so a week
 * off reads as a week off and never as a flat week.
 *
 * Geometry split, and why: the path is drawn in a `preserveAspectRatio="none"`
 * viewBox so it stretches to any card width, with `non-scaling-stroke` keeping
 * the line exactly 2.5 CSS px. That horizontal stretch would turn any <circle>
 * into a squashed ellipse, so the dots are DOM elements layered over the SVG
 * instead. The viewBox height equals the CSS height, so a y in user units is
 * already a y in px and the two coordinate systems line up exactly — the dots
 * land on the line, perfectly round and crisp at any device pixel ratio.
 *
 * Every string it says — the accessible name, the composed description and the
 * empty state — comes from ./chart-i18n, because this renders on /m/me in the
 * worker's own language and used to answer in Japanese regardless.
 */
export function Sparkline({
  points,
  color,
  height = 56,
  showExtremes = true,
  label,
  lang,
}: {
  points: TrendPoint[];
  color: string;
  height?: number;
  /** Hollow rings on the best and worst logged day. Suppressed automatically
   *  when there are too few days for them to mean anything. */
  showExtremes?: boolean;
  /** Accessible name for the chart. Defaults to the localized "trend" phrase. */
  label?: string;
  /** The reader's language. Optional: without it the chart follows <html lang>,
   *  which the root layout sets from the session. Pass it from a server
   *  component that already has the session to get it right in the first paint. */
  lang?: Lang;
}) {
  // React's generated ids carry punctuation that has no business inside a
  // `url(#…)` fragment reference; strip it so the fill resolves everywhere.
  const gradientId = `spark-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const d = useChartDict(lang);
  const name = label ?? d.trend;

  const n = points.length;
  const W = 100;
  // Horizontal room for half an endpoint dot; vertical room for the dot plus its
  // ring, so the latest value is never half-cropped at the top of the box.
  const padX = 2.5;
  const padY = Math.max(6, Math.min(12, height * 0.18));

  const rates = points.flatMap((p) => (p.rate != null ? [p.rate] : []));
  const min = rates.length ? Math.min(...rates) : 0;
  const max = rates.length ? Math.max(...rates) : 0;
  const span = max - min;
  // A perfectly steady worker gets a line through the MIDDLE of the box. The old
  // epsilon-divide put it flat along the bottom, which reads as "you flatlined".
  const flat = !(span > 1e-9);

  const xAt = (i: number) => (n <= 1 ? W / 2 : padX + (i / (n - 1)) * (W - padX * 2));
  const yAt = (rate: number) =>
    flat ? height / 2 : height - padY - ((rate - min) / span) * (height - padY * 2);

  // Break the series into runs of consecutive logged days so gaps stay gaps.
  const runs: Pt[][] = [];
  let run: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const rate = points[i].rate;
    if (rate == null) {
      if (run.length) runs.push(run);
      run = [];
    } else {
      run.push({ x: xAt(i), y: yAt(rate), rate });
    }
  }
  if (run.length) runs.push(run);

  const logged = runs.flat();

  // Nothing logged in the window. A designed micro-state, not a bare dash: the
  // box keeps its height so the card does not jump when data arrives.
  if (logged.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-input border border-dashed border-line-strong bg-canvas"
        style={{ height }}
        role="img"
        aria-label={`${name} — ${d.noRecord}`}
      >
        <span className="text-xs font-bold text-muted">{d.noRecord}</span>
      </div>
    );
  }

  const latest = logged[logged.length - 1];
  // Two or three points is a legitimate trend, not an error: the run logic and
  // the shared x scale handle it unchanged, and a lone point still gets drawn as
  // a dot rather than being thrown away.
  const lowest = logged.reduce((a, b) => (b.rate < a.rate ? b : a));
  const highest = logged.reduce((a, b) => (b.rate > a.rate ? b : a));
  const hintExtremes = showExtremes && !flat && logged.length >= 4;

  // Single-day runs have no line to sit on, so they carry their own dot.
  const isolated = runs.filter((r) => r.length === 1).map((r) => r[0]);

  const srLabel = [
    name,
    d.days(logged.length),
    `${d.latest} ${fmtNum(latest.rate)}`,
    flat ? null : `${d.highest} ${fmtNum(max)}`,
    flat ? null : `${d.lowest} ${fmtNum(min)}`,
  ]
    .filter(Boolean)
    .join(d.sep);

  return (
    <div className="relative w-full" style={{ height }} role="img" aria-label={srLabel}>
      <svg
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="none"
        className="block h-full w-full"
        aria-hidden
        focusable="false"
      >
        <defs>
          {/* Fades to nothing at the bottom on purpose: a hard baseline would
              imply a zero axis, and this scale starts at the window minimum. */}
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.24} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>

        {runs.map((r, i) =>
          r.length < 2 ? null : (
            <path key={`a${i}`} d={areaPath(r, height)} fill={`url(#${gradientId})`} stroke="none" />
          ),
        )}

        {runs.map((r, i) =>
          r.length < 2 ? null : (
            <polyline
              key={`l${i}`}
              points={r.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke={color}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ),
        )}
      </svg>

      {hintExtremes && lowest !== latest && <Dot p={lowest} color={color} kind="hint" />}
      {hintExtremes && highest !== latest && <Dot p={highest} color={color} kind="hint" />}
      {isolated.map((p, i) => p !== latest && <Dot key={`i${i}`} p={p} color={color} kind="hint" />)}

      {/* Latest value: the one mark that has to be unmissable at arm's length. */}
      <Dot p={latest} color={color} kind="latest" />
    </div>
  );
}

type Pt = { x: number; y: number; rate: number };

/** `left` is a percentage of the box because the viewBox is 100 wide; `top` is
 *  a raw pixel because the viewBox is exactly `height` tall. */
function Dot({ p, color, kind }: { p: Pt; color: string; kind: "latest" | "hint" }) {
  const size = kind === "latest" ? "h-3 w-3 border-[3px] ring-1 ring-ink/20" : "h-2 w-2 border-2";
  return (
    <span
      className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${size}`}
      style={{
        left: `${p.x}%`,
        top: p.y,
        background: kind === "latest" ? color : "#fff",
        borderColor: kind === "latest" ? "#fff" : color,
      }}
      aria-hidden
    />
  );
}

function areaPath(r: Pt[], height: number): string {
  const line = r.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  return `${line} L ${r[r.length - 1].x} ${height} L ${r[0].x} ${height} Z`;
}

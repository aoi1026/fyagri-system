"use client";

import type { TrendPoint } from "@/lib/metrics";

/**
 * Hand-rolled SVG trend line. No chart library on the field bundle — Recharts
 * is ~100 KB gzipped and this is a polyline; the admin console can afford it,
 * a worker's phone on rural LTE should not have to.
 *
 * Days with no logged work are gaps, not zeros: drawing a plunge to zero for a
 * day off would misrepresent someone's trend.
 */
export function Sparkline({
  points,
  color,
  height = 56,
}: {
  points: TrendPoint[];
  color: string;
  height?: number;
}) {
  const withRate = points.filter((p) => p.rate != null);
  if (withRate.length < 2) {
    return <div className="py-4 text-center text-sm text-muted">—</div>;
  }

  const rates = withRate.map((p) => p.rate!);
  const min = Math.min(...rates);
  const max = Math.max(...rates);
  const span = Math.max(max - min, 0.0001);
  const W = 100;
  const pad = 4;

  const xy = (p: TrendPoint, i: number) => {
    const x = (points.indexOf(p) / Math.max(points.length - 1, 1)) * W;
    const y = height - pad - ((p.rate! - min) / span) * (height - pad * 2);
    return { x, y, i };
  };

  // Break the polyline into runs of consecutive logged days so gaps stay gaps.
  const runs: { x: number; y: number }[][] = [];
  let run: { x: number; y: number }[] = [];
  for (const p of points) {
    if (p.rate == null) {
      if (run.length) runs.push(run);
      run = [];
    } else {
      run.push(xy(p, 0));
    }
  }
  if (run.length) runs.push(run);

  const last = xy(withRate[withRate.length - 1], 0);

  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      preserveAspectRatio="none"
      className="w-full"
      style={{ height }}
      role="img"
      aria-label="作業効率の推移"
    >
      {runs.map((r, i) =>
        r.length === 1 ? (
          <circle key={i} cx={r[0].x} cy={r[0].y} r={2} fill={color} />
        ) : (
          <polyline
            key={i}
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
      <circle cx={last.x} cy={last.y} r={3.5} fill={color} stroke="#fff" strokeWidth={2} />
    </svg>
  );
}

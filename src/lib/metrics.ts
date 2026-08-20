import "server-only";
import { Prisma } from "@prisma/client";
import type { Unit } from "@prisma/client";
import { db } from "./db";
import { dateKeyToUtc, periodBounds, previousPeriod, recentDateKeys, workDateKey } from "./date";
import { pctDelta, ratePerHour } from "./units";

/**
 * Productivity engine.
 *
 * Two rules drive every query in here:
 *
 * 1. **Compare like with like.** A 大葉 picker's 束/h and an いちご picker's kg/h
 *    are different physical quantities. Every rate is therefore computed *per
 *    crop*, in that crop's own counting unit, and never averaged across crops.
 *
 * 2. **Bands, not ranks.** The brief asked for evaluation and training, not a
 *    leaderboard. Peer context is returned as an anonymous distribution
 *    (min / p25 / median / p75 / max) so a worker can see where they sit and
 *    what "good" looks like, without the farm being sorted into winners and
 *    losers. `cropRateDistribution` deliberately returns no names.
 *
 * Denominator note: minutes come only from COMPLETED harvest-category sessions,
 * so an open session in progress never deflates a rate mid-shift.
 */

export type CropStat = {
  cropId: string;
  cropName: string;
  color: string;
  unit: Unit;
  quantity: number; // native unit (束 / kg …)
  quantityKg: number;
  minutes: number;
  rate: number | null; // native unit per hour
};

type RawCropStat = {
  cropId: string;
  cropName: string;
  color: string;
  unit: Unit;
  quantity: number;
  quantityKg: number;
  minutes: number;
};

function shape(rows: RawCropStat[]): CropStat[] {
  return rows.map((r) => ({
    ...r,
    quantity: Number(r.quantity),
    quantityKg: Number(r.quantityKg),
    minutes: Number(r.minutes),
    rate: ratePerHour(Number(r.quantity), Number(r.minutes)),
  }));
}

/**
 * Per-crop harvest quantity and harvest-task minutes for a date range,
 * optionally narrowed to one worker. Quantity and minutes are aggregated in
 * separate subqueries and then joined: a session with three harvest rows must
 * contribute its minutes exactly once, which a single join would double-count.
 */
async function cropStats(
  fromKey: string,
  toKey: string,
  workerId?: string,
): Promise<CropStat[]> {
  // Bind date bounds as 'YYYY-MM-DD' strings cast to `date` in SQL, never as JS
  // Date objects. Prisma sends a Date as `timestamptz`, and comparing that to a
  // `date` column makes Postgres resolve the column through the *session*
  // timezone — so on a server set to Asia/Tokyo every comparison silently
  // shifts by 9 hours. A string→date cast has no timezone in it at all, which
  // makes these queries correct regardless of how the database is configured.
  const from = fromKey;
  const to = toKey;
  const workerHarvest = workerId ? Prisma.sql`AND hr."workerId" = ${workerId}` : Prisma.empty;
  const workerSession = workerId ? Prisma.sql`AND ws."workerId" = ${workerId}` : Prisma.empty;

  const rows = await db.$queryRaw<RawCropStat[]>(Prisma.sql`
    SELECT
      c.id                                AS "cropId",
      c.name                              AS "cropName",
      c.color                             AS "color",
      c."primaryUnit"                     AS "unit",
      COALESCE(h.qty, 0)::float           AS "quantity",
      COALESCE(h.qty_kg, 0)::float        AS "quantityKg",
      COALESCE(s.minutes, 0)::float       AS "minutes"
    FROM crops c
    LEFT JOIN (
      SELECT l."cropId" AS crop_id,
             SUM(hr.quantity)     AS qty,
             SUM(hr."quantityKg") AS qty_kg
      FROM harvest_records hr
      JOIN cultivation_lots l ON l.id = hr."lotId"
      WHERE hr."workDate" BETWEEN ${from}::date AND ${to}::date
      ${workerHarvest}
      GROUP BY l."cropId"
    ) h ON h.crop_id = c.id
    LEFT JOIN (
      SELECT l."cropId" AS crop_id,
             SUM(ws."durationMin") AS minutes
      FROM work_sessions ws
      JOIN cultivation_lots l ON l.id = ws."lotId"
      JOIN task_types tt      ON tt.id = ws."taskTypeId"
      WHERE ws."workDate" BETWEEN ${from}::date AND ${to}::date
        AND tt.category = 'HARVEST'::"TaskCategory"
        AND ws.status   = 'COMPLETED'::"WorkStatus"
      ${workerSession}
      GROUP BY l."cropId"
    ) s ON s.crop_id = c.id
    WHERE h.qty IS NOT NULL OR s.minutes IS NOT NULL
    ORDER BY COALESCE(h.qty_kg, 0) DESC
  `);

  return shape(rows);
}

export const workerCropStats = (workerId: string, from: string, to: string) =>
  cropStats(from, to, workerId);

export const farmCropStats = (from: string, to: string) => cropStats(from, to);

/**
 * Anonymous per-worker rate distribution for one crop — the "band" a worker is
 * shown against. Workers with under `minMinutes` of logged time are excluded so
 * that someone who picked for ten minutes cannot distort the median.
 */
export type RateDistribution = {
  count: number;
  min: number;
  p25: number;
  median: number;
  p75: number;
  max: number;
  mean: number;
};

/**
 * Minimum logged minutes before a worker's rate for a crop is treated as a
 * measurement at all. One floor, used in two places that must agree: who gets
 * into the peer band, and whether a worker's own line may be compared against
 * that band. Comparing someone against a distribution they were excluded from
 * contributing to is how a ten-minute task becomes a permanent verdict.
 */
export const MIN_RATE_MINUTES = 30;

/**
 * Quantiles by linear interpolation between the two bracketing order statistics
 * (the standard "type 7" definition, as in R and numpy).
 *
 * The obvious floor-based nearest-rank version is wrong at the small sample
 * sizes this farm actually produces: for n = 3 it makes p75 equal the median and
 * p25 equal the minimum, which collapses RateBand's floating middle-half band
 * onto the left edge and makes it read as a progress bar — the one misreading
 * that component exists to prevent. A crop picked by three or four people is
 * completely normal here, so this is the common case, not an edge case.
 */
function quantile(sorted: number[], p: number): number {
  const i = p * (sorted.length - 1);
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

function describe(sorted: number[]): RateDistribution | null {
  if (sorted.length === 0) return null;
  return {
    count: sorted.length,
    min: sorted[0],
    p25: quantile(sorted, 0.25),
    median: quantile(sorted, 0.5),
    p75: quantile(sorted, 0.75),
    max: sorted[sorted.length - 1],
    mean: sorted.reduce((a, b) => a + b, 0) / sorted.length,
  };
}

/**
 * Distributions for several crops in ONE query.
 *
 * This is farm-wide work — every worker's rows for the period — and it used to
 * be issued once per crop, per page view, recomputing an identical result for
 * every worker whose page a manager opened. Grouping by crop makes the cost
 * independent of how many crops a worker touched.
 */
export async function cropRateDistributions(
  cropIds: string[],
  fromKey: string,
  toKey: string,
  minMinutes = MIN_RATE_MINUTES,
): Promise<Map<string, RateDistribution>> {
  const out = new Map<string, RateDistribution>();
  if (cropIds.length === 0) return out;

  const ids = Prisma.join(cropIds);
  const rows = await db.$queryRaw<{ cropId: string; rate: number }[]>(Prisma.sql`
    WITH q AS (
      SELECT l."cropId" AS crop, hr."workerId" AS w, SUM(hr.quantity) AS qty
      FROM harvest_records hr
      JOIN cultivation_lots l ON l.id = hr."lotId"
      WHERE l."cropId" IN (${ids})
        AND hr."workDate" BETWEEN ${fromKey}::date AND ${toKey}::date
      GROUP BY 1, 2
    ),
    m AS (
      SELECT l."cropId" AS crop, ws."workerId" AS w, SUM(ws."durationMin") AS mins
      FROM work_sessions ws
      JOIN cultivation_lots l ON l.id = ws."lotId"
      JOIN task_types tt      ON tt.id = ws."taskTypeId"
      WHERE l."cropId" IN (${ids})
        AND ws."workDate" BETWEEN ${fromKey}::date AND ${toKey}::date
        AND tt.category = 'HARVEST'::"TaskCategory"
        AND ws.status   = 'COMPLETED'::"WorkStatus"
      GROUP BY 1, 2
    )
    SELECT q.crop AS "cropId", (q.qty / (m.mins / 60.0))::float AS rate
    FROM q JOIN m ON m.w = q.w AND m.crop = q.crop
    WHERE m.mins >= ${minMinutes} AND q.qty > 0
    ORDER BY q.crop, rate
  `);

  const byCrop = new Map<string, number[]>();
  for (const r of rows) {
    const arr = byCrop.get(r.cropId) ?? [];
    arr.push(Number(r.rate));
    byCrop.set(r.cropId, arr);
  }
  for (const [cropId, values] of byCrop) {
    // ORDER BY above already sorts within a crop, but sort defensively: the
    // percentile helpers are only correct on sorted input.
    const d = describe(values.slice().sort((a, b) => a - b));
    if (d) out.set(cropId, d);
  }
  return out;
}

export async function cropRateDistribution(
  cropId: string,
  fromKey: string,
  toKey: string,
  minMinutes = MIN_RATE_MINUTES,
): Promise<RateDistribution | null> {
  const m = await cropRateDistributions([cropId], fromKey, toKey, minMinutes);
  return m.get(cropId) ?? null;
}

/** Daily rate series for one worker and crop — the 推移 sparkline. */
export type TrendPoint = { date: string; quantity: number; minutes: number; rate: number | null };

/** Trends for several crops in one query — see `cropRateDistributions`. */
export async function workerCropTrends(
  workerId: string,
  cropIds: string[],
  days = 14,
): Promise<Map<string, TrendPoint[]>> {
  const keys = recentDateKeys(days);
  const out = new Map<string, TrendPoint[]>();
  if (cropIds.length === 0) return out;

  const from = keys[0];
  const to = keys[keys.length - 1];
  const ids = Prisma.join(cropIds);

  const rows = await db.$queryRaw<{ cropId: string; d: Date; qty: number; mins: number }[]>(Prisma.sql`
    WITH q AS (
      SELECT l."cropId" AS crop, hr."workDate" AS d, SUM(hr.quantity) AS qty
      FROM harvest_records hr
      JOIN cultivation_lots l ON l.id = hr."lotId"
      WHERE hr."workerId" = ${workerId} AND l."cropId" IN (${ids})
        AND hr."workDate" BETWEEN ${from}::date AND ${to}::date
      GROUP BY 1, 2
    ),
    m AS (
      SELECT l."cropId" AS crop, ws."workDate" AS d, SUM(ws."durationMin") AS mins
      FROM work_sessions ws
      JOIN cultivation_lots l ON l.id = ws."lotId"
      JOIN task_types tt      ON tt.id = ws."taskTypeId"
      WHERE ws."workerId" = ${workerId} AND l."cropId" IN (${ids})
        AND ws."workDate" BETWEEN ${from}::date AND ${to}::date
        AND tt.category = 'HARVEST'::"TaskCategory"
        AND ws.status   = 'COMPLETED'::"WorkStatus"
      GROUP BY 1, 2
    )
    SELECT COALESCE(q.crop, m.crop) AS "cropId",
           COALESCE(q.d, m.d)       AS d,
           COALESCE(q.qty, 0)::float  AS qty,
           COALESCE(m.mins, 0)::float AS mins
    FROM q FULL OUTER JOIN m ON m.d = q.d AND m.crop = q.crop
  `);

  const byCropDate = new Map<string, { qty: number; mins: number }>();
  for (const r of rows) {
    byCropDate.set(`${r.cropId}|${r.d.toISOString().slice(0, 10)}`, {
      qty: Number(r.qty),
      mins: Number(r.mins),
    });
  }

  for (const cropId of cropIds) {
    out.set(
      cropId,
      keys.map((date) => {
        const r = byCropDate.get(`${cropId}|${date}`);
        const quantity = r?.qty ?? 0;
        const minutes = r?.mins ?? 0;
        return { date, quantity, minutes, rate: ratePerHour(quantity, minutes) };
      }),
    );
  }
  return out;
}

export async function workerCropTrend(
  workerId: string,
  cropId: string,
  days = 14,
): Promise<TrendPoint[]> {
  const m = await workerCropTrends(workerId, [cropId], days);
  return m.get(cropId) ?? [];
}

/** Everything the worker's own "マイページ" and the admin's per-worker view need. */
export type ProductivityLine = {
  crop: CropStat;
  prevRate: number | null;
  farmRate: number | null;
  momDelta: number | null; // % vs previous month
  vsFarmDelta: number | null; // % vs farm average
  distribution: RateDistribution | null;
  trend: TrendPoint[];
};

export async function workerProductivity(
  workerId: string,
  period: string,
  opts: { trendDays?: number } = {},
): Promise<ProductivityLine[]> {
  const { from, to } = periodBounds(period);
  const prev = periodBounds(previousPeriod(period));

  const [mine, prevMine, farm] = await Promise.all([
    workerCropStats(workerId, from, to),
    workerCropStats(workerId, prev.from, prev.to),
    farmCropStats(from, to),
  ]);

  const prevBy = new Map(prevMine.map((c) => [c.cropId, c]));
  const farmBy = new Map(farm.map((c) => [c.cropId, c]));

  // Keep a crop line when the worker actually harvested something, or when they
  // spent a real amount of time on it. What is deliberately excluded is the one
  // combination that cannot produce a meaning: a couple of logged minutes with
  // no harvest at all — an aborted or mistaken task, which used to render as a
  // rate of 0 with two −100% badges against it.
  const lines = mine.filter((c) => c.quantity > 0 || c.minutes >= MIN_RATE_MINUTES);

  // Two grouped queries for every crop, instead of two per crop.
  const cropIds = lines.map((c) => c.cropId);
  const [distributions, trends] = await Promise.all([
    cropRateDistributions(cropIds, from, to),
    workerCropTrends(workerId, cropIds, opts.trendDays ?? 14),
  ]);

  return lines.map((crop) => {
    const prevRate = prevBy.get(crop.cropId)?.rate ?? null;
    const farmRate = farmBy.get(crop.cropId)?.rate ?? null;
    // Only show the peer band to someone who would have qualified for it. The
    // band excludes anyone under MIN_RATE_MINUTES so a ten-minute picker cannot
    // distort the median; showing that same person their marker against it
    // would score them against a distribution they were excluded from.
    const qualifies = crop.rate != null && crop.minutes >= MIN_RATE_MINUTES;
    return {
      crop,
      prevRate,
      farmRate,
      momDelta: pctDelta(crop.rate, prevRate),
      vsFarmDelta: pctDelta(crop.rate, farmRate),
      distribution: qualifies ? distributions.get(crop.cropId) ?? null : null,
      trend: trends.get(crop.cropId) ?? [],
    };
  });
}

/** Today's farm-wide operating picture for the admin dashboard. */
export type DailySummary = {
  dateKey: string;
  /** Workers with a session open RIGHT NOW — the "who is out there" figure. */
  activeWorkers: number;
  /** Distinct workers with any session today, finished or not. */
  workersToday: number;
  activeSessions: number;
  completedSessions: number;
  totalMinutes: number;
  harvestByCrop: { cropId: string; cropName: string; color: string; unit: Unit; quantity: number; quantityKg: number }[];
  openIssues: number;
  housesTouched: number;
};

export async function dailySummary(dateKey = workDateKey()): Promise<DailySummary> {
  const [sessions, harvest, openIssues, counts] = await Promise.all([
    db.workSession.groupBy({
      by: ["status"],
      where: { workDate: dateKeyToUtc(dateKey) },
      _count: { _all: true },
      _sum: { durationMin: true },
    }),
    db.$queryRaw<{ cropId: string; cropName: string; color: string; unit: Unit; quantity: number; quantityKg: number }[]>(
      Prisma.sql`
        SELECT c.id AS "cropId", c.name AS "cropName", c.color, c."primaryUnit" AS "unit",
               SUM(hr.quantity)::float AS "quantity",
               SUM(hr."quantityKg")::float AS "quantityKg"
        FROM harvest_records hr
        JOIN cultivation_lots l ON l.id = hr."lotId"
        JOIN crops c            ON c.id = l."cropId"
        WHERE hr."workDate" = ${dateKey}::date
        GROUP BY c.id, c.name, c.color, c."primaryUnit"
        ORDER BY SUM(hr."quantityKg") DESC
      `,
    ),
    db.qualityIssue.count({ where: { status: { in: ["OPEN", "INVESTIGATING"] } } }),
    // Three scalars, counted in the database. This used to be a findMany over
    // every session row of the day, materialised in JS purely to size two Sets.
    db.$queryRaw<{ active_workers: bigint; workers_today: bigint; houses_touched: bigint }[]>(
      Prisma.sql`
        SELECT
          COUNT(DISTINCT "workerId") FILTER (WHERE status = 'ACTIVE'::"WorkStatus") AS active_workers,
          COUNT(DISTINCT "workerId") AS workers_today,
          COUNT(DISTINCT "houseId")  AS houses_touched
        FROM work_sessions
        WHERE "workDate" = ${dateKey}::date
      `,
    ),
  ]);

  const byStatus = (s: string) => sessions.find((x) => x.status === s);
  const c = counts[0];

  return {
    dateKey,
    // "稼働中の作業者" means the people who are out on a job at this moment, so
    // it counts only ACTIVE sessions. Without the status filter this counted
    // everyone who worked at all today and contradicted both its own sub-line
    // and the 作業中 table directly beneath it — by 45 people on a normal day.
    activeWorkers: Number(c?.active_workers ?? 0),
    workersToday: Number(c?.workers_today ?? 0),
    housesTouched: Number(c?.houses_touched ?? 0),
    activeSessions: byStatus("ACTIVE")?._count._all ?? 0,
    completedSessions: byStatus("COMPLETED")?._count._all ?? 0,
    totalMinutes: sessions.reduce((a, s) => a + (s._sum.durationMin ?? 0), 0),
    harvestByCrop: harvest.map((h) => ({
      ...h,
      quantity: Number(h.quantity),
      quantityKg: Number(h.quantityKg),
    })),
    openIssues,
  };
}

/**
 * Pesticide pre-harvest-interval check (収穫前日数 / PHI).
 *
 * Returns applications on a lot whose PHI window has not yet elapsed. Surfaced
 * to the worker before they start a harvest task and to the manager on the
 * house karte — this is a GAP audit requirement, not a nicety.
 */
export type PhiWarning = {
  materialName: string;
  registrationNo: string | null;
  appliedAt: Date;
  preHarvestDays: number;
  /** The instant the PHI window closes. */
  safeFrom: Date;
  /**
   * The JST calendar date from which the crop may be shipped, ready to print.
   *
   * Always display this, never `safeFrom.toISOString().slice(0,10)`: `appliedAt`
   * is an instant, so its UTC calendar date is the *previous* day for anything
   * sprayed before 09:00 JST — which is when spraying is actually done, before
   * the heat. Understating a withholding period is a food-safety error.
   */
  safeFromKey: string;
  daysRemaining: number;
};

export async function phiWarnings(lotId: string, at: Date = new Date()): Promise<PhiWarning[]> {
  const usages = await db.materialUsage.findMany({
    where: {
      lotId,
      material: { type: "PESTICIDE", preHarvestDays: { not: null } },
    },
    include: { material: true },
    orderBy: { appliedAt: "desc" },
    take: 50,
  });

  const out: PhiWarning[] = [];
  for (const u of usages) {
    const phi = u.material.preHarvestDays;
    if (phi == null) continue;
    const safeFrom = new Date(u.appliedAt.getTime() + phi * 86_400_000);
    if (safeFrom > at) {
      out.push({
        materialName: u.material.name,
        registrationNo: u.material.registrationNo,
        appliedAt: u.appliedAt,
        preHarvestDays: phi,
        safeFrom,
        safeFromKey: workDateKey(safeFrom),
        daysRemaining: Math.ceil((safeFrom.getTime() - at.getTime()) / 86_400_000),
      });
    }
  }
  // One row per material — the most recent application governs the window.
  const seen = new Set<string>();
  return out.filter((w) => !seen.has(w.materialName) && seen.add(w.materialName));
}

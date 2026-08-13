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

export async function cropRateDistribution(
  cropId: string,
  fromKey: string,
  toKey: string,
  minMinutes = 30,
): Promise<RateDistribution | null> {
  const from = fromKey;
  const to = toKey;

  const rows = await db.$queryRaw<{ rate: number }[]>(Prisma.sql`
    WITH q AS (
      SELECT hr."workerId" AS w, SUM(hr.quantity) AS qty
      FROM harvest_records hr
      JOIN cultivation_lots l ON l.id = hr."lotId"
      WHERE l."cropId" = ${cropId} AND hr."workDate" BETWEEN ${from}::date AND ${to}::date
      GROUP BY hr."workerId"
    ),
    m AS (
      SELECT ws."workerId" AS w, SUM(ws."durationMin") AS mins
      FROM work_sessions ws
      JOIN cultivation_lots l ON l.id = ws."lotId"
      JOIN task_types tt      ON tt.id = ws."taskTypeId"
      WHERE l."cropId" = ${cropId}
        AND ws."workDate" BETWEEN ${from}::date AND ${to}::date
        AND tt.category = 'HARVEST'::"TaskCategory"
        AND ws.status   = 'COMPLETED'::"WorkStatus"
      GROUP BY ws."workerId"
    )
    SELECT (q.qty / (m.mins / 60.0))::float AS rate
    FROM q JOIN m ON m.w = q.w
    WHERE m.mins >= ${minMinutes}
    ORDER BY rate
  `);

  if (rows.length === 0) return null;
  const v = rows.map((r) => Number(r.rate));
  const at = (p: number) => v[Math.min(v.length - 1, Math.floor(p * (v.length - 1)))];

  return {
    count: v.length,
    min: v[0],
    p25: at(0.25),
    median: at(0.5),
    p75: at(0.75),
    max: v[v.length - 1],
    mean: v.reduce((a, b) => a + b, 0) / v.length,
  };
}

/** Daily rate series for one worker and crop — the 推移 sparkline. */
export type TrendPoint = { date: string; quantity: number; minutes: number; rate: number | null };

export async function workerCropTrend(
  workerId: string,
  cropId: string,
  days = 14,
): Promise<TrendPoint[]> {
  const keys = recentDateKeys(days);
  const from = keys[0];
  const to = keys[keys.length - 1];

  const rows = await db.$queryRaw<{ d: Date; qty: number; mins: number }[]>(Prisma.sql`
    WITH q AS (
      SELECT hr."workDate" AS d, SUM(hr.quantity) AS qty
      FROM harvest_records hr
      JOIN cultivation_lots l ON l.id = hr."lotId"
      WHERE hr."workerId" = ${workerId} AND l."cropId" = ${cropId}
        AND hr."workDate" BETWEEN ${from}::date AND ${to}::date
      GROUP BY hr."workDate"
    ),
    m AS (
      SELECT ws."workDate" AS d, SUM(ws."durationMin") AS mins
      FROM work_sessions ws
      JOIN cultivation_lots l ON l.id = ws."lotId"
      JOIN task_types tt      ON tt.id = ws."taskTypeId"
      WHERE ws."workerId" = ${workerId} AND l."cropId" = ${cropId}
        AND ws."workDate" BETWEEN ${from}::date AND ${to}::date
        AND tt.category = 'HARVEST'::"TaskCategory"
        AND ws.status   = 'COMPLETED'::"WorkStatus"
      GROUP BY ws."workDate"
    )
    SELECT COALESCE(q.d, m.d) AS d,
           COALESCE(q.qty, 0)::float  AS qty,
           COALESCE(m.mins, 0)::float AS mins
    FROM q FULL OUTER JOIN m ON m.d = q.d
  `);

  const byDate = new Map(rows.map((r) => [r.d.toISOString().slice(0, 10), r]));
  return keys.map((date) => {
    const r = byDate.get(date);
    const quantity = r ? Number(r.qty) : 0;
    const minutes = r ? Number(r.mins) : 0;
    return { date, quantity, minutes, rate: ratePerHour(quantity, minutes) };
  });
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

  return Promise.all(
    mine
      .filter((c) => c.quantity > 0 || c.minutes > 0)
      .map(async (crop) => {
        const prevRate = prevBy.get(crop.cropId)?.rate ?? null;
        const farmRate = farmBy.get(crop.cropId)?.rate ?? null;
        const [distribution, trend] = await Promise.all([
          cropRateDistribution(crop.cropId, from, to),
          workerCropTrend(workerId, crop.cropId, opts.trendDays ?? 14),
        ]);
        return {
          crop,
          prevRate,
          farmRate,
          momDelta: pctDelta(crop.rate, prevRate),
          vsFarmDelta: pctDelta(crop.rate, farmRate),
          distribution,
          trend,
        };
      }),
  );
}

/** Today's farm-wide operating picture for the admin dashboard. */
export type DailySummary = {
  dateKey: string;
  activeWorkers: number;
  activeSessions: number;
  completedSessions: number;
  totalMinutes: number;
  harvestByCrop: { cropId: string; cropName: string; color: string; unit: Unit; quantity: number; quantityKg: number }[];
  openIssues: number;
  housesTouched: number;
};

export async function dailySummary(dateKey = workDateKey()): Promise<DailySummary> {
  const d = dateKeyToUtc(dateKey);

  const [sessions, harvest, openIssues] = await Promise.all([
    db.workSession.groupBy({
      by: ["status"],
      where: { workDate: d },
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
  ]);

  const distinct = await db.workSession.findMany({
    where: { workDate: d },
    select: { workerId: true, houseId: true },
  });

  const byStatus = (s: string) => sessions.find((x) => x.status === s);

  return {
    dateKey,
    activeWorkers: new Set(distinct.map((s) => s.workerId)).size,
    housesTouched: new Set(distinct.map((s) => s.houseId)).size,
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
  safeFrom: Date;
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
        daysRemaining: Math.ceil((safeFrom.getTime() - at.getTime()) / 86_400_000),
      });
    }
  }
  // One row per material — the most recent application governs the window.
  const seen = new Set<string>();
  return out.filter((w) => !seen.has(w.materialName) && seen.add(w.materialName));
}

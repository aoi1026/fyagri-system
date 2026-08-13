import Link from "next/link";
import { Prisma } from "@prisma/client";
import type { Unit } from "@prisma/client";
import { db } from "@/lib/db";
import { cropRateDistribution, farmCropStats } from "@/lib/metrics";
import { periodBounds, periodKey, previousPeriod } from "@/lib/date";
import { fmtNum, fmtPctDelta, pctDelta, unitLabel } from "@/lib/units";
import { SectionCard, StatTile, Badge, EmptyRow } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

type WorkerRate = {
  workerId: string;
  name: string;
  employeeCode: string;
  cropId: string;
  cropName: string;
  color: string;
  unit: Unit;
  quantity: number;
  minutes: number;
};

/**
 * 個人生産性の可視化.
 *
 * Sorted by rate, because a manager planning training genuinely does need to
 * see who is fastest and who is struggling. What the table refuses to do is
 * print a rank number or a score — it shows the rate, the farm median, and the
 * gap. The distinction matters: "12 束/h vs a median of 15" starts a
 * conversation about method, where "#47 of 60" starts a different one.
 *
 * Rows are per worker *per crop*, never rolled into a single company-wide
 * figure, because 束/h and kg/h are not the same quantity.
 */
export default async function ProductivityPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; crop?: string }>;
}) {
  const sp = await searchParams;
  const period = sp.period && /^\d{4}-\d{2}$/.test(sp.period) ? sp.period : periodKey();
  const { from, to } = periodBounds(period);
  const prev = periodBounds(previousPeriod(period));

  const [crops, farmNow, farmPrev] = await Promise.all([
    db.crop.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    farmCropStats(from, to),
    farmCropStats(prev.from, prev.to),
  ]);

  const cropId = sp.crop ?? farmNow[0]?.cropId ?? crops[0]?.id;

  const rows = cropId
    ? await db.$queryRaw<WorkerRate[]>(Prisma.sql`
        WITH q AS (
          SELECT hr."workerId" w, SUM(hr.quantity) qty
          FROM harvest_records hr
          JOIN cultivation_lots l ON l.id = hr."lotId"
          WHERE l."cropId" = ${cropId}
            AND hr."workDate" BETWEEN ${from}::date AND ${to}::date
          GROUP BY hr."workerId"
        ),
        m AS (
          SELECT ws."workerId" w, SUM(ws."durationMin") mins
          FROM work_sessions ws
          JOIN cultivation_lots l ON l.id = ws."lotId"
          JOIN task_types tt      ON tt.id = ws."taskTypeId"
          WHERE l."cropId" = ${cropId}
            AND ws."workDate" BETWEEN ${from}::date AND ${to}::date
            AND tt.category = 'HARVEST'::"TaskCategory"
            AND ws.status   = 'COMPLETED'::"WorkStatus"
          GROUP BY ws."workerId"
        )
        SELECT wk.id AS "workerId",
               COALESCE(wk."displayName", wk.name) AS "name",
               wk."employeeCode",
               c.id AS "cropId", c.name AS "cropName", c.color, c."primaryUnit" AS "unit",
               COALESCE(q.qty, 0)::float  AS "quantity",
               COALESCE(m.mins, 0)::float AS "minutes"
        FROM workers wk
        JOIN crops c ON c.id = ${cropId}
        LEFT JOIN q ON q.w = wk.id
        LEFT JOIN m ON m.w = wk.id
        WHERE (q.qty IS NOT NULL OR m.mins IS NOT NULL) AND wk.active
      `)
    : [];

  const dist = cropId ? await cropRateDistribution(cropId, from, to) : null;

  const ranked = rows
    .map((r) => ({
      ...r,
      rate: r.minutes > 0 ? r.quantity / (r.minutes / 60) : null,
    }))
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));

  const prevBy = new Map(farmPrev.map((c) => [c.cropId, c]));

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black">生産性</h1>
        <form className="flex items-center gap-2">
          <input
            type="month"
            name="period"
            defaultValue={period}
            className="rounded-lg border-2 border-earth-200 px-3 py-2 text-sm font-bold"
          />
          {cropId && <input type="hidden" name="crop" value={cropId} />}
          <button type="submit" className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-bold text-white">
            表示
          </button>
        </form>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {farmNow.map((c) => {
          const delta = pctDelta(c.rate, prevBy.get(c.cropId)?.rate ?? null);
          return (
            <StatTile
              key={c.cropId}
              label={`${c.cropName} 農場平均`}
              value={fmtNum(c.rate)}
              unit={`${unitLabel(c.unit)}/h`}
              accent={c.color}
              sub={`前月比 ${fmtPctDelta(delta)} · 総収穫 ${fmtNum(c.quantityKg, 0)}kg`}
            />
          );
        })}
        {farmNow.length === 0 && (
          <p className="col-span-full rounded-xl bg-white p-6 text-center text-sm text-muted">
            この期間の収穫データがありません
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {crops.map((c) => (
          <Link
            key={c.id}
            href={`/admin/productivity?period=${period}&crop=${c.id}`}
            className={`rounded-lg px-3 py-2 text-sm font-bold transition ${
              c.id === cropId ? "text-white" : "bg-white text-muted hover:bg-earth-100"
            }`}
            style={c.id === cropId ? { background: c.color } : undefined}
          >
            {c.name}
          </Link>
        ))}
      </div>

      <SectionCard
        title={`作業者別 収穫効率（${period}）`}
        action={
          dist ? (
            <span className="text-sm text-muted">
              中央値 <strong>{fmtNum(dist.median)}</strong> · 対象 {dist.count} 名
            </span>
          ) : null
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-earth-200 bg-canvas">
              <tr>
                <th className="admin-th">作業者</th>
                <th className="admin-th text-right">収穫量</th>
                <th className="admin-th text-right">作業時間</th>
                <th className="admin-th text-right">効率</th>
                <th className="admin-th text-right">中央値との差</th>
                <th className="admin-th">分布内の位置</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-earth-200/60">
              {ranked.length === 0 && <EmptyRow colSpan={6} />}
              {ranked.map((r) => {
                const gap = dist ? pctDelta(r.rate, dist.median) : null;
                const pos =
                  dist && r.rate != null && dist.max > dist.min
                    ? ((r.rate - dist.min) / (dist.max - dist.min)) * 100
                    : null;
                return (
                  <tr key={r.workerId} className="hover:bg-canvas">
                    <td className="admin-td">
                      <Link
                        href={`/admin/workers/${r.workerId}?period=${period}`}
                        className="font-bold text-brand-700"
                      >
                        {r.name}
                      </Link>
                      <span className="ml-2 text-xs text-muted">{r.employeeCode}</span>
                    </td>
                    <td className="admin-td text-right tabular-nums">
                      {fmtNum(r.quantity, 0)} {unitLabel(r.unit)}
                    </td>
                    <td className="admin-td text-right tabular-nums">{fmtNum(r.minutes / 60, 1)} h</td>
                    <td className="admin-td text-right tabular-nums text-base font-black" style={{ color: r.color }}>
                      {fmtNum(r.rate)}
                    </td>
                    <td className="admin-td text-right tabular-nums">
                      {gap != null ? (
                        <Badge tone={gap >= 0 ? "#16a34a" : "#8a7355"}>{fmtPctDelta(gap)}</Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="admin-td w-40">
                      {pos != null && (
                        <span className="relative block h-2 w-32 rounded-full bg-earth-100">
                          <span
                            className="absolute -top-1 h-4 w-1.5 rounded-full"
                            style={{ left: `${Math.min(100, Math.max(0, pos))}%`, background: r.color }}
                          />
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

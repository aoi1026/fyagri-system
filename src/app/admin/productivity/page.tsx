import Link from "next/link";
import { Prisma } from "@prisma/client";
import type { Unit } from "@prisma/client";
import { db } from "@/lib/db";
import { cropRateDistribution, farmCropStats } from "@/lib/metrics";
import { periodBounds, periodKey, previousPeriod } from "@/lib/date";
import { fmtNum, fmtPctDelta, pctDelta, unitLabel } from "@/lib/units";
import {
  SectionCard,
  StatTile,
  TableShell,
  Badge,
  EmptyRow,
  EmptyState,
  PageHeader,
  FIELD_CONTROL,
} from "@/components/admin/ui";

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
  const selectedCrop = crops.find((c) => c.id === cropId);

  return (
    <div className="flex flex-col gap-section">
      <PageHeader
        title="生産性"
        sub="作物ごとの収穫効率。順位ではなく、中央値との差で読みます。"
        actions={
          <form className="flex shrink-0 items-center gap-2">
            <label className="sr-only" htmlFor="prod-period">
              対象月
            </label>
            <input
              id="prod-period"
              type="month"
              name="period"
              defaultValue={period}
              className={`${FIELD_CONTROL} w-44 tabular-nums`}
            />
            {cropId && <input type="hidden" name="crop" value={cropId} />}
            <button type="submit" className="btn-admin-primary whitespace-nowrap">
              表示
            </button>
          </form>
        }
      />

      {farmNow.length === 0 ? (
        <section className="admin-card">
          <EmptyState
            icon="📉"
            title={`${period} の収穫データがありません`}
            text="この月に収穫記録がないか、収穫作業の時間が記録されていません。別の月を選ぶか、現場アプリの記録状況を確認してください。"
          />
        </section>
      ) : (
        // The crop count is data, not layout: auto-fit keeps five crops on one
        // even row instead of stranding the fifth tile on a line of its own.
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
          {/* Crops are peers here — no lead tile, because "which crop matters
              most" is a question this screen has no business answering. */}
          {farmNow.map((c) => (
            <StatTile
              key={c.cropId}
              label={`${c.cropName} 農場平均`}
              value={fmtNum(c.rate)}
              unit={`${unitLabel(c.unit)}/h`}
              accent={c.color}
              trend={{
                delta: pctDelta(c.rate, prevBy.get(c.cropId)?.rate ?? null),
                label: "前月比",
              }}
              sub={`総収穫 ${fmtNum(c.quantityKg, 0)} kg`}
            />
          ))}
        </div>
      )}

      {/* Crop switcher. The selected crop keeps its own colour so the table's
          rate column below reads as the same series. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-muted">作物</span>
        <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-white p-1 shadow-raised">
          {crops.map((c) => {
            const active = c.id === cropId;
            return (
              <Link
                key={c.id}
                href={`/admin/productivity?period=${period}&crop=${c.id}`}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-bold transition duration-150 ease-out ${
                  active ? "text-white shadow-raised" : "text-muted hover:bg-earth-100 hover:text-ink"
                }`}
                style={active ? { background: c.color } : undefined}
              >
                {!active && (
                  <span
                    aria-hidden
                    className="h-2 w-2 rounded-full"
                    style={{ background: c.color }}
                  />
                )}
                {c.name}
              </Link>
            );
          })}
        </div>
      </div>

      <SectionCard
        title={`作業者別 収穫効率${selectedCrop ? `（${selectedCrop.name}）` : ""}`}
        count={ranked.length}
        sub={period}
        action={
          dist ? (
            <span className="flex items-baseline gap-2 text-sm text-muted">
              中央値
              <strong className="text-base font-black tabular-nums text-ink">
                {fmtNum(dist.median)}
              </strong>
              <span className="tabular-nums">· 対象 {dist.count} 名</span>
            </span>
          ) : null
        }
      >
        <TableShell sticky={ranked.length > 12}>
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th">作業者</th>
                <th className="admin-th admin-th-num">収穫量</th>
                <th className="admin-th admin-th-num">作業時間</th>
                <th className="admin-th admin-th-num">効率</th>
                <th className="admin-th admin-th-num">中央値との差</th>
                <th className="admin-th">分布内の位置</th>
              </tr>
            </thead>
            <tbody>
              {ranked.length === 0 && (
                <EmptyRow
                  colSpan={6}
                  icon="🧑‍🌾"
                  label="この作物の収穫実績がありません"
                  hint="対象月にこの作物の収穫記録と収穫作業の時間が両方そろっている作業者だけが並びます。"
                />
              )}
              {ranked.map((r) => {
                const gap = dist ? pctDelta(r.rate, dist.median) : null;
                const pos =
                  dist && r.rate != null && dist.max > dist.min
                    ? ((r.rate - dist.min) / (dist.max - dist.min)) * 100
                    : null;
                return (
                  <tr key={r.workerId}>
                    <td className="admin-td">
                      <Link
                        href={`/admin/workers/${r.workerId}?period=${period}`}
                        className="link"
                      >
                        {r.name}
                      </Link>
                      <span className="ml-2 font-mono text-xs text-muted">{r.employeeCode}</span>
                    </td>
                    <td className="admin-td admin-td-num">
                      {fmtNum(r.quantity, 0)}
                      <span className="ml-1 text-xs text-muted">{unitLabel(r.unit)}</span>
                    </td>
                    <td className="admin-td admin-td-num text-muted">
                      {fmtNum(r.minutes / 60, 1)} h
                    </td>
                    <td
                      className="admin-td admin-td-num text-base font-black"
                      style={{ color: r.color }}
                    >
                      {fmtNum(r.rate)}
                    </td>
                    <td className="admin-td admin-td-num">
                      {gap != null ? (
                        // Below the median is a training conversation, not a
                        // fault: earth, never berry.
                        <Badge tone={gap >= 0 ? "brand" : "earth"}>{fmtPctDelta(gap)}</Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="admin-td w-44">
                      {pos != null && (
                        <span className="relative block h-2 w-36 rounded-full bg-earth-100">
                          {dist && dist.max > dist.min && (
                            <span
                              aria-hidden
                              className="absolute -top-1 h-4 w-px bg-line-strong"
                              style={{
                                left: `${Math.min(100, Math.max(0, ((dist.median - dist.min) / (dist.max - dist.min)) * 100))}%`,
                              }}
                            />
                          )}
                          <span
                            className="absolute -top-1 h-4 w-1.5 rounded-full"
                            style={{
                              left: `${Math.min(100, Math.max(0, pos))}%`,
                              background: r.color,
                            }}
                          />
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableShell>
      </SectionCard>
    </div>
  );
}

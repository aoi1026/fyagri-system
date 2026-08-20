import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { workerProductivity } from "@/lib/metrics";
import { dateKeyToUtc, formatDuration, periodBounds, periodKey, stampJst } from "@/lib/date";
import { fmtNum, fmtPctDelta, unitLabel } from "@/lib/units";
import { ROLE_LABEL } from "@/lib/auth";
import {
  SectionCard,
  StatTile,
  TableShell,
  Badge,
  EmptyRow,
  EmptyState,
  PageHeader,
  FIELD_CONTROL,
  LINK_ROW,
} from "@/components/admin/ui";
import { RateBand } from "@/components/charts/RateBand";
import { Sparkline } from "@/components/charts/Sparkline";

export const dynamic = "force-dynamic";

/**
 * Per-worker view for managers — the 人材育成 screen.
 *
 * Same numbers the worker sees on their own phone, plus the task-mix breakdown
 * a supervisor needs to interpret them. Deliberately showing both sides the
 * same figures: if a review conversation is going to happen off this data, the
 * worker should never be surprised by a number they had no way to see.
 */
export default async function WorkerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const period = sp.period && /^\d{4}-\d{2}$/.test(sp.period) ? sp.period : periodKey();
  const { from, to } = periodBounds(period);

  // One wave. `worker` fed none of the queries below — they all key off `id`
  // from params — and the task-type lookup was a fourth serial round trip for
  // a table with eleven rows in it, so it is fetched whole and filtered here.
  const [worker, lines, taskMix, recent, allTaskTypes] = await Promise.all([
    db.worker.findUnique({ where: { id } }),
    workerProductivity(id, period, { trendDays: 30 }),
    db.workSession.groupBy({
      by: ["taskTypeId"],
      where: {
        workerId: id,
        status: "COMPLETED",
        workDate: { gte: dateKeyToUtc(from), lte: dateKeyToUtc(to) },
      },
      _sum: { durationMin: true },
      _count: { _all: true },
    }),
    db.workSession.findMany({
      where: { workerId: id, workDate: { gte: dateKeyToUtc(from), lte: dateKeyToUtc(to) } },
      orderBy: { startedAt: "desc" },
      take: 50,
      include: {
        house: { select: { code: true } },
        taskType: { select: { name: true, icon: true, color: true } },
        lot: { select: { crop: { select: { name: true, color: true } } } },
        harvestRecords: { select: { quantity: true, quantityKg: true, unit: true } },
      },
    }),
    db.taskType.findMany({ select: { id: true, name: true, icon: true, color: true } }),
  ]);
  if (!worker) notFound();

  const taskById = new Map(allTaskTypes.map((t) => [t.id, t]));
  const totalMin = taskMix.reduce((a, t) => a + (t._sum.durationMin ?? 0), 0);
  const sortedMix = [...taskMix].sort(
    (a, b) => (b._sum.durationMin ?? 0) - (a._sum.durationMin ?? 0),
  );
  const topTask = taskById.get(sortedMix[0]?.taskTypeId ?? "");

  return (
    <div className="flex flex-col gap-section">
      <PageHeader
        back={{ href: `/admin/workers?period=${period}`, label: "作業者一覧" }}
        title={
          <>
            <span className="text-3xl">{worker.displayName || worker.name}</span>
            <span className="font-mono text-base font-normal text-muted">
              {worker.employeeCode}
            </span>
          </>
        }
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">{ROLE_LABEL[worker.role]}</Badge>
            <span>{worker.lang}</span>
            {worker.hiredOn && (
              <span className="tabular-nums">
                入社 {worker.hiredOn.toISOString().slice(0, 10)}
              </span>
            )}
          </span>
        }
        actions={
          <form className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <label className="sr-only" htmlFor="wd-period">
              対象月
            </label>
            <input
              id="wd-period"
              type="month"
              name="period"
              defaultValue={period}
              className={`${FIELD_CONTROL} min-w-0 flex-1 tabular-nums sm:w-44 sm:flex-none`}
            />
            <button type="submit" className="btn-admin-primary shrink-0 whitespace-nowrap">
              表示
            </button>
          </form>
        }
      />

      {/* 5 spans only close in a 5-column row — see the note on the same shape
          in inventory/page.tsx. */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
        <StatTile
          lead
          span="md:col-span-1 lg:col-span-2"
          label="総工数"
          value={formatDuration(totalMin)}
          tone="earth"
          sub={`${period} の完了作業`}
        />
        <StatTile
          label="作業件数"
          value={taskMix.reduce((a, t) => a + t._count._all, 0)}
          unit="件"
          sub={`${taskMix.length} 種類の作業`}
        />
        <StatTile label="担当作物" value={lines.length} unit="種" sub="収穫実績のある作物" />
        <StatTile
          label="主な作業"
          value={topTask?.name ?? "—"}
          tone="earth"
          sub={
            topTask && totalMin > 0
              ? `工数の ${Math.round(((sortedMix[0]?._sum.durationMin ?? 0) / totalMin) * 100)}%`
              : "実績なし"
          }
        />
      </div>

      {lines.map(({ crop, farmRate, momDelta, vsFarmDelta, distribution, trend }) => (
        <SectionCard
          key={crop.cropId}
          title={`${crop.cropName} の収穫効率`}
          sub={`${period} · 農場平均 ${fmtNum(farmRate)} ${unitLabel(crop.unit)}/h`}
        >
          <div className="grid gap-block p-gutter lg:grid-cols-[260px_1fr]">
            <div className="flex flex-col gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted">効率</p>
                <p className="mt-1 flex items-baseline gap-1">
                  <span className="stat-value" style={{ color: crop.color }}>
                    {fmtNum(crop.rate)}
                  </span>
                  <span className="stat-unit">{unitLabel(crop.unit)}/h</span>
                </p>
              </div>
              <dl className="grid grid-cols-2 gap-4 rounded-xl border border-line bg-canvas p-gutter text-sm">
                <div>
                  <dt className="text-xs text-muted">農場平均</dt>
                  <dd className="font-bold tabular-nums">{fmtNum(farmRate)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">平均比</dt>
                  <dd
                    className={`font-bold tabular-nums ${
                      (vsFarmDelta ?? 0) >= 0 ? "text-brand-700" : "text-earth-700"
                    }`}
                  >
                    {fmtPctDelta(vsFarmDelta)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">前月比</dt>
                  <dd
                    className={`font-bold tabular-nums ${
                      (momDelta ?? 0) >= 0 ? "text-brand-700" : "text-earth-700"
                    }`}
                  >
                    {fmtPctDelta(momDelta)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">総収穫</dt>
                  <dd className="font-bold tabular-nums">
                    {fmtNum(crop.quantity, 0)} {unitLabel(crop.unit)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex flex-col gap-block">
              {distribution && distribution.count >= 3 && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-muted">
                    農場内の分布における位置
                  </p>
                  <RateBand
                    distribution={distribution}
                    myRate={crop.rate}
                    unit={unitLabel(crop.unit)}
                    color={crop.color}
                  />
                </div>
              )}
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted">推移（30日）</p>
                <Sparkline points={trend} color={crop.color} height={72} />
              </div>
            </div>
          </div>
        </SectionCard>
      ))}

      <div className="grid items-start gap-block lg:grid-cols-2">
        <SectionCard title="作業内訳" count={taskMix.length} sub={period}>
          {taskMix.length === 0 ? (
            <EmptyState
              icon="⏱"
              title={`${period} の作業実績はありません`}
              text="完了した作業が記録されると、作業種類ごとの時間配分がここに並びます。"
            />
          ) : (
            <ul className="divide-y divide-line">
              {sortedMix.map((t) => {
                const tt = taskById.get(t.taskTypeId);
                const min = t._sum.durationMin ?? 0;
                const pct = totalMin > 0 ? (min / totalMin) * 100 : 0;
                return (
                  // 112 + 96 + 48px of fixed columns plus the icon and four
                  // gutters needed 340px inside a 311px card at 375, and
                  // SectionCard is `overflow-hidden`, so the percentage was
                  // being clipped away rather than scrolled. Below `sm` the bar
                  // takes its own full-width line; from `sm` up `order` puts
                  // the row back in its designed sequence.
                  <li
                    key={t.taskTypeId}
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap sm:gap-4"
                  >
                    <span className="shrink-0 text-xl" aria-hidden>
                      {tt?.icon}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-bold sm:w-28 sm:flex-none">
                      {tt?.name}
                    </span>
                    <span className="shrink-0 text-sm font-bold tabular-nums sm:order-2 sm:w-24 sm:text-right">
                      {formatDuration(min)}
                    </span>
                    <span className="w-10 shrink-0 text-right text-xs tabular-nums text-muted sm:order-3 sm:w-12">
                      {pct.toFixed(0)}%
                    </span>
                    <span className="h-2 w-full overflow-hidden rounded-full bg-earth-100 sm:order-1 sm:w-auto sm:flex-1">
                      <span
                        className="block h-2 rounded-full"
                        style={{ width: `${pct}%`, background: tt?.color ?? "var(--color-brand-600)" }}
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>

        <SectionCard title="最近の作業" count={recent.length} sub="新しい順・最大50件">
          <TableShell sticky={recent.length > 8}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="admin-th">日時</th>
                  <th className="admin-th">ハウス</th>
                  <th className="admin-th">作業</th>
                  <th className="admin-th admin-th-num">時間</th>
                  <th className="admin-th admin-th-num">収穫</th>
                </tr>
              </thead>
              <tbody>
                {recent.length === 0 && (
                  <EmptyRow
                    colSpan={5}
                    icon="🗒"
                    label={`${period} の作業記録はありません`}
                    hint="別の月を選ぶと、その月の記録を確認できます。"
                  />
                )}
                {recent.map((s) => {
                  // `unit` is copied per harvest row from that row's crop, so a
                  // session touching two crops was adding 束 to kg and printing
                  // the total against whichever unit came back first — a number
                  // with no physical meaning. Only sum in the native unit when
                  // every row agrees; otherwise fall back to quantityKg, which
                  // is stored on every row precisely so a mixed total can be
                  // computed correctly.
                  const units = new Set(s.harvestRecords.map((h) => h.unit));
                  const mixed = units.size > 1;
                  const qty = mixed
                    ? s.harvestRecords.reduce((a, h) => a + h.quantityKg, 0)
                    : s.harvestRecords.reduce((a, h) => a + h.quantity, 0);
                  const unit = mixed ? "KG" : s.harvestRecords[0]?.unit;
                  return (
                    <tr key={s.id}>
                      <td className="admin-td text-xs tabular-nums text-muted">
                        {stampJst(s.startedAt)}
                      </td>
                      <td className="admin-td">
                        <Link href={`/admin/houses/${s.house.code}`} className={LINK_ROW}>
                          {s.house.code}
                        </Link>
                      </td>
                      <td className="admin-td">
                        <span className="mr-1" aria-hidden>
                          {s.taskType.icon}
                        </span>
                        {s.taskType.name}
                      </td>
                      <td className="admin-td admin-td-num">{formatDuration(s.durationMin)}</td>
                      <td className="admin-td admin-td-num font-bold">
                        {qty > 0 ? (
                          <>
                            {fmtNum(qty, mixed ? 1 : 0)}
                            <span className="ml-1 text-xs font-normal text-muted">
                              {unitLabel(unit)}
                            </span>
                          </>
                        ) : (
                          <span className="font-normal text-muted">—</span>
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
    </div>
  );
}

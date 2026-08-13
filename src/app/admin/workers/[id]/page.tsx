import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { workerProductivity } from "@/lib/metrics";
import { dateKeyToUtc, formatDuration, periodBounds, periodKey, stampJst } from "@/lib/date";
import { fmtNum, fmtPctDelta, unitLabel } from "@/lib/units";
import { ROLE_LABEL } from "@/lib/auth";
import { SectionCard, StatTile, Badge, EmptyRow } from "@/components/admin/ui";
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

  const worker = await db.worker.findUnique({ where: { id } });
  if (!worker) notFound();

  const [lines, taskMix, recent] = await Promise.all([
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
        harvestRecords: { select: { quantity: true, unit: true } },
      },
    }),
  ]);

  const taskTypes = await db.taskType.findMany({
    where: { id: { in: taskMix.map((t) => t.taskTypeId) } },
    select: { id: true, name: true, icon: true, color: true },
  });
  const taskById = new Map(taskTypes.map((t) => [t.id, t]));
  const totalMin = taskMix.reduce((a, t) => a + (t._sum.durationMin ?? 0), 0);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/admin/workers?period=${period}`} className="text-sm font-bold text-brand-700">
            ← 作業者一覧
          </Link>
          <h1 className="mt-1 text-3xl font-black">
            {worker.displayName || worker.name}
            <span className="ml-3 font-mono text-base font-normal text-muted">{worker.employeeCode}</span>
          </h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <Badge tone="#16a34a">{ROLE_LABEL[worker.role]}</Badge>
            <span>{worker.lang}</span>
            {worker.hiredOn && <span>入社 {worker.hiredOn.toISOString().slice(0, 10)}</span>}
          </p>
        </div>
        <form className="flex gap-2">
          <input
            type="month"
            name="period"
            defaultValue={period}
            className="rounded-lg border-2 border-earth-200 px-3 py-2 text-sm font-bold"
          />
          <button type="submit" className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-bold text-white">
            表示
          </button>
        </form>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="総工数" value={formatDuration(totalMin)} accent="#8a7355" />
        <StatTile label="作業件数" value={taskMix.reduce((a, t) => a + t._count._all, 0)} unit="件" />
        <StatTile label="作物数" value={lines.length} unit="種" />
        <StatTile
          label="主な作業"
          value={
            taskById.get(
              [...taskMix].sort((a, b) => (b._sum.durationMin ?? 0) - (a._sum.durationMin ?? 0))[0]?.taskTypeId ?? "",
            )?.name ?? "—"
          }
          accent="#0891b2"
        />
      </div>

      {lines.map(({ crop, farmRate, momDelta, vsFarmDelta, distribution, trend }) => (
        <SectionCard key={crop.cropId} title={`${crop.cropName} の収穫効率`}>
          <div className="grid gap-6 p-4 lg:grid-cols-[240px_1fr]">
            <div className="flex flex-col gap-2">
              <div>
                <p className="text-xs font-bold text-muted">効率</p>
                <p className="stat-value" style={{ color: crop.color }}>
                  {fmtNum(crop.rate)}
                  <span className="ml-1 text-base text-muted">{unitLabel(crop.unit)}/h</span>
                </p>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div>
                  <dt className="text-xs text-muted">農場平均</dt>
                  <dd className="font-bold tabular-nums">{fmtNum(farmRate)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">平均比</dt>
                  <dd className="font-bold tabular-nums">{fmtPctDelta(vsFarmDelta)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">前月比</dt>
                  <dd className="font-bold tabular-nums">{fmtPctDelta(momDelta)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">総収穫</dt>
                  <dd className="font-bold tabular-nums">
                    {fmtNum(crop.quantity, 0)} {unitLabel(crop.unit)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex flex-col gap-4">
              {distribution && distribution.count >= 3 && (
                <div>
                  <p className="text-xs font-bold text-muted">農場内の分布における位置</p>
                  <RateBand
                    distribution={distribution}
                    myRate={crop.rate}
                    unit={unitLabel(crop.unit)}
                    color={crop.color}
                  />
                </div>
              )}
              <div>
                <p className="text-xs font-bold text-muted">推移（30日）</p>
                <Sparkline points={trend} color={crop.color} height={72} />
              </div>
            </div>
          </div>
        </SectionCard>
      ))}

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="作業内訳">
          <ul className="divide-y divide-earth-200/60">
            {taskMix.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">実績なし</li>}
            {[...taskMix]
              .sort((a, b) => (b._sum.durationMin ?? 0) - (a._sum.durationMin ?? 0))
              .map((t) => {
                const tt = taskById.get(t.taskTypeId);
                const min = t._sum.durationMin ?? 0;
                const pct = totalMin > 0 ? (min / totalMin) * 100 : 0;
                return (
                  <li key={t.taskTypeId} className="flex items-center gap-3 px-4 py-3">
                    <span className="text-xl" aria-hidden>{tt?.icon}</span>
                    <span className="w-32 shrink-0 font-bold">{tt?.name}</span>
                    <span className="h-2 flex-1 rounded-full bg-earth-100">
                      <span
                        className="block h-2 rounded-full"
                        style={{ width: `${pct}%`, background: tt?.color ?? "#16a34a" }}
                      />
                    </span>
                    <span className="w-24 shrink-0 text-right text-sm tabular-nums">
                      {formatDuration(min)}
                    </span>
                    <span className="w-12 shrink-0 text-right text-xs tabular-nums text-muted">
                      {pct.toFixed(0)}%
                    </span>
                  </li>
                );
              })}
          </ul>
        </SectionCard>

        <SectionCard title="最近の作業">
          <div className="max-h-[480px] overflow-y-auto">
            <table className="w-full">
              <thead className="sticky top-0 border-b border-earth-200 bg-canvas">
                <tr>
                  <th className="admin-th">日時</th>
                  <th className="admin-th">ハウス</th>
                  <th className="admin-th">作業</th>
                  <th className="admin-th text-right">時間</th>
                  <th className="admin-th text-right">収穫</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-earth-200/60">
                {recent.length === 0 && <EmptyRow colSpan={5} />}
                {recent.map((s) => {
                  const qty = s.harvestRecords.reduce((a, h) => a + h.quantity, 0);
                  const unit = s.harvestRecords[0]?.unit;
                  return (
                    <tr key={s.id}>
                      <td className="admin-td text-xs tabular-nums">{stampJst(s.startedAt)}</td>
                      <td className="admin-td">
                        <Link href={`/admin/houses/${s.house.code}`} className="font-bold text-brand-700">
                          {s.house.code}
                        </Link>
                      </td>
                      <td className="admin-td">
                        {s.taskType.icon} {s.taskType.name}
                      </td>
                      <td className="admin-td text-right tabular-nums">{formatDuration(s.durationMin)}</td>
                      <td className="admin-td text-right tabular-nums">
                        {qty > 0 ? `${fmtNum(qty, 0)} ${unitLabel(unit)}` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

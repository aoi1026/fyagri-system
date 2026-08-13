import Link from "next/link";
import { db } from "@/lib/db";
import { dailySummary } from "@/lib/metrics";
import { clockJst, formatDuration, workDate, workDateKey } from "@/lib/date";
import { fmtNum, unitLabel } from "@/lib/units";
import { StatTile, SectionCard, EmptyRow, Badge } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/** Operating picture for today: who is out, where, and what has come in. */
export default async function AdminDashboard() {
  const today = workDateKey();
  const summary = await dailySummary(today);

  const [live, recentIssues, laggingSync] = await Promise.all([
    db.workSession.findMany({
      where: { workDate: workDate(), status: "ACTIVE" },
      orderBy: { startedAt: "asc" },
      take: 30,
      include: {
        worker: { select: { name: true, displayName: true } },
        house: { select: { code: true } },
        taskType: { select: { name: true, icon: true, color: true } },
        lot: { select: { crop: { select: { name: true, color: true } } } },
      },
    }),
    db.qualityIssue.findMany({
      where: { status: { in: ["OPEN", "INVESTIGATING"] } },
      orderBy: [{ severity: "desc" }, { occurredAt: "desc" }],
      take: 6,
      include: {
        house: { select: { code: true } },
        reportedBy: { select: { name: true } },
      },
    }),
    // Records that sat on a device for more than 30 minutes before syncing —
    // a direct read on which houses actually have dead signal.
    db.workSession.findMany({
      where: { workDate: workDate(), syncLagSec: { gt: 1800 } },
      select: { syncLagSec: true, house: { select: { code: true } } },
      orderBy: { syncLagSec: "desc" },
      take: 5,
    }),
  ]);

  const totalKg = summary.harvestByCrop.reduce((a, c) => a + c.quantityKg, 0);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-black">ダッシュボード</h1>
        <p className="text-sm font-bold text-muted">{today}（JST）</p>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="稼働中の作業者" value={summary.activeWorkers} unit="名" sub={`作業中 ${summary.activeSessions} 件`} />
        <StatTile label="稼働ハウス" value={summary.housesTouched} unit="棟" />
        <StatTile label="総作業時間" value={formatDuration(summary.totalMinutes)} accent="#8a7355" />
        <StatTile label="本日収穫（kg換算）" value={fmtNum(totalKg, 1)} unit="kg" />
        <StatTile
          label="未対応の品質問題"
          value={summary.openIssues}
          unit="件"
          accent={summary.openIssues > 0 ? "#be123c" : "#16a34a"}
          href="/admin/quality"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <SectionCard
            title={`作業中（${live.length}）`}
            action={<Link href="/admin/plan" className="text-sm font-bold text-brand-700">計画を見る →</Link>}
          >
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="border-b border-earth-200 bg-canvas">
                  <tr>
                    <th className="admin-th">作業者</th>
                    <th className="admin-th">ハウス</th>
                    <th className="admin-th">作物</th>
                    <th className="admin-th">作業</th>
                    <th className="admin-th">開始</th>
                    <th className="admin-th">経過</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-earth-200/60">
                  {live.length === 0 && <EmptyRow colSpan={6} label="現在作業中の記録はありません" />}
                  {live.map((s) => (
                    <tr key={s.id} className="hover:bg-canvas">
                      <td className="admin-td font-bold">{s.worker.displayName || s.worker.name}</td>
                      <td className="admin-td">
                        <Link href={`/admin/houses/${s.house.code}`} className="font-bold text-brand-700">
                          {s.house.code}
                        </Link>
                      </td>
                      <td className="admin-td">
                        {s.lot && (
                          <Badge tone={s.lot.crop.color}>{s.lot.crop.name}</Badge>
                        )}
                      </td>
                      <td className="admin-td">
                        {s.taskType.icon} {s.taskType.name}
                      </td>
                      <td className="admin-td tabular-nums">{clockJst(s.startedAt)}</td>
                      <td className="admin-td tabular-nums font-bold">
                        {formatDuration(Math.floor((Date.now() - s.startedAt.getTime()) / 60000))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>

        <div className="flex flex-col gap-6">
          <SectionCard title="本日の収穫">
            <ul className="divide-y divide-earth-200/60">
              {summary.harvestByCrop.length === 0 && (
                <li className="px-4 py-8 text-center text-sm text-muted">まだ収穫の記録はありません</li>
              )}
              {summary.harvestByCrop.map((c) => (
                <li key={c.cropId} className="flex items-center justify-between px-4 py-3">
                  <span className="flex items-center gap-2 font-bold">
                    <span className="h-3 w-3 rounded-full" style={{ background: c.color }} aria-hidden />
                    {c.cropName}
                  </span>
                  <span className="text-right">
                    <span className="block text-lg font-black tabular-nums" style={{ color: c.color }}>
                      {fmtNum(c.quantity, 0)} {unitLabel(c.unit)}
                    </span>
                    <span className="block text-xs text-muted">{fmtNum(c.quantityKg, 1)} kg</span>
                  </span>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard
            title="品質アラート"
            action={<Link href="/admin/quality" className="text-sm font-bold text-brand-700">一覧 →</Link>}
          >
            <ul className="divide-y divide-earth-200/60">
              {recentIssues.length === 0 && (
                <li className="px-4 py-8 text-center text-sm text-muted">未対応の問題はありません</li>
              )}
              {recentIssues.map((q) => (
                <li key={q.id} className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Badge tone={q.severity === "HIGH" ? "#dc2626" : q.severity === "MEDIUM" ? "#ca8a04" : "#65a30d"}>
                      {q.category}
                    </Badge>
                    <Link href={`/admin/houses/${q.house.code}`} className="font-bold text-brand-700">
                      {q.house.code}
                    </Link>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted">{q.description}</p>
                </li>
              ))}
            </ul>
          </SectionCard>

          {laggingSync.length > 0 && (
            <SectionCard title="通信が不安定なハウス">
              <ul className="divide-y divide-earth-200/60">
                {laggingSync.map((s, i) => (
                  <li key={i} className="flex items-center justify-between px-4 py-2 text-sm">
                    <span className="font-bold">{s.house.code}</span>
                    <span className="text-muted">
                      同期遅延 {formatDuration(Math.round((s.syncLagSec ?? 0) / 60))}
                    </span>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
        </div>
      </div>
    </div>
  );
}

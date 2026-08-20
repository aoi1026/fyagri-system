import Link from "next/link";
import { db } from "@/lib/db";
import { dailySummary } from "@/lib/metrics";
import { clockJst, formatDuration, workDate, workDateKey } from "@/lib/date";
import { fmtNum, unitLabel } from "@/lib/units";
import {
  StatTile,
  SectionCard,
  SectionLink,
  TableShell,
  EmptyRow,
  EmptyState,
  Badge,
  LINK,
  LINK_ROW,
  STICKY_CELL,
  STICKY_HEAD,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/** Operating picture for today: who is out, where, and what has come in. */
export default async function AdminDashboard() {
  const today = workDateKey();

  // One wave, not two. Nothing below consumes `summary`, so awaiting it first
  // only bought an extra serial round trip to Postgres — invisible on a local
  // socket, 2–10ms per wave against a managed instance in another AZ.
  const [summary, live, recentIssues, laggingSync] = await Promise.all([
    dailySummary(today),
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
  const maxCropKg = Math.max(...summary.harvestByCrop.map((c) => c.quantityKg), 0);

  return (
    <div className="flex flex-col gap-section">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black">ダッシュボード</h1>
          <p className="mt-1 text-sm text-muted">本日の稼働状況（自動更新なし・再読み込みで最新）</p>
        </div>
        <p className="chip chip-quiet px-3 py-1.5 text-sm font-bold tabular-nums">
          <span aria-hidden>📅</span>
          {today}（JST）
        </p>
      </header>

      {/* One lead tile, then supporting figures. The manager's first question in
          the morning is "who is out right now", so that number is the one that
          reads from across the office.
          Six spans (lead counts double) divide by 2, 3 and 6, so the row closes
          at every step. The middle step matters: jumping straight to six at
          1024 — iPad Pro portrait exactly — gave 150px tiles and wrapped
          「189時間27分」 onto two lines. */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatTile
          lead
          label="稼働中の作業者"
          value={summary.activeWorkers}
          unit="名"
          sub={`${summary.activeSessions} 件が進行中 · 本日完了 ${summary.completedSessions} 件`}
        />
        <StatTile
          label="稼働ハウス"
          value={summary.housesTouched}
          unit="棟"
          sub="本日記録あり"
        />
        <StatTile
          label="総作業時間"
          value={formatDuration(summary.totalMinutes)}
          tone="earth"
          sub="本日の全作業の合計"
        />
        <StatTile
          label="本日収穫"
          value={fmtNum(totalKg, 1)}
          unit="kg"
          sub={
            summary.harvestByCrop.length > 0
              ? `${summary.harvestByCrop.length} 作物から`
              : "記録待ち"
          }
        />
        <StatTile
          label="未対応の品質問題"
          value={summary.openIssues}
          unit="件"
          tone={summary.openIssues > 0 ? "berry" : "brand"}
          sub={summary.openIssues > 0 ? "確認が必要です" : "滞留なし"}
          href="/admin/quality"
        />
      </div>

      <SectionCard
        title="作業中"
        count={live.length}
        sub={live.length > 0 ? "現場アプリから届いた進行中の記録" : undefined}
        action={<SectionLink href="/admin/plan">計画を見る</SectionLink>}
      >
        <TableShell sticky={live.length > 12}>
          <table className="admin-table">
            <thead>
              <tr>
                {/* Six columns / 547px in a 326px shell: contained, but the
                    name is the first column and 経過 is the last, so the two
                    things read together are at opposite ends of the scroll.
                    Freeze the name. */}
                <th className={`admin-th ${STICKY_HEAD}`}>作業者</th>
                <th className="admin-th">ハウス</th>
                <th className="admin-th">作物</th>
                <th className="admin-th">作業</th>
                <th className="admin-th admin-th-num">開始</th>
                <th className="admin-th admin-th-num">経過</th>
              </tr>
            </thead>
            <tbody>
              {live.length === 0 && (
                <EmptyRow
                  colSpan={6}
                  icon="🌤"
                  label="いま作業中の記録はありません"
                  hint="作業者が現場アプリで作業を開始すると、この一覧にリアルタイムで並びます。"
                  action={
                    <Link href="/admin/plan" className="btn-admin-primary whitespace-nowrap">
                      本日の配員を確認する
                    </Link>
                  }
                />
              )}
              {live.map((s) => (
                <tr key={s.id}>
                  <td className={`admin-td ${STICKY_CELL} font-bold`}>
                    {s.worker.displayName || s.worker.name}
                  </td>
                  <td className="admin-td">
                    <Link href={`/admin/houses/${s.house.code}`} className={LINK_ROW}>
                      {s.house.code}
                    </Link>
                  </td>
                  <td className="admin-td">
                    {s.lot && <Badge tone={s.lot.crop.color}>{s.lot.crop.name}</Badge>}
                  </td>
                  <td className="admin-td">
                    <span className="mr-1" aria-hidden>
                      {s.taskType.icon}
                    </span>
                    {s.taskType.name}
                  </td>
                  <td className="admin-td admin-td-num text-muted">{clockJst(s.startedAt)}</td>
                  <td className="admin-td admin-td-num font-bold">
                    {formatDuration(Math.floor((Date.now() - s.startedAt.getTime()) / 60000))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      </SectionCard>

      {/* `items-start` matters: without it an empty panel is stretched to the
          height of its tallest sibling and the dashboard grows a white void.
          The sync panel only exists on bad-signal days, so the row re-balances
          to two columns when it is absent instead of leaving a gap. */}
      <div
        className={`grid items-start gap-block ${
          laggingSync.length > 0 ? "lg:grid-cols-3" : "lg:grid-cols-2"
        }`}
      >
        <SectionCard
          title="本日の収穫"
          sub={totalKg > 0 ? `合計 ${fmtNum(totalKg, 1)} kg` : undefined}
        >
          {summary.harvestByCrop.length === 0 ? (
            <EmptyState
              icon="🧺"
              title="まだ収穫の記録はありません"
              text="収穫はハウスごとに現場アプリで計量入力されます。届き次第、作物別にここへ積み上がります。"
            />
          ) : (
            <ul className="divide-y divide-line">
              {summary.harvestByCrop.map((c) => (
                <li key={c.cropId} className="flex flex-col gap-2 px-4 py-3">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="flex min-w-0 items-center gap-2 font-bold">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ background: c.color }}
                        aria-hidden
                      />
                      <span className="truncate">{c.cropName}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-lg font-black tabular-nums">
                        {fmtNum(c.quantity, 0)}
                        <span className="ml-1 text-sm font-bold text-muted">
                          {unitLabel(c.unit)}
                        </span>
                      </span>
                      <span className="block text-xs tabular-nums text-muted">
                        {fmtNum(c.quantityKg, 1)} kg
                      </span>
                    </span>
                  </div>
                  {/* Share of today's total — the comparison a list of numbers
                      alone makes you do in your head. */}
                  <span className="block h-1.5 w-full overflow-hidden rounded-full bg-earth-100">
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${maxCropKg > 0 ? Math.max(4, (c.quantityKg / maxCropKg) * 100) : 0}%`,
                        background: c.color,
                      }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="品質アラート"
          count={recentIssues.length || undefined}
          action={<SectionLink href="/admin/quality">一覧</SectionLink>}
        >
          {recentIssues.length === 0 ? (
            <EmptyState
              icon="✅"
              title="未対応の問題はありません"
              text="現場から品質問題が報告されると、重大度の高い順にここへ表示されます。"
            />
          ) : (
            <ul className="divide-y divide-line">
              {recentIssues.map((q) => (
                <li
                  key={q.id}
                  className="flex flex-col gap-1 px-4 py-3 transition-colors duration-150 ease-out hover:bg-earth-50"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={
                        q.severity === "HIGH" ? "berry" : q.severity === "MEDIUM" ? "amber" : "earth"
                      }
                    >
                      {q.category}
                    </Badge>
                    <Link href={`/admin/houses/${q.house.code}`} className={`${LINK} text-sm`}>
                      {q.house.code}
                    </Link>
                    <span className="text-xs text-muted">{q.reportedBy.name}</span>
                  </div>
                  <p className="line-clamp-2 text-sm text-muted">{q.description}</p>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        {laggingSync.length > 0 && (
          <SectionCard title="通信が不安定なハウス" sub="30分以上遅れて同期">
            <ul className="divide-y divide-line">
              {laggingSync.map((s, i) => (
                <li key={i} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                  <span className="font-bold">{s.house.code}</span>
                  {/* Offline and slow sync are expected in a greenhouse: amber
                      "look at this eventually", never an error red. */}
                  <Badge tone="amber">
                    遅延 {formatDuration(Math.round((s.syncLagSec ?? 0) / 60))}
                  </Badge>
                </li>
              ))}
            </ul>
          </SectionCard>
        )}
      </div>
    </div>
  );
}

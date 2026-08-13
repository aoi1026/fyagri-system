import Link from "next/link";
import { db } from "@/lib/db";
import { dateKeyToUtc, formatDuration, workDateKey } from "@/lib/date";
import { fmtNum } from "@/lib/units";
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
import { AssignmentForm } from "@/components/admin/AssignmentForm";
import { deleteAssignment } from "./actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; tone: string }> = {
  PLANNED: { label: "予定", tone: "neutral" },
  IN_PROGRESS: { label: "作業中", tone: "amber" },
  DONE: { label: "完了", tone: "brand" },
};

/**
 * 日次作業計画・配員.
 *
 * Plan and actual sit in the same table on purpose. A plan you cannot compare
 * against reality is just a wish list — showing 予定 minutes beside 実績 minutes
 * is what turns this screen into the feedback loop for 作業標準化.
 */
export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const { date } = await searchParams;
  const dateKey = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : workDateKey();
  const d = dateKeyToUtc(dateKey);

  const [assignments, sessions, workers, houses, taskTypes] = await Promise.all([
    db.workAssignment.findMany({
      where: { workDate: d },
      orderBy: [{ worker: { employeeCode: "asc" } }, { sortOrder: "asc" }],
      include: {
        worker: { select: { id: true, name: true, displayName: true, employeeCode: true } },
        house: { select: { code: true } },
        taskType: { select: { name: true, icon: true, color: true } },
        lot: { select: { lotCode: true, crop: { select: { name: true, color: true } } } },
      },
    }),
    db.workSession.findMany({
      where: { workDate: d },
      select: { assignmentId: true, workerId: true, durationMin: true, status: true },
    }),
    db.worker.findMany({
      where: { active: true },
      orderBy: { employeeCode: "asc" },
      select: { id: true, name: true, displayName: true, employeeCode: true },
    }),
    db.house.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }],
      select: {
        id: true,
        code: true,
        lots: {
          where: { status: { in: ["GROWING", "HARVESTING"] } },
          select: { id: true, lotCode: true, crop: { select: { name: true } } },
        },
      },
    }),
    db.taskType.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, icon: true },
    }),
  ]);

  const actualByAssignment = new Map<string, number>();
  for (const s of sessions) {
    if (!s.assignmentId) continue;
    actualByAssignment.set(
      s.assignmentId,
      (actualByAssignment.get(s.assignmentId) ?? 0) + (s.durationMin ?? 0),
    );
  }

  const plannedMin = assignments.reduce((a, x) => a + (x.plannedMinutes ?? 0), 0);
  const actualMin = sessions.reduce((a, s) => a + (s.durationMin ?? 0), 0);
  const assignedWorkers = new Set(assignments.map((a) => a.workerId)).size;
  const unplanned = workers.filter((w) => !assignments.some((a) => a.workerId === w.id));

  const shift = (days: number) => {
    const t = new Date(d);
    t.setUTCDate(t.getUTCDate() + days);
    return t.toISOString().slice(0, 10);
  };

  const isToday = dateKey === workDateKey();

  return (
    <div className="flex flex-col gap-section">
      <PageHeader
        title="作業計画・配員"
        sub={`${dateKey}${isToday ? "（今日）" : ""} の計画と実績`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/admin/plan?date=${shift(-1)}`} className="btn-admin whitespace-nowrap">
              <span aria-hidden>←</span> 前日
            </Link>
            <form className="flex shrink-0 items-center gap-2">
              <label className="sr-only" htmlFor="plan-date">
                表示する日付
              </label>
              <input
                id="plan-date"
                type="date"
                name="date"
                defaultValue={dateKey}
                className={`${FIELD_CONTROL} w-44 tabular-nums`}
              />
              <button type="submit" className="btn-admin-primary whitespace-nowrap">
                表示
              </button>
            </form>
            <Link href={`/admin/plan?date=${shift(1)}`} className="btn-admin whitespace-nowrap">
              翌日 <span aria-hidden>→</span>
            </Link>
            {!isToday && (
              <Link href="/admin/plan" className="btn-admin-quiet whitespace-nowrap">
                今日へ
              </Link>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatTile
          lead
          label="配員済みの作業者"
          value={assignedWorkers}
          unit="名"
          sub={
            unplanned.length > 0
              ? `未配員 ${unplanned.length} 名 · 配員 ${assignments.length} 件`
              : `全員に予定あり · 配員 ${assignments.length} 件`
          }
        />
        <StatTile label="計画工数" value={formatDuration(plannedMin)} tone="earth" sub="予定の合計" />
        <StatTile label="実績工数" value={formatDuration(actualMin)} sub="記録済みの合計" />
        <StatTile
          label="計画比"
          value={plannedMin > 0 ? `${fmtNum((actualMin / plannedMin) * 100, 0)}%` : "—"}
          tone={plannedMin > 0 && actualMin > plannedMin ? "amber" : "brand"}
          // Over plan is worth a look, not an alarm: amber, never berry.
          sub={
            plannedMin > 0
              ? actualMin > plannedMin
                ? "計画を超過しています"
                : "計画の範囲内"
              : "計画工数が未入力です"
          }
        />
      </div>

      <div className="grid items-start gap-block xl:grid-cols-[1fr_360px]">
        <SectionCard title="配員一覧" count={assignments.length}>
          <TableShell sticky={assignments.length > 12}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="admin-th">作業者</th>
                  <th className="admin-th">ハウス</th>
                  <th className="admin-th">作物</th>
                  <th className="admin-th">作業</th>
                  <th className="admin-th admin-th-num">予定</th>
                  <th className="admin-th admin-th-num">実績</th>
                  <th className="admin-th">状態</th>
                  <th className="admin-th">
                    <span className="sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {assignments.length === 0 && (
                  <EmptyRow
                    colSpan={8}
                    icon="🗒"
                    label="この日の配員はまだありません"
                    hint="右の「配員を追加」から、作業者・ハウス・作業を選んで割り当てます。前日の計画をコピーする代わりに、1件ずつ確認しながら組めます。"
                  />
                )}
                {assignments.map((a) => {
                  const actual = actualByAssignment.get(a.id) ?? 0;
                  const over = a.plannedMinutes ? actual > a.plannedMinutes * 1.2 : false;
                  const st = STATUS[a.status] ?? { label: a.status, tone: "neutral" };
                  return (
                    <tr key={a.id}>
                      <td className="admin-td">
                        <span className="font-bold">{a.worker.displayName || a.worker.name}</span>
                        <span className="ml-2 font-mono text-xs text-muted">
                          {a.worker.employeeCode}
                        </span>
                      </td>
                      <td className="admin-td">
                        <Link href={`/admin/houses/${a.house.code}`} className="link">
                          {a.house.code}
                        </Link>
                      </td>
                      <td className="admin-td">
                        {a.lot && <Badge tone={a.lot.crop.color}>{a.lot.crop.name}</Badge>}
                      </td>
                      <td className="admin-td">
                        <span className="mr-1" aria-hidden>
                          {a.taskType.icon}
                        </span>
                        {a.taskType.name}
                      </td>
                      <td className="admin-td admin-td-num text-muted">
                        {a.plannedMinutes ? formatDuration(a.plannedMinutes) : "—"}
                      </td>
                      <td
                        className={`admin-td admin-td-num font-bold ${over ? "text-berry-700" : ""}`}
                        title={over ? "予定の120%を超えています" : undefined}
                      >
                        {actual > 0 ? formatDuration(actual) : "—"}
                      </td>
                      <td className="admin-td">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                      <td className="admin-td">
                        {a.status === "PLANNED" && (
                          <form action={deleteAssignment}>
                            <input type="hidden" name="id" value={a.id} />
                            <button
                              type="submit"
                              className="rounded-lg px-2 py-1 text-xs font-bold text-berry-700 transition duration-150 ease-out hover:bg-berry-50"
                            >
                              削除
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableShell>
        </SectionCard>

        <div className="flex flex-col gap-block">
          <SectionCard title="配員を追加" sub={dateKey}>
            <div className="p-gutter">
              <AssignmentForm
                dateKey={dateKey}
                workers={workers}
                houses={houses}
                taskTypes={taskTypes}
              />
            </div>
          </SectionCard>

          <SectionCard
            title="未配員"
            count={unplanned.length}
            sub={unplanned.length > 0 ? "この日の予定がない作業者" : undefined}
          >
            {unplanned.length === 0 ? (
              <EmptyState
                icon="🙌"
                title="全員に予定があります"
                text="この日、稼働中の作業者はすべて何らかの作業に割り当てられています。"
              />
            ) : (
              <ul className="flex flex-wrap gap-2 p-gutter">
                {unplanned.map((w) => (
                  <li key={w.id} className="chip chip-neutral">
                    {w.displayName || w.name}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

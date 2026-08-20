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
  CardList,
  CardItem,
  CardFigures,
  WideOnly,
  FIELD_CONTROL,
  LINK,
  LINK_ROW,
} from "@/components/admin/ui";
import { AssignmentForm } from "@/components/admin/AssignmentForm";
import { DeleteAssignmentButton } from "@/components/admin/DeleteAssignmentButton";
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
            <form className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
              <label className="sr-only" htmlFor="plan-date">
                表示する日付
              </label>
              <input
                id="plan-date"
                type="date"
                name="date"
                defaultValue={dateKey}
                className={`${FIELD_CONTROL} min-w-0 flex-1 tabular-nums sm:w-44 sm:flex-none`}
              />
              <button type="submit" className="btn-admin-primary shrink-0 whitespace-nowrap">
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

      {/* 5 spans only close in a 5-column row — see the note on the same shape
          in inventory/page.tsx. */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
        <StatTile
          lead
          span="md:col-span-1 lg:col-span-2"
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
          {/* Eight columns, 811px in a 326px shell. 状態 and the delete action
              are the last two, so on a phone you can see who is assigned but
              not whether they are 予定/作業中/完了 — and cancelling one means
              scrolling ~500px right, where the worker's name is no longer on
              screen. Deleting an unidentified row is not a thing this screen
              should be able to do. */}
          {assignments.length === 0 ? (
            <div className="md:hidden">
              <EmptyState
                icon="🗒"
                title="この日の配員はまだありません"
                text="下の「配員を追加」から、作業者・ハウス・作業を選んで割り当てます。前日の計画をコピーする代わりに、1件ずつ確認しながら組めます。"
              />
            </div>
          ) : (
            <CardList>
              {assignments.map((a) => {
                const actual = actualByAssignment.get(a.id) ?? 0;
                const over = a.plannedMinutes ? actual > a.plannedMinutes * 1.2 : false;
                const st = STATUS[a.status] ?? { label: a.status, tone: "neutral" };
                const who = a.worker.displayName || a.worker.name;
                return (
                  <CardItem key={a.id}>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-black">{who}</span>
                      <span className="font-mono text-xs text-muted">{a.worker.employeeCode}</span>
                      <span className="ml-auto">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </span>
                    </div>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                      <Link href={`/admin/houses/${a.house.code}`} className={LINK}>
                        {a.house.code}
                      </Link>
                      {a.lot && <Badge tone={a.lot.crop.color}>{a.lot.crop.name}</Badge>}
                      <span>
                        <span className="mr-1" aria-hidden>
                          {a.taskType.icon}
                        </span>
                        {a.taskType.name}
                      </span>
                    </p>
                    <CardFigures
                      items={[
                        {
                          label: "予定",
                          value: a.plannedMinutes ? formatDuration(a.plannedMinutes) : "—",
                        },
                        {
                          label: "実績",
                          value: (
                            <span
                              className={`flex items-center gap-1 ${over ? "text-berry-700" : ""}`}
                            >
                              {actual > 0 ? formatDuration(actual) : "—"}
                              {over && <Badge tone="amber">超過</Badge>}
                            </span>
                          ),
                        },
                      ]}
                    />
                    {a.status === "PLANNED" && (
                      <form action={deleteAssignment}>
                        <input type="hidden" name="id" value={a.id} />
                        <DeleteAssignmentButton label={`${who} / ${a.house.code}`} />
                      </form>
                    )}
                  </CardItem>
                );
              })}
            </CardList>
          )}

          <WideOnly>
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
                    // Not "右の": the form is a sidebar only from xl up.
                    hint="「配員を追加」から、作業者・ハウス・作業を選んで割り当てます。前日の計画をコピーする代わりに、1件ずつ確認しながら組めます。"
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
                        <Link href={`/admin/houses/${a.house.code}`} className={LINK_ROW}>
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
                      {/* The reason this figure turned red used to live only in
                          a `title` — a native tooltip, which never fires
                          without a hover. On the tablet this screen is used on,
                          that left an alarming red duration with no way to
                          learn what threshold it crossed. The badge says it. */}
                      <td
                        className={`admin-td admin-td-num font-bold ${over ? "text-berry-700" : ""}`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {actual > 0 ? formatDuration(actual) : "—"}
                          {over && <Badge tone="amber">超過</Badge>}
                        </span>
                      </td>
                      <td className="admin-td">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                      <td className="admin-td">
                        {a.status === "PLANNED" && (
                          <form action={deleteAssignment}>
                            <input type="hidden" name="id" value={a.id} />
                            <DeleteAssignmentButton
                              label={`${a.worker.displayName || a.worker.name} / ${a.house.code}`}
                            />
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableShell>
          </WideOnly>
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

import Link from "next/link";
import { db } from "@/lib/db";
import { dateKeyToUtc, formatDuration, workDateKey } from "@/lib/date";
import { fmtNum } from "@/lib/units";
import { SectionCard, StatTile, Badge, EmptyRow } from "@/components/admin/ui";
import { AssignmentForm } from "@/components/admin/AssignmentForm";
import { deleteAssignment } from "./actions";

export const dynamic = "force-dynamic";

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

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black">作業計画・配員</h1>
        <div className="flex items-center gap-2">
          <Link href={`/admin/plan?date=${shift(-1)}`} className="rounded-lg border-2 border-earth-200 px-3 py-2 text-sm font-bold">
            ← 前日
          </Link>
          <form>
            <input
              type="date"
              name="date"
              defaultValue={dateKey}
              className="rounded-lg border-2 border-earth-200 px-3 py-2 text-sm font-bold"
            />
            <button type="submit" className="ml-2 rounded-lg bg-brand-600 px-3 py-2 text-sm font-bold text-white">
              表示
            </button>
          </form>
          <Link href={`/admin/plan?date=${shift(1)}`} className="rounded-lg border-2 border-earth-200 px-3 py-2 text-sm font-bold">
            翌日 →
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="配員済み" value={assignedWorkers} unit="名" sub={`未配員 ${unplanned.length} 名`} />
        <StatTile label="計画工数" value={formatDuration(plannedMin)} accent="#8a7355" />
        <StatTile label="実績工数" value={formatDuration(actualMin)} />
        <StatTile
          label="計画比"
          value={plannedMin > 0 ? `${fmtNum((actualMin / plannedMin) * 100, 0)}%` : "—"}
          accent={actualMin > plannedMin ? "#be123c" : "#16a34a"}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <SectionCard title={`配員一覧（${assignments.length}）`}>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-earth-200 bg-canvas">
                <tr>
                  <th className="admin-th">作業者</th>
                  <th className="admin-th">ハウス</th>
                  <th className="admin-th">作物</th>
                  <th className="admin-th">作業</th>
                  <th className="admin-th text-right">予定</th>
                  <th className="admin-th text-right">実績</th>
                  <th className="admin-th">状態</th>
                  <th className="admin-th" />
                </tr>
              </thead>
              <tbody className="divide-y divide-earth-200/60">
                {assignments.length === 0 && <EmptyRow colSpan={8} label="この日の配員はありません" />}
                {assignments.map((a) => {
                  const actual = actualByAssignment.get(a.id) ?? 0;
                  const over = a.plannedMinutes ? actual > a.plannedMinutes * 1.2 : false;
                  return (
                    <tr key={a.id} className="hover:bg-canvas">
                      <td className="admin-td font-bold">
                        <span className="text-xs text-muted">{a.worker.employeeCode}</span>{" "}
                        {a.worker.displayName || a.worker.name}
                      </td>
                      <td className="admin-td">
                        <Link href={`/admin/houses/${a.house.code}`} className="font-bold text-brand-700">
                          {a.house.code}
                        </Link>
                      </td>
                      <td className="admin-td">
                        {a.lot && <Badge tone={a.lot.crop.color}>{a.lot.crop.name}</Badge>}
                      </td>
                      <td className="admin-td">
                        {a.taskType.icon} {a.taskType.name}
                      </td>
                      <td className="admin-td text-right tabular-nums text-muted">
                        {a.plannedMinutes ? formatDuration(a.plannedMinutes) : "—"}
                      </td>
                      <td className={`admin-td text-right tabular-nums font-bold ${over ? "text-berry-600" : ""}`}>
                        {actual > 0 ? formatDuration(actual) : "—"}
                      </td>
                      <td className="admin-td">
                        <Badge
                          tone={
                            a.status === "DONE" ? "#16a34a" : a.status === "IN_PROGRESS" ? "#ca8a04" : "#5b6b62"
                          }
                        >
                          {a.status === "DONE" ? "完了" : a.status === "IN_PROGRESS" ? "作業中" : "予定"}
                        </Badge>
                      </td>
                      <td className="admin-td">
                        {a.status === "PLANNED" && (
                          <form action={deleteAssignment}>
                            <input type="hidden" name="id" value={a.id} />
                            <button type="submit" className="text-xs font-bold text-berry-600 hover:underline">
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
          </div>
        </SectionCard>

        <div className="flex flex-col gap-6">
          <SectionCard title="配員を追加">
            <div className="p-4">
              <AssignmentForm
                dateKey={dateKey}
                workers={workers}
                houses={houses}
                taskTypes={taskTypes}
              />
            </div>
          </SectionCard>

          {unplanned.length > 0 && (
            <SectionCard title={`未配員（${unplanned.length}）`}>
              <ul className="flex flex-wrap gap-2 p-4">
                {unplanned.map((w) => (
                  <li key={w.id} className="chip bg-earth-100 text-muted">
                    {w.displayName || w.name}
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

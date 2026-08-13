import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fullStampJst, formatDuration } from "@/lib/date";
import { SectionCard, StatTile, Badge, EmptyRow } from "@/components/admin/ui";
import { resolveIssue } from "./actions";

export const dynamic = "force-dynamic";

const SEVERITY_TONE = { HIGH: "#dc2626", MEDIUM: "#ca8a04", LOW: "#65a30d" } as const;
const SEVERITY_LABEL = { HIGH: "重大", MEDIUM: "中", LOW: "軽微" } as const;

/**
 * 品質管理・トレーサビリティ.
 *
 * Each issue is shown with the work context that surrounded it — which lot, and
 * who was working in that house at that moment. The brief was explicit that the
 * goal is *not* automatic attribution of blame, so this page presents the facts
 * side by side and stops there: no fault field, no automatic assignment. The
 * manager reads it and decides.
 */
export default async function QualityPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const where: Prisma.QualityIssueWhereInput =
    status === "all" ? {} : { status: { in: ["OPEN", "INVESTIGATING"] } };

  const [issues, counts] = await Promise.all([
    db.qualityIssue.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }],
      take: 200,
      include: {
        house: { select: { code: true } },
        lot: { select: { lotCode: true, crop: { select: { name: true, color: true } } } },
        reportedBy: { select: { name: true, displayName: true } },
        workSession: {
          include: {
            worker: { select: { name: true, displayName: true } },
            taskType: { select: { name: true, icon: true } },
          },
        },
        photos: { select: { id: true } },
      },
    }),
    db.qualityIssue.groupBy({ by: ["severity"], _count: { _all: true }, where: { status: { in: ["OPEN", "INVESTIGATING"] } } }),
  ]);

  const bySeverity = (s: string) => counts.find((c) => c.severity === s)?._count._all ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black">品質管理</h1>
        <div className="flex gap-2">
          <Link
            href="/admin/quality"
            className={`rounded-lg px-3 py-2 text-sm font-bold ${status !== "all" ? "bg-brand-600 text-white" : "bg-white text-muted"}`}
          >
            未対応
          </Link>
          <Link
            href="/admin/quality?status=all"
            className={`rounded-lg px-3 py-2 text-sm font-bold ${status === "all" ? "bg-brand-600 text-white" : "bg-white text-muted"}`}
          >
            すべて
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-3 gap-3">
        <StatTile label="重大" value={bySeverity("HIGH")} unit="件" accent={SEVERITY_TONE.HIGH} />
        <StatTile label="中" value={bySeverity("MEDIUM")} unit="件" accent={SEVERITY_TONE.MEDIUM} />
        <StatTile label="軽微" value={bySeverity("LOW")} unit="件" accent={SEVERITY_TONE.LOW} />
      </div>

      <SectionCard title={`品質記録（${issues.length}）`}>
        <ul className="divide-y divide-earth-200/60">
          {issues.length === 0 && <li className="px-4 py-10 text-center text-sm text-muted">記録がありません</li>}
          {issues.map((q) => (
            <li key={q.id} className="flex flex-wrap items-start gap-4 px-4 py-4 hover:bg-canvas">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={SEVERITY_TONE[q.severity]}>{SEVERITY_LABEL[q.severity]}</Badge>
                  <span className="font-black">{q.category}</span>
                  <Link href={`/admin/houses/${q.house.code}`} className="font-bold text-brand-700">
                    {q.house.code}
                  </Link>
                  {q.lot && <Badge tone={q.lot.crop.color}>{q.lot.crop.name}</Badge>}
                  {q.photos.length > 0 && <span className="text-xs text-muted">📸 {q.photos.length}</span>}
                </div>

                <p className="text-sm">{q.description}</p>

                {/* Traceability context — the evidence, not a verdict. */}
                <p className="text-xs text-muted">
                  発生 {fullStampJst(q.occurredAt)} · 報告 {q.reportedBy.displayName || q.reportedBy.name}
                  {q.workSession && (
                    <>
                      {" · 該当作業 "}
                      {q.workSession.taskType.icon} {q.workSession.taskType.name} /{" "}
                      {q.workSession.worker.displayName || q.workSession.worker.name}（
                      {formatDuration(q.workSession.durationMin)}）
                    </>
                  )}
                  {q.lot && ` · ${q.lot.lotCode}`}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Badge tone={q.status === "RESOLVED" || q.status === "CLOSED" ? "#16a34a" : "#ca8a04"}>
                  {q.status === "OPEN" ? "未対応" : q.status === "INVESTIGATING" ? "調査中" : q.status === "RESOLVED" ? "対応済" : "完了"}
                </Badge>
                {(q.status === "OPEN" || q.status === "INVESTIGATING") && (
                  <form action={resolveIssue} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={q.id} />
                    <input
                      name="resolution"
                      placeholder="対応内容"
                      className="w-40 rounded-lg border-2 border-earth-200 px-2 py-1 text-xs"
                    />
                    <button type="submit" className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-bold text-white">
                      対応済にする
                    </button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}

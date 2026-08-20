import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fullStampJst, formatDuration } from "@/lib/date";
import {
  SectionCard,
  StatTile,
  Badge,
  EmptyState,
  PageHeader,
  SegGroup,
  SegLink,
  FIELD_CONTROL,
  LINK,
} from "@/components/admin/ui";
import { resolveIssue } from "./actions";

export const dynamic = "force-dynamic";

/* Severity maps onto the system's tones, not onto raw traffic-light hex:
   berry is reserved for the unresolved and the destructive, amber means "look
   at this", and a low-severity note is a calm earth record. */
const SEVERITY_TONE = { HIGH: "berry", MEDIUM: "amber", LOW: "earth" } as const;
const SEVERITY_LABEL = { HIGH: "重大", MEDIUM: "中", LOW: "軽微" } as const;

const STATUS_LABEL: Record<string, string> = {
  OPEN: "未対応",
  INVESTIGATING: "調査中",
  RESOLVED: "対応済",
  CLOSED: "完了",
};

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
  const showingAll = status === "all";

  return (
    <div className="flex flex-col gap-section">
      <PageHeader
        title="品質管理"
        sub="発生した事実と、その時間帯の作業を並べて表示します（自動的な責任判定はしません）"
        actions={
          <SegGroup>
            <SegLink href="/admin/quality" active={!showingAll}>
              未対応
            </SegLink>
            <SegLink href="/admin/quality?status=all" active={showingAll}>
              すべて
            </SegLink>
          </SegGroup>
        }
      />

      {/* Four columns for three tiles: the lead spans two, so the row still
          closes cleanly instead of wrapping the last tile onto its own line.
          Four spans divide evenly by two as well, so the phone row closes too;
          the tablet step is `md` rather than `lg` so 768–1023 is not two
          columns of a full-width tile. */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatTile
          lead
          label="重大（未対応）"
          value={bySeverity("HIGH")}
          unit="件"
          tone={bySeverity("HIGH") > 0 ? "berry" : "brand"}
          sub={bySeverity("HIGH") > 0 ? "今日中に確認してください" : "滞留なし"}
        />
        <StatTile
          label="中（未対応）"
          value={bySeverity("MEDIUM")}
          unit="件"
          tone={bySeverity("MEDIUM") > 0 ? "amber" : "brand"}
        />
        <StatTile label="軽微（未対応）" value={bySeverity("LOW")} unit="件" tone="earth" />
      </div>

      <SectionCard
        title="品質記録"
        count={issues.length}
        sub={showingAll ? "すべての記録" : "未対応・調査中のみ"}
      >
        {issues.length === 0 ? (
          <EmptyState
            icon={showingAll ? "🗂" : "✅"}
            title={showingAll ? "品質記録がありません" : "未対応の品質問題はありません"}
            text={
              showingAll
                ? "現場アプリから品質問題が報告されると、発生時刻・ロット・その時間帯の作業とともにここに並びます。"
                : "未対応・調査中の記録はありません。過去の記録は「すべて」から確認できます。"
            }
            action={
              !showingAll ? (
                <Link href="/admin/quality?status=all" className="btn-admin-primary whitespace-nowrap">
                  すべての記録を見る
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {issues.map((q) => {
              const open = q.status === "OPEN" || q.status === "INVESTIGATING";
              return (
                <li
                  key={q.id}
                  className="flex flex-wrap items-start gap-4 px-4 py-4 transition-colors duration-150 ease-out hover:bg-earth-50"
                >
                  {/* Severity rail: the one thing that must survive a fast scroll. */}
                  <span
                    aria-hidden
                    className={`mt-1 h-10 w-1 shrink-0 rounded-full ${
                      q.severity === "HIGH"
                        ? "bg-berry-600"
                        : q.severity === "MEDIUM"
                          ? "bg-amber-500"
                          : "bg-earth-400"
                    }`}
                  />

                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={SEVERITY_TONE[q.severity]}>{SEVERITY_LABEL[q.severity]}</Badge>
                      <span className="font-black">{q.category}</span>
                      <Link href={`/admin/houses/${q.house.code}`} className={LINK}>
                        {q.house.code}
                      </Link>
                      {q.lot && <Badge tone={q.lot.crop.color}>{q.lot.crop.name}</Badge>}
                      {q.photos.length > 0 && (
                        <span className="chip chip-quiet px-2 py-0.5 text-xs tabular-nums">
                          📸 {q.photos.length}
                        </span>
                      )}
                    </div>

                    <p className="text-sm">{q.description}</p>

                    {/* Traceability context — the evidence, not a verdict. */}
                    <p className="text-xs text-muted">
                      <span className="tabular-nums">発生 {fullStampJst(q.occurredAt)}</span> · 報告{" "}
                      {q.reportedBy.displayName || q.reportedBy.name}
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

                  {/* The resolve control used to be a `shrink-0` column
                      holding a 192px input and a button on one line — ~310px
                      that could not give, inside a card that is
                      `overflow-hidden`. At 375 the last 32px of 「対応済にす
                      る」 and the whole right edge of the 未対応 badge were cut
                      off by the card, not scrolled. Below `md` it drops to full
                      width under the description and stacks; from `md` up it
                      returns to the right-hand column it was designed as. */}
                  <div className="flex w-full min-w-0 flex-col items-start gap-2 md:w-auto md:shrink-0 md:items-end">
                    <Badge tone={open ? "amber" : "brand"}>{STATUS_LABEL[q.status] ?? q.status}</Badge>
                    {open && (
                      <form
                        action={resolveIssue}
                        className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:items-center"
                      >
                        <input type="hidden" name="id" value={q.id} />
                        <label className="sr-only" htmlFor={`res-${q.id}`}>
                          対応内容
                        </label>
                        <input
                          id={`res-${q.id}`}
                          name="resolution"
                          placeholder="対応内容"
                          // 44px on both, at every width: this is the control
                          // that closes a quality issue, and the console is
                          // opened on a tablet in the packing shed as often as
                          // on the office desk.
                          className={`${FIELD_CONTROL} min-h-11 min-w-0 md:w-48`}
                        />
                        <button
                          type="submit"
                          className="btn-admin-primary min-h-11 w-full whitespace-nowrap md:w-auto"
                        >
                          対応済にする
                        </button>
                      </form>
                    )}
                    {!open && q.resolution && (
                      <p className="text-xs text-muted md:max-w-xs md:text-right">{q.resolution}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

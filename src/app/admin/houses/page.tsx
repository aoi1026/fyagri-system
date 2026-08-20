import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { recentDateKeys } from "@/lib/date";
import { fmtNum } from "@/lib/units";
import {
  SectionCard,
  TableShell,
  EmptyRow,
  EmptyState,
  Badge,
  PageHeader,
  CardList,
  CardItem,
  CardFigures,
  WideOnly,
  FIELD_CONTROL,
  LINK,
  LINK_ROW,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  code: string;
  name: string;
  areaM2: number | null;
  blockName: string;
  cropName: string | null;
  cropColor: string | null;
  lotCode: string | null;
  qty: number;
  qtyKg: number;
  minutes: number;
  lastWorkedAt: Date | null;
  openIssues: number;
  total: number;
};

/** 300 houses is two screens of scrolling and 780KB of HTML; nobody reads past
 *  the first page without searching. Paginated at the SQL, so the cost scales
 *  with what is shown rather than with how many greenhouses the farm owns. */
const PAGE_SIZE = 50;

/**
 * House list — one row per greenhouse with a 30-day rollup.
 *
 * Written as a single SQL statement rather than 300 per-house queries: at this
 * farm's scale the naive version is ~1200 round trips per page load.
 */
export default async function HousesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { q, page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);
  const days = recentDateKeys(30);
  // Bound as 'YYYY-MM-DD' strings cast to `date` in SQL — see the note in
  // lib/metrics.ts on why a JS Date parameter is unsafe against a date column.
  const from = days[0];
  const to = days[days.length - 1];
  const filter = q?.trim()
    ? Prisma.sql`WHERE h.code ILIKE ${`%${q.trim()}%`} OR h.name ILIKE ${`%${q.trim()}%`} OR b.name ILIKE ${`%${q.trim()}%`}`
    : Prisma.empty;

  const rows = await db.$queryRaw<Row[]>(Prisma.sql`
    SELECT
      h.id, h.code, h.name, h."areaM2",
      b.name AS "blockName",
      c.name  AS "cropName",
      c.color AS "cropColor",
      l."lotCode",
      COALESCE(hv.qty, 0)::float     AS "qty",
      COALESCE(hv.qty_kg, 0)::float  AS "qtyKg",
      COALESCE(ws.minutes, 0)::float AS "minutes",
      ws.last_at                     AS "lastWorkedAt",
      COALESCE(qi.n, 0)::int         AS "openIssues",
      COUNT(*) OVER ()::int          AS "total"
    FROM houses h
    JOIN blocks b ON b.id = h."blockId"
    LEFT JOIN LATERAL (
      SELECT l2.* FROM cultivation_lots l2
      WHERE l2."houseId" = h.id AND l2.status IN ('GROWING','HARVESTING')
      ORDER BY l2."plantedOn" DESC NULLS LAST LIMIT 1
    ) l ON TRUE
    LEFT JOIN crops c ON c.id = l."cropId"
    LEFT JOIN (
      SELECT "houseId", SUM(quantity) qty, SUM("quantityKg") qty_kg
      FROM harvest_records WHERE "workDate" BETWEEN ${from}::date AND ${to}::date
      GROUP BY "houseId"
    ) hv ON hv."houseId" = h.id
    LEFT JOIN (
      SELECT "houseId", SUM("durationMin") minutes, MAX("startedAt") last_at
      FROM work_sessions WHERE "workDate" BETWEEN ${from}::date AND ${to}::date
      GROUP BY "houseId"
    ) ws ON ws."houseId" = h.id
    LEFT JOIN (
      SELECT "houseId", COUNT(*) n FROM quality_issues
      WHERE status IN ('OPEN','INVESTIGATING') GROUP BY "houseId"
    ) qi ON qi."houseId" = h.id
    ${filter}
    ORDER BY b."sortOrder", h."sortOrder", h.code
    LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}
  `);

  const searching = Boolean(q?.trim());
  const total = rows[0]?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageHref = (p: number) =>
    `/admin/houses?${new URLSearchParams({ ...(q ? { q } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;

  return (
    <div className="flex flex-col gap-section">
      <PageHeader
        title="ハウスカルテ"
        sub={`直近30日の実績 · ${total} 棟${searching ? `（「${q}」で絞り込み）` : ""}${
          pages > 1 ? ` · ${page} / ${pages} ページ` : ""
        }`}
        actions={
          // Searching is the normal way to use a 300-house list on a phone, so
          // the state a manager reaches by searching must not be the state that
          // starts the page sliding sideways: the input flexes instead of
          // holding a fixed 256px, and 解除 wraps to its own line rather than
          // hanging off the right edge.
          <form className="flex w-full flex-wrap items-center gap-2 md:w-auto" role="search">
            <label className="sr-only" htmlFor="house-q">
              ハウス検索
            </label>
            <input
              id="house-q"
              name="q"
              type="search"
              defaultValue={q ?? ""}
              placeholder="ハウス番号・ブロックで検索"
              className={`${FIELD_CONTROL} min-w-0 flex-1 md:w-64 md:flex-none`}
            />
            <button type="submit" className="btn-admin-primary shrink-0 whitespace-nowrap">
              検索
            </button>
            {searching && (
              <Link href="/admin/houses" className="btn-admin-quiet shrink-0 whitespace-nowrap">
                解除
              </Link>
            )}
          </form>
        }
      />

      <SectionCard title="一覧" count={total} sub="1行 = 1棟">
        {/* Phone: one card per house. Nine columns dragged 700px sideways
            answers 単収 while hiding which greenhouse it belongs to, which is
            no answer at all. */}
        {rows.length === 0 ? (
          <div className="md:hidden">
            <EmptyState
              icon={searching ? "🔍" : "🏚"}
              title={searching ? "条件に合うハウスがありません" : "ハウスが登録されていません"}
              text={
                searching
                  ? "ハウス番号・ハウス名・ブロック名の一部で検索できます。"
                  : "ハウスを登録すると、直近30日の収穫と工数がここに集計されます。"
              }
              action={
                searching ? (
                  <Link href="/admin/houses" className="btn-admin-primary whitespace-nowrap">
                    絞り込みを解除
                  </Link>
                ) : undefined
              }
            />
          </div>
        ) : (
          <CardList>
            {rows.map((r) => {
              const yieldPerM2 = r.areaM2 && r.areaM2 > 0 ? r.qtyKg / r.areaM2 : null;
              return (
                <CardItem key={r.id}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link
                      href={`/admin/houses/${r.code}`}
                      className={`${LINK} text-lg font-black`}
                    >
                      {r.code}
                    </Link>
                    <span className="text-sm text-muted">{r.blockName}</span>
                    {r.openIssues > 0 && <Badge tone="berry">未対応 {r.openIssues}</Badge>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {r.cropName ? (
                      <>
                        <Badge tone={r.cropColor ?? "brand"}>{r.cropName}</Badge>
                        <span className="font-mono text-xs text-muted">{r.lotCode}</span>
                      </>
                    ) : (
                      <span className="text-xs text-muted">作付なし</span>
                    )}
                    {r.areaM2 && (
                      <span className="text-xs tabular-nums text-muted">{r.areaM2} ㎡</span>
                    )}
                  </div>
                  <CardFigures
                    items={[
                      { label: "収穫30日", value: `${fmtNum(r.qtyKg, 1)} kg` },
                      { label: "工数30日", value: `${fmtNum(r.minutes / 60, 1)} h` },
                      {
                        label: "単収",
                        value: yieldPerM2 != null ? `${fmtNum(yieldPerM2, 2)} kg/㎡` : "—",
                      },
                    ]}
                  />
                  <p className="text-xs tabular-nums text-muted">
                    最終作業{" "}
                    {r.lastWorkedAt
                      ? new Date(r.lastWorkedAt).toISOString().slice(0, 10)
                      : "記録なし"}
                  </p>
                </CardItem>
              );
            })}
          </CardList>
        )}

        <WideOnly>
        <TableShell sticky={rows.length > 12}>
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th">ハウス</th>
                <th className="admin-th">ブロック</th>
                <th className="admin-th">作物 / ロット</th>
                <th className="admin-th admin-th-num">面積</th>
                <th className="admin-th admin-th-num">収穫（30日）</th>
                <th className="admin-th admin-th-num">工数（30日）</th>
                <th className="admin-th admin-th-num">単収</th>
                <th className="admin-th admin-th-num">最終作業</th>
                <th className="admin-th">品質</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <EmptyRow
                  colSpan={9}
                  icon={searching ? "🔍" : "🏚"}
                  label={searching ? "条件に合うハウスがありません" : "ハウスが登録されていません"}
                  hint={
                    searching
                      ? "ハウス番号・ハウス名・ブロック名の一部で検索できます。"
                      : "ハウスを登録すると、直近30日の収穫と工数がここに集計されます。"
                  }
                  action={
                    searching ? (
                      <Link href="/admin/houses" className="btn-admin-primary whitespace-nowrap">
                        絞り込みを解除
                      </Link>
                    ) : undefined
                  }
                />
              )}
              {rows.map((r) => {
                // kg per ㎡ — the number that makes greenhouses comparable
                // regardless of size, and the basis of any 原価分析 later.
                const yieldPerM2 = r.areaM2 && r.areaM2 > 0 ? r.qtyKg / r.areaM2 : null;
                return (
                  <tr key={r.id}>
                    <td className="admin-td">
                      <Link href={`/admin/houses/${r.code}`} className={`${LINK_ROW} font-black`}>
                        {r.code}
                      </Link>
                    </td>
                    <td className="admin-td text-muted">{r.blockName}</td>
                    <td className="admin-td">
                      {r.cropName ? (
                        <span className="flex items-center gap-2">
                          <Badge tone={r.cropColor ?? "brand"}>{r.cropName}</Badge>
                          <span className="font-mono text-xs text-muted">{r.lotCode}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-muted">作付なし</span>
                      )}
                    </td>
                    <td className="admin-td admin-td-num text-muted">
                      {r.areaM2 ? `${r.areaM2} ㎡` : "—"}
                    </td>
                    <td className="admin-td admin-td-num font-bold">{fmtNum(r.qtyKg, 1)} kg</td>
                    <td className="admin-td admin-td-num">{fmtNum(r.minutes / 60, 1)} h</td>
                    <td className="admin-td admin-td-num">
                      {yieldPerM2 != null ? `${fmtNum(yieldPerM2, 2)} kg/㎡` : "—"}
                    </td>
                    <td className="admin-td admin-td-num text-muted">
                      {r.lastWorkedAt ? new Date(r.lastWorkedAt).toISOString().slice(0, 10) : "—"}
                    </td>
                    <td className="admin-td">
                      {r.openIssues > 0 ? (
                        <Badge tone="berry">未対応 {r.openIssues}</Badge>
                      ) : (
                        // "no open issues" is a reading, not a rule: text-faint
                        // is 3.06:1 and declared decorative-only.
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableShell>
        </WideOnly>

        {pages > 1 && (
          <nav
            aria-label="ページ送り"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3"
          >
            {page > 1 ? (
              <Link href={pageHref(page - 1)} className="btn-admin whitespace-nowrap">
                <span aria-hidden>←</span> 前の50件
              </Link>
            ) : (
              <span />
            )}
            <span className="text-xs tabular-nums text-muted">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} / {total} 棟
            </span>
            {page < pages ? (
              <Link href={pageHref(page + 1)} className="btn-admin whitespace-nowrap">
                次の50件 <span aria-hidden>→</span>
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </SectionCard>
    </div>
  );
}

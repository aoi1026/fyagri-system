import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { recentDateKeys } from "@/lib/date";
import { fmtNum } from "@/lib/units";
import { SectionCard, EmptyRow, Badge } from "@/components/admin/ui";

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
};

/**
 * House list — one row per greenhouse with a 30-day rollup.
 *
 * Written as a single SQL statement rather than 300 per-house queries: at this
 * farm's scale the naive version is ~1200 round trips per page load.
 */
export default async function HousesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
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
      COALESCE(qi.n, 0)::int         AS "openIssues"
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
  `);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">ハウスカルテ</h1>
          <p className="text-sm text-muted">直近30日の実績（{rows.length} 棟）</p>
        </div>
        <form className="flex gap-2">
          <input
            name="q"
            defaultValue={q ?? ""}
            placeholder="ハウス番号・ブロックで検索"
            className="rounded-lg border-2 border-earth-200 px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white">
            検索
          </button>
        </form>
      </header>

      <SectionCard title="一覧">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-earth-200 bg-canvas">
              <tr>
                <th className="admin-th">ハウス</th>
                <th className="admin-th">ブロック</th>
                <th className="admin-th">作物 / ロット</th>
                <th className="admin-th">面積</th>
                <th className="admin-th text-right">収穫(30日)</th>
                <th className="admin-th text-right">工数(30日)</th>
                <th className="admin-th text-right">単収</th>
                <th className="admin-th">最終作業</th>
                <th className="admin-th">品質</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-earth-200/60">
              {rows.length === 0 && <EmptyRow colSpan={9} />}
              {rows.map((r) => {
                // kg per ㎡ — the number that makes greenhouses comparable
                // regardless of size, and the basis of any 原価分析 later.
                const yieldPerM2 = r.areaM2 && r.areaM2 > 0 ? r.qtyKg / r.areaM2 : null;
                return (
                  <tr key={r.id} className="hover:bg-canvas">
                    <td className="admin-td">
                      <Link href={`/admin/houses/${r.code}`} className="font-black text-brand-700">
                        {r.code}
                      </Link>
                    </td>
                    <td className="admin-td text-muted">{r.blockName}</td>
                    <td className="admin-td">
                      {r.cropName ? (
                        <span className="flex items-center gap-2">
                          <Badge tone={r.cropColor ?? "#16a34a"}>{r.cropName}</Badge>
                          <span className="text-xs text-muted">{r.lotCode}</span>
                        </span>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                    <td className="admin-td tabular-nums text-muted">{r.areaM2 ? `${r.areaM2}㎡` : "—"}</td>
                    <td className="admin-td text-right tabular-nums font-bold">{fmtNum(r.qtyKg, 1)} kg</td>
                    <td className="admin-td text-right tabular-nums">{fmtNum(r.minutes / 60, 1)} h</td>
                    <td className="admin-td text-right tabular-nums">
                      {yieldPerM2 != null ? `${fmtNum(yieldPerM2, 2)} kg/㎡` : "—"}
                    </td>
                    <td className="admin-td text-xs text-muted">
                      {r.lastWorkedAt ? new Date(r.lastWorkedAt).toISOString().slice(0, 10) : "—"}
                    </td>
                    <td className="admin-td">
                      {r.openIssues > 0 ? <Badge tone="#be123c">{r.openIssues}</Badge> : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

import Link from "next/link";
import { db } from "@/lib/db";
import { periodKey, previousPeriod } from "@/lib/date";
import { fmtNum, fmtJpy, unitLabel } from "@/lib/units";
import { SectionCard, StatTile, Badge, EmptyRow } from "@/components/admin/ui";
import { InventoryRow } from "@/components/admin/InventoryRow";

export const dynamic = "force-dynamic";

/**
 * 月次棚卸.
 *
 * Theoretical stock is maintained continuously — every spray recorded on a
 * phone decrements it — so the physical count becomes a *reconciliation*
 * rather than a from-scratch inventory. The variance column is the interesting
 * one: a persistent negative on one product usually means applications are
 * going unrecorded somewhere, which is a data-quality signal worth far more
 * than the stock number itself.
 */
export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const sp = await searchParams;
  const period = sp.period && /^\d{4}-\d{2}$/.test(sp.period) ? sp.period : periodKey();

  const [materials, counts, prevCounts] = await Promise.all([
    db.material.findMany({ where: { active: true }, orderBy: [{ type: "asc" }, { name: "asc" }] }),
    db.inventoryCount.findMany({
      where: { period },
      include: { countedBy: { select: { name: true, displayName: true } } },
    }),
    db.inventoryCount.findMany({ where: { period: previousPeriod(period) } }),
  ]);

  const countBy = new Map(counts.map((c) => [c.materialId, c]));
  const prevBy = new Map(prevCounts.map((c) => [c.materialId, c]));

  const counted = counts.length;
  const totalDiffValue = counts.reduce(
    (a, c) => a + c.diffQty * (c.unitCostJpy ?? 0),
    0,
  );
  const bigVariances = counts.filter(
    (c) => c.systemQty > 0 && Math.abs(c.diffQty / c.systemQty) > 0.1,
  ).length;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">月次棚卸</h1>
          <p className="text-sm text-muted">{period} · 理論在庫との差異を記録します</p>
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
        <StatTile label="棚卸済" value={`${counted} / ${materials.length}`} unit="品目" />
        <StatTile
          label="差異金額"
          value={fmtJpy(totalDiffValue)}
          accent={totalDiffValue < 0 ? "#be123c" : "#16a34a"}
        />
        <StatTile label="差異10%超" value={bigVariances} unit="品目" accent={bigVariances ? "#ca8a04" : "#16a34a"} />
        <StatTile
          label="前月棚卸"
          value={prevCounts.length}
          unit="品目"
          accent="#8a7355"
          sub={
            <Link href={`/admin/inventory?period=${previousPeriod(period)}`} className="text-brand-700">
              前月を見る
            </Link>
          }
        />
      </div>

      <SectionCard title="棚卸入力">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-earth-200 bg-canvas">
              <tr>
                <th className="admin-th">資材</th>
                <th className="admin-th">区分</th>
                <th className="admin-th text-right">理論在庫</th>
                <th className="admin-th text-right">実棚数</th>
                <th className="admin-th text-right">差異</th>
                <th className="admin-th text-right">差異率</th>
                <th className="admin-th text-right">差異金額</th>
                <th className="admin-th">記録者</th>
                <th className="admin-th" />
              </tr>
            </thead>
            <tbody className="divide-y divide-earth-200/60">
              {materials.length === 0 && <EmptyRow colSpan={9} />}
              {materials.map((m) => (
                <InventoryRow
                  key={m.id}
                  period={period}
                  material={{
                    id: m.id,
                    name: m.name,
                    code: m.code,
                    type: m.type,
                    unit: m.unit,
                    unitLabel: unitLabel(m.unit),
                    stockQty: m.stockQty,
                    unitCostJpy: m.unitCostJpy,
                  }}
                  existing={
                    countBy.has(m.id)
                      ? {
                          countedQty: countBy.get(m.id)!.countedQty,
                          systemQty: countBy.get(m.id)!.systemQty,
                          diffQty: countBy.get(m.id)!.diffQty,
                          countedBy:
                            countBy.get(m.id)!.countedBy.displayName ||
                            countBy.get(m.id)!.countedBy.name,
                        }
                      : null
                  }
                  previousDiff={prevBy.get(m.id)?.diffQty ?? null}
                />
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <p className="text-xs text-muted">
        ※ 理論在庫は現場アプリで記録された使用量から自動計算されます。実棚数との差異が続く品目は、
        記録漏れが発生している可能性があります。
      </p>
    </div>
  );
}

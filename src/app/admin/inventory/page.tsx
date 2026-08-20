import Link from "next/link";
import { db } from "@/lib/db";
import { periodKey, previousPeriod } from "@/lib/date";
import { fmtJpy, unitLabel } from "@/lib/units";
import {
  SectionCard,
  StatTile,
  TableShell,
  EmptyRow,
  EmptyState,
  PageHeader,
  WideOnly,
  FIELD_CONTROL,
  LINK,
} from "@/components/admin/ui";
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

  const progress = materials.length > 0 ? Math.round((counted / materials.length) * 100) : 0;

  return (
    <div className="flex flex-col gap-section">
      <PageHeader
        title="月次棚卸"
        sub={`${period} · 理論在庫との差異を記録します`}
        actions={
          // The month picker is a fixed 176px control; letting it flex below
          // `sm` keeps the header off the page's horizontal scroll at 320.
          <form className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <label className="sr-only" htmlFor="inv-period">
              対象月
            </label>
            <input
              id="inv-period"
              type="month"
              name="period"
              defaultValue={period}
              className={`${FIELD_CONTROL} min-w-0 flex-1 tabular-nums sm:w-44 sm:flex-none`}
            />
            <button type="submit" className="btn-admin-primary shrink-0 whitespace-nowrap">
              表示
            </button>
          </form>
        }
      />

      {/* 1 lead + 3 tiles = 5 spans, which closes in a 5-column row and in
          nothing else. So the lead only spans two columns where there are five:
          2x2 on a phone, 4-up on a tablet, 5-up on the desk. */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
        <StatTile
          lead
          span="md:col-span-1 lg:col-span-2"
          label="棚卸の進捗"
          value={`${counted} / ${materials.length}`}
          unit="品目"
          sub={
            <span className="flex w-full items-center gap-2">
              <span className="h-1.5 w-24 overflow-hidden rounded-full bg-earth-100">
                <span
                  className="block h-full rounded-full bg-brand-600"
                  style={{ width: `${progress}%` }}
                />
              </span>
              <span className="tabular-nums">{progress}% 完了</span>
            </span>
          }
        />
        <StatTile
          label="差異金額"
          value={fmtJpy(totalDiffValue)}
          tone={totalDiffValue < 0 ? "amber" : "brand"}
          sub={totalDiffValue < 0 ? "理論在庫より少ない" : "理論在庫以上"}
        />
        <StatTile
          label="差異10%超"
          value={bigVariances}
          unit="品目"
          tone={bigVariances ? "amber" : "brand"}
          sub={bigVariances ? "記録漏れの可能性" : "大きな差異なし"}
        />
        <StatTile
          label="前月棚卸"
          value={prevCounts.length}
          unit="品目"
          tone="earth"
          sub={
            <Link href={`/admin/inventory?period=${previousPeriod(period)}`} className={LINK}>
              {previousPeriod(period)} を見る
            </Link>
          }
        />
      </div>

      <SectionCard
        title="棚卸入力"
        count={materials.length}
        sub="実棚数を入力すると差異が即座に計算されます"
      >
        {/* Phone: one card per material, so the name is never separated from
            the box you type its count into. See InventoryRow's `variant`. */}
        {materials.length === 0 ? (
          <div className="md:hidden">
            <EmptyState
              icon="📦"
              title="棚卸の対象資材がありません"
              text="有効な資材が登録されると、この月の棚卸表がここに並びます。"
            />
          </div>
        ) : (
          <ul className="divide-y divide-line md:hidden">
            {materials.map((m) => (
              <InventoryRow
                key={m.id}
                variant="card"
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
          </ul>
        )}

        <WideOnly>
        <TableShell sticky={materials.length > 12}>
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th">資材</th>
                <th className="admin-th">区分</th>
                <th className="admin-th admin-th-num">理論在庫</th>
                <th className="admin-th admin-th-num">実棚数</th>
                <th className="admin-th admin-th-num">差異</th>
                <th className="admin-th admin-th-num">差異率</th>
                <th className="admin-th admin-th-num">差異金額</th>
                <th className="admin-th">記録者</th>
                <th className="admin-th">
                  <span className="sr-only">注記</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {materials.length === 0 && (
                <EmptyRow
                  colSpan={9}
                  icon="📦"
                  label="棚卸の対象資材がありません"
                  hint="有効な資材が登録されると、この月の棚卸表がここに並びます。"
                />
              )}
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
        </TableShell>
        </WideOnly>
      </SectionCard>

      <p className="flex items-start gap-2 rounded-xl border border-line bg-earth-50 p-gutter text-xs text-muted">
        <span aria-hidden>ℹ️</span>
        <span>
          理論在庫は現場アプリで記録された使用量から自動計算されます。実棚数との差異が続く品目は、
          記録漏れが発生している可能性があります。
        </span>
      </p>
    </div>
  );
}

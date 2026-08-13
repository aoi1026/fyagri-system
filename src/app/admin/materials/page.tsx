import Link from "next/link";
import { db } from "@/lib/db";
import { dateKeyToUtc, fullStampJst, recentDateKeys } from "@/lib/date";
import { fmtNum, fmtJpy, unitLabel } from "@/lib/units";
import { SectionCard, StatTile, Badge, EmptyRow } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const TYPE_LABEL: Record<string, string> = {
  PESTICIDE: "農薬",
  FERTILIZER: "肥料",
  SEED: "種子",
  SEEDLING: "苗",
  CONSUMABLE: "資材",
  PACKAGING: "包装",
  OTHER: "その他",
};

/**
 * 農薬・肥料使用履歴.
 *
 * This page is the GAP audit artefact. GLOBALG.A.P./JGAP inspectors ask to see,
 * for a given application: the product and its 農薬登録番号, the date and time,
 * the lot and area treated, the dilution, the operator, and the protective
 * equipment worn. Every one of those is captured at the moment of spraying by
 * the worker app, so this table is a query rather than a reconstruction — which
 * is the entire difference between passing an audit and dreading one.
 *
 * The CSV link exports the same rows for submission.
 */
export default async function MaterialsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; type?: string }>;
}) {
  const sp = await searchParams;
  const days = Math.min(365, Math.max(7, Number(sp.days) || 90));
  const keys = recentDateKeys(days);
  const from = dateKeyToUtc(keys[0]);

  const [usages, materials] = await Promise.all([
    db.materialUsage.findMany({
      where: {
        appliedAt: { gte: from },
        ...(sp.type ? { material: { type: sp.type as never } } : {}),
      },
      orderBy: { appliedAt: "desc" },
      take: 500,
      include: {
        material: true,
        worker: { select: { name: true, displayName: true } },
        house: { select: { code: true } },
        lot: { select: { lotCode: true, crop: { select: { name: true, color: true } } } },
      },
    }),
    db.material.findMany({ where: { active: true }, orderBy: [{ type: "asc" }, { name: "asc" }] }),
  ]);

  const pesticideCount = usages.filter((u) => u.material.type === "PESTICIDE").length;
  const lowStock = materials.filter((m) => m.stockQty <= 0);
  const stockValue = materials.reduce((a, m) => a + (m.unitCostJpy ?? 0) * Math.max(0, m.stockQty), 0);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">農薬・肥料使用履歴</h1>
          <p className="text-sm text-muted">直近{days}日 · GAP監査・出荷トレース対応</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[30, 90, 365].map((d) => (
            <Link
              key={d}
              href={`/admin/materials?days=${d}${sp.type ? `&type=${sp.type}` : ""}`}
              className={`rounded-lg px-3 py-2 text-sm font-bold ${days === d ? "bg-brand-600 text-white" : "bg-white text-muted"}`}
            >
              {d}日
            </Link>
          ))}
          <a
            href={`/api/export/materials?days=${days}`}
            className="rounded-lg border-2 border-brand-600 px-3 py-2 text-sm font-bold text-brand-700"
          >
            ⬇ CSV出力
          </a>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="使用記録" value={usages.length} unit="件" />
        <StatTile label="うち農薬" value={pesticideCount} unit="件" accent="#7c3aed" />
        <StatTile label="在庫切れ" value={lowStock.length} unit="品目" accent={lowStock.length ? "#be123c" : "#16a34a"} />
        <StatTile label="理論在庫金額" value={fmtJpy(stockValue)} accent="#8a7355" />
      </div>

      <SectionCard title="使用履歴">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-earth-200 bg-canvas">
              <tr>
                <th className="admin-th">散布日時</th>
                <th className="admin-th">資材</th>
                <th className="admin-th">登録番号</th>
                <th className="admin-th">ハウス / ロット</th>
                <th className="admin-th text-right">使用量</th>
                <th className="admin-th text-right">希釈</th>
                <th className="admin-th">作業者</th>
                <th className="admin-th">保護具 / 天候</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-earth-200/60">
              {usages.length === 0 && <EmptyRow colSpan={8} />}
              {usages.map((u) => (
                <tr key={u.id} className="hover:bg-canvas">
                  <td className="admin-td tabular-nums">{fullStampJst(u.appliedAt)}</td>
                  <td className="admin-td">
                    <span className="font-bold">{u.material.name}</span>
                    <Badge tone={u.material.type === "PESTICIDE" ? "#7c3aed" : "#0891b2"}>
                      {TYPE_LABEL[u.material.type]}
                    </Badge>
                  </td>
                  <td className="admin-td font-mono text-xs text-muted">
                    {u.material.registrationNo ?? "—"}
                  </td>
                  <td className="admin-td">
                    <Link href={`/admin/houses/${u.house.code}`} className="font-bold text-brand-700">
                      {u.house.code}
                    </Link>
                    {u.lot && <span className="ml-2 text-xs text-muted">{u.lot.lotCode}</span>}
                  </td>
                  <td className="admin-td text-right tabular-nums">
                    {fmtNum(u.amount, 2)} {unitLabel(u.unit)}
                  </td>
                  <td className="admin-td text-right tabular-nums">{u.dilution ? `${u.dilution}倍` : "—"}</td>
                  <td className="admin-td">{u.worker.displayName || u.worker.name}</td>
                  <td className="admin-td text-xs text-muted">
                    {[u.ppe, u.weather].filter(Boolean).join(" / ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="資材マスタ">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-earth-200 bg-canvas">
              <tr>
                <th className="admin-th">コード</th>
                <th className="admin-th">名称</th>
                <th className="admin-th">区分</th>
                <th className="admin-th">有効成分</th>
                <th className="admin-th text-right">収穫前日数</th>
                <th className="admin-th text-right">理論在庫</th>
                <th className="admin-th text-right">単価</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-earth-200/60">
              {materials.map((m) => (
                <tr key={m.id} className={m.stockQty <= 0 ? "bg-berry-500/5" : ""}>
                  <td className="admin-td font-mono text-xs">{m.code}</td>
                  <td className="admin-td font-bold">{m.name}</td>
                  <td className="admin-td">
                    <Badge tone={m.type === "PESTICIDE" ? "#7c3aed" : "#0891b2"}>{TYPE_LABEL[m.type]}</Badge>
                  </td>
                  <td className="admin-td text-xs text-muted">{m.activeIngredient ?? "—"}</td>
                  <td className="admin-td text-right tabular-nums">
                    {m.preHarvestDays != null ? `${m.preHarvestDays}日` : "—"}
                  </td>
                  <td className={`admin-td text-right tabular-nums font-bold ${m.stockQty <= 0 ? "text-berry-600" : ""}`}>
                    {fmtNum(m.stockQty, 1)} {unitLabel(m.unit)}
                  </td>
                  <td className="admin-td text-right tabular-nums text-muted">{fmtJpy(m.unitCostJpy)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

import Link from "next/link";
import { db } from "@/lib/db";
import { dateKeyToUtc, fullStampJst, recentDateKeys } from "@/lib/date";
import { fmtNum, fmtJpy, unitLabel } from "@/lib/units";
import {
  SectionCard,
  StatTile,
  TableShell,
  Badge,
  EmptyRow,
  PageHeader,
  SegGroup,
  SegLink,
} from "@/components/admin/ui";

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

/* Agrochemicals carry a legal window (PHI) and an audit trail; everything else
   is a calm stock record. That difference is worth one glance, so it is the
   only distinction the type badge makes. */
const typeTone = (t: string) => (t === "PESTICIDE" ? "amber" : "earth");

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
    <div className="flex flex-col gap-section">
      <PageHeader
        title="農薬・肥料使用履歴"
        sub={`直近 ${days} 日 · GAP監査・出荷トレース対応`}
        actions={
          <>
            <SegGroup>
              {[30, 90, 365].map((d) => (
                <SegLink
                  key={d}
                  href={`/admin/materials?days=${d}${sp.type ? `&type=${sp.type}` : ""}`}
                  active={days === d}
                >
                  {d}日
                </SegLink>
              ))}
            </SegGroup>
            <a href={`/api/export/materials?days=${days}`} className="btn-admin whitespace-nowrap">
              <span aria-hidden>⬇</span> CSV出力
            </a>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatTile
          lead
          label="使用記録"
          value={usages.length}
          unit="件"
          sub={`うち農薬 ${pesticideCount} 件 · 直近 ${days} 日`}
        />
        <StatTile
          label="農薬の記録"
          value={pesticideCount}
          unit="件"
          tone="amber"
          sub="登録番号つき"
        />
        <StatTile
          label="在庫切れ"
          value={lowStock.length}
          unit="品目"
          tone={lowStock.length ? "berry" : "brand"}
          sub={lowStock.length ? "理論在庫が0以下" : "欠品なし"}
        />
        <StatTile
          label="理論在庫金額"
          value={fmtJpy(stockValue)}
          tone="earth"
          sub={`${materials.length} 品目の合計`}
        />
      </div>

      <SectionCard title="使用履歴" count={usages.length} sub="散布の新しい順">
        <TableShell sticky={usages.length > 12}>
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th">散布日時</th>
                <th className="admin-th">資材</th>
                <th className="admin-th">登録番号</th>
                <th className="admin-th">ハウス / ロット</th>
                <th className="admin-th admin-th-num">使用量</th>
                <th className="admin-th admin-th-num">希釈</th>
                <th className="admin-th">作業者</th>
                <th className="admin-th">保護具 / 天候</th>
              </tr>
            </thead>
            <tbody>
              {usages.length === 0 && (
                <EmptyRow
                  colSpan={8}
                  icon="🧪"
                  label="この期間の使用記録はありません"
                  hint="散布は現場アプリで記録され、登録番号・希釈倍率・保護具まで自動で残ります。期間を広げると過去の記録が見つかることがあります。"
                  action={
                    days < 365 ? (
                      <Link href="/admin/materials?days=365" className="btn-admin-primary whitespace-nowrap">
                        直近365日で見る
                      </Link>
                    ) : undefined
                  }
                />
              )}
              {usages.map((u) => (
                <tr key={u.id}>
                  <td className="admin-td tabular-nums">{fullStampJst(u.appliedAt)}</td>
                  <td className="admin-td">
                    <span className="flex items-center gap-2">
                      <span className="font-bold">{u.material.name}</span>
                      <Badge tone={typeTone(u.material.type)}>{TYPE_LABEL[u.material.type]}</Badge>
                    </span>
                  </td>
                  <td className="admin-td font-mono text-xs text-muted">
                    {u.material.registrationNo ?? "—"}
                  </td>
                  <td className="admin-td">
                    <Link href={`/admin/houses/${u.house.code}`} className="link">
                      {u.house.code}
                    </Link>
                    {u.lot && <span className="ml-2 font-mono text-xs text-muted">{u.lot.lotCode}</span>}
                  </td>
                  <td className="admin-td admin-td-num">
                    {fmtNum(u.amount, 2)}
                    <span className="ml-1 text-xs text-muted">{unitLabel(u.unit)}</span>
                  </td>
                  <td className="admin-td admin-td-num">{u.dilution ? `${u.dilution}倍` : "—"}</td>
                  <td className="admin-td">{u.worker.displayName || u.worker.name}</td>
                  <td className="admin-td text-xs text-muted">
                    {[u.ppe, u.weather].filter(Boolean).join(" / ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      </SectionCard>

      <SectionCard title="資材マスタ" count={materials.length} sub="理論在庫は現場の記録から自動計算">
        <TableShell sticky={materials.length > 12}>
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th">コード</th>
                <th className="admin-th">名称</th>
                <th className="admin-th">区分</th>
                <th className="admin-th">有効成分</th>
                <th className="admin-th admin-th-num">収穫前日数</th>
                <th className="admin-th admin-th-num">理論在庫</th>
                <th className="admin-th admin-th-num">単価</th>
              </tr>
            </thead>
            <tbody>
              {materials.length === 0 && (
                <EmptyRow
                  colSpan={7}
                  icon="📦"
                  label="資材が登録されていません"
                  hint="農薬・肥料を登録すると、散布記録から理論在庫が自動で減っていきます。"
                />
              )}
              {materials.map((m) => (
                <tr key={m.id}>
                  <td className="admin-td font-mono text-xs">{m.code}</td>
                  <td className="admin-td font-bold">{m.name}</td>
                  <td className="admin-td">
                    <Badge tone={typeTone(m.type)}>{TYPE_LABEL[m.type]}</Badge>
                  </td>
                  <td className="admin-td text-xs text-muted">{m.activeIngredient ?? "—"}</td>
                  <td className="admin-td admin-td-num">
                    {m.preHarvestDays != null ? `${m.preHarvestDays} 日` : "—"}
                  </td>
                  <td className="admin-td admin-td-num font-bold">
                    <span className={m.stockQty <= 0 ? "text-berry-700" : ""}>
                      {fmtNum(m.stockQty, 1)}
                      <span className="ml-1 text-xs font-normal text-muted">
                        {unitLabel(m.unit)}
                      </span>
                    </span>
                    {m.stockQty <= 0 && (
                      <span className="ml-2 align-middle">
                        <Badge tone="berry">欠品</Badge>
                      </span>
                    )}
                  </td>
                  <td className="admin-td admin-td-num text-muted">{fmtJpy(m.unitCostJpy)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
      </SectionCard>
    </div>
  );
}

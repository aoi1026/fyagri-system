"use client";

import { useActionState, useState } from "react";
import { saveCount, type CountState } from "@/app/admin/inventory/actions";
import { fmtNum, fmtJpy } from "@/lib/units";
import { Badge } from "./ui";

const TYPE_LABEL: Record<string, string> = {
  PESTICIDE: "農薬", FERTILIZER: "肥料", SEED: "種子", SEEDLING: "苗",
  CONSUMABLE: "資材", PACKAGING: "包装", OTHER: "その他",
};

export function InventoryRow({
  period,
  material,
  existing,
  previousDiff,
}: {
  period: string;
  material: {
    id: string; name: string; code: string; type: string; unit: string;
    unitLabel: string; stockQty: number; unitCostJpy: number | null;
  };
  existing: { countedQty: number; systemQty: number; diffQty: number; countedBy: string } | null;
  previousDiff: number | null;
}) {
  const [state, action, pending] = useActionState<CountState, FormData>(saveCount, {});
  const [value, setValue] = useState(existing ? String(existing.countedQty) : "");

  const systemQty = existing?.systemQty ?? material.stockQty;
  const counted = value === "" ? null : Number(value);
  const diff = counted != null && Number.isFinite(counted) ? counted - systemQty : existing?.diffQty ?? null;
  const diffRate = diff != null && systemQty > 0 ? (diff / systemQty) * 100 : null;
  const diffValue = diff != null ? diff * (material.unitCostJpy ?? 0) : null;

  // A variance that repeats month over month is the real signal — one bad count
  // is noise, two in a row means the recording process is leaking.
  const repeated =
    previousDiff != null && diff != null && Math.sign(previousDiff) === Math.sign(diff) && diff !== 0;

  return (
    <tr className={existing ? "" : "bg-canvas/40"}>
      <td className="admin-td">
        <span className="font-bold">{material.name}</span>
        <span className="ml-2 font-mono text-xs text-muted">{material.code}</span>
      </td>
      <td className="admin-td">
        <Badge tone={material.type === "PESTICIDE" ? "#7c3aed" : "#0891b2"}>
          {TYPE_LABEL[material.type] ?? material.type}
        </Badge>
      </td>
      <td className="admin-td text-right tabular-nums text-muted">
        {fmtNum(systemQty, 2)} {material.unitLabel}
      </td>
      <td className="admin-td text-right">
        <form action={action} className="flex items-center justify-end gap-2">
          <input type="hidden" name="period" value={period} />
          <input type="hidden" name="materialId" value={material.id} />
          <input
            name="countedQty"
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="—"
            className="w-24 rounded-lg border-2 border-earth-200 px-2 py-1 text-right text-sm tabular-nums"
          />
          <button
            type="submit"
            disabled={pending || value === ""}
            className="rounded-lg bg-brand-600 px-2 py-1 text-xs font-bold text-white disabled:opacity-40"
          >
            {pending ? "…" : state.ok ? "✓" : "保存"}
          </button>
        </form>
      </td>
      <td className={`admin-td text-right tabular-nums font-bold ${diff && diff < 0 ? "text-berry-600" : diff ? "text-brand-700" : ""}`}>
        {diff != null ? `${diff > 0 ? "+" : ""}${fmtNum(diff, 2)}` : "—"}
      </td>
      <td className="admin-td text-right tabular-nums">
        {diffRate != null ? (
          <span className={Math.abs(diffRate) > 10 ? "font-bold text-amber-600" : "text-muted"}>
            {diffRate > 0 ? "+" : ""}
            {fmtNum(diffRate, 1)}%
          </span>
        ) : (
          "—"
        )}
      </td>
      <td className="admin-td text-right tabular-nums text-muted">
        {diffValue != null ? fmtJpy(Math.round(diffValue)) : "—"}
      </td>
      <td className="admin-td text-xs text-muted">{existing?.countedBy ?? "—"}</td>
      <td className="admin-td">
        {repeated && <Badge tone="#ca8a04">2ヶ月連続</Badge>}
        {state.error && <span className="text-xs font-bold text-berry-600">{state.error}</span>}
      </td>
    </tr>
  );
}

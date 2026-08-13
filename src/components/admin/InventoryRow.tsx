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

  const big = diffRate != null && Math.abs(diffRate) > 10;
  const dirty = existing != null && value !== String(existing.countedQty);

  return (
    // Not-yet-counted rows sit on the canvas tint: at a glance the manager sees
    // how much of the count is still outstanding without reading the progress
    // figure at the top of the page.
    <tr className={existing ? "" : "bg-canvas/60"}>
      <td className="admin-td">
        <span className="font-bold">{material.name}</span>
        <span className="ml-2 font-mono text-xs text-muted">{material.code}</span>
      </td>
      <td className="admin-td">
        <Badge tone={material.type === "PESTICIDE" ? "amber" : "earth"}>
          {TYPE_LABEL[material.type] ?? material.type}
        </Badge>
      </td>
      <td className="admin-td admin-td-num text-muted">
        {fmtNum(systemQty, 2)} {material.unitLabel}
      </td>
      <td className="admin-td admin-td-num">
        <form action={action} className="flex items-center justify-end gap-2">
          <input type="hidden" name="period" value={period} />
          <input type="hidden" name="materialId" value={material.id} />
          <label className="sr-only" htmlFor={`cnt-${material.id}`}>
            {material.name} の実棚数（{material.unitLabel}）
          </label>
          <input
            id={`cnt-${material.id}`}
            name="countedQty"
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="—"
            aria-invalid={state.error ? true : undefined}
            className="w-24 min-h-9 rounded-input border border-line-strong bg-white px-2 py-1 text-right text-sm font-bold tabular-nums text-ink transition duration-150 ease-out placeholder:font-normal placeholder:text-faint hover:border-earth-400 focus:border-brand-600 aria-[invalid=true]:border-berry-500 aria-[invalid=true]:bg-berry-50"
          />
          <button
            type="submit"
            disabled={pending || value === ""}
            // Idle after a successful save is a real state: keep the ✓ until the
            // manager edits the figure again, so a long count shows its progress.
            className={`btn-admin ${
              state.ok && !dirty ? "border-brand-200 bg-brand-50 text-brand-800" : ""
            }`}
          >
            {pending ? "保存中…" : state.ok && !dirty ? "✓ 保存済" : "保存"}
          </button>
        </form>
      </td>
      <td
        className={`admin-td admin-td-num font-bold ${
          diff ? (diff < 0 ? "text-berry-700" : "text-brand-700") : "text-muted"
        }`}
      >
        {diff != null ? `${diff > 0 ? "+" : ""}${fmtNum(diff, 2)}` : "—"}
      </td>
      <td className="admin-td admin-td-num">
        {diffRate != null ? (
          <span className={big ? "font-black text-amber-700" : "text-muted"}>
            {diffRate > 0 ? "+" : ""}
            {fmtNum(diffRate, 1)}%
          </span>
        ) : (
          "—"
        )}
      </td>
      <td className="admin-td admin-td-num text-muted">
        {diffValue != null ? fmtJpy(Math.round(diffValue)) : "—"}
      </td>
      <td className="admin-td text-xs text-muted">{existing?.countedBy ?? "未記録"}</td>
      <td className="admin-td">
        <span className="flex flex-wrap items-center gap-2">
          {repeated && <Badge tone="amber">2ヶ月連続</Badge>}
          {big && <Badge tone="amber">差異大</Badge>}
          {state.error && (
            <span className="flex items-center gap-1 text-xs font-bold text-berry-700">
              <span aria-hidden>⚠️</span>
              {state.error}
            </span>
          )}
        </span>
      </td>
    </tr>
  );
}

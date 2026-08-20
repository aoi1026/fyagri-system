"use client";

import { useActionState, useId, useState } from "react";
import { saveCount, type CountState } from "@/app/admin/inventory/actions";
import { fmtNum, fmtJpy } from "@/lib/units";
import { Badge, CardFigures } from "./ui";

const TYPE_LABEL: Record<string, string> = {
  PESTICIDE: "農薬", FERTILIZER: "肥料", SEED: "種子", SEEDLING: "苗",
  CONSUMABLE: "資材", PACKAGING: "包装", OTHER: "その他",
};

export function InventoryRow({
  period,
  material,
  existing,
  previousDiff,
  variant = "row",
}: {
  period: string;
  material: {
    id: string; name: string; code: string; type: string; unit: string;
    unitLabel: string; stockQty: number; unitCostJpy: number | null;
  };
  existing: { countedQty: number; systemQty: number; diffQty: number; countedBy: string } | null;
  previousDiff: number | null;
  /**
   * "row" is the desk layout; "card" is the phone one.
   *
   * Below `md` this screen cannot be a table: 実棚数 is the ninth column of a
   * 859px table in a 341px shell, so the input sits 379px off-screen and the
   * 資材 name is gone by the time you reach it. Typing physical stock counts
   * into eight identical unlabelled boxes is not an aesthetic problem — it
   * silently corrupts the theoretical-stock chain this page exists to
   * reconcile. The card carries the name WITH the input, always.
   */
  variant?: "row" | "card";
}) {
  const [state, action, pending] = useActionState<CountState, FormData>(saveCount, {});
  const [value, setValue] = useState(existing ? String(existing.countedQty) : "");
  // Both variants are rendered server-side (one is hidden by a breakpoint), so
  // the ids must not collide between them.
  const uid = useId();
  const inputId = `cnt-${uid}`;
  const errId = `err-${uid}`;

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

  const diffText = diff != null ? `${diff > 0 ? "+" : ""}${fmtNum(diff, 2)}` : "—";
  const diffTone = diff ? (diff < 0 ? "text-berry-700" : "text-brand-700") : "text-muted";
  const saveLabel = pending ? "保存中…" : state.ok && !dirty ? "✓ 保存済" : "保存";
  // Idle after a successful save is a real state: keep the ✓ until the manager
  // edits the figure again, so a long count shows its progress.
  const savedTint = state.ok && !dirty ? "border-brand-200 bg-brand-50 text-brand-800" : "";

  // The rejection has to reach the person who caused it. It used to be rendered
  // eight columns to the right of the input with nothing tying them together:
  // aria-invalid on the field, the reason parked off-screen, and nothing
  // announced. WCAG 3.3.1 / 4.1.3 — same live-region pattern AssignmentForm
  // already uses.
  const error = state.error ? (
    <span id={errId} className="flex items-center gap-1 text-xs font-bold text-berry-700">
      <span aria-hidden>⚠️</span>
      {state.error}
    </span>
  ) : null;

  if (variant === "card") {
    return (
      <li className={`flex flex-col gap-3 px-4 py-4 ${existing ? "" : "bg-canvas/60"}`}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-black">{material.name}</span>
          <Badge tone={material.type === "PESTICIDE" ? "amber" : "earth"}>
            {TYPE_LABEL[material.type] ?? material.type}
          </Badge>
          <span className="font-mono text-xs text-muted">{material.code}</span>
        </div>
        <p className="text-xs text-muted">
          理論在庫{" "}
          <span className="font-bold tabular-nums text-ink">
            {fmtNum(systemQty, 2)} {material.unitLabel}
          </span>
          {existing && ` · 記録 ${existing.countedBy}`}
        </p>

        <form action={action} className="flex flex-col gap-2">
          <input type="hidden" name="period" value={period} />
          <input type="hidden" name="materialId" value={material.id} />
          <label className="text-xs font-bold uppercase tracking-wide text-muted" htmlFor={inputId}>
            実棚数（{material.unitLabel}）
          </label>
          <div className="flex items-center gap-2">
            <input
              id={inputId}
              name="countedQty"
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
              placeholder="—"
              aria-invalid={state.error ? true : undefined}
              aria-describedby={state.error ? errId : undefined}
              className="min-h-11 w-full min-w-0 rounded-input border border-line-strong bg-white px-3 py-2 text-right text-base font-bold tabular-nums text-ink transition duration-150 ease-out placeholder:font-normal placeholder:text-muted hover:border-earth-400 focus:border-brand-600 aria-[invalid=true]:border-berry-500 aria-[invalid=true]:bg-berry-50"
            />
            <span className="shrink-0 text-sm font-bold text-muted">{material.unitLabel}</span>
          </div>
          <button
            type="submit"
            disabled={pending || value === ""}
            className={`btn-admin-primary min-h-11 w-full ${savedTint}`}
          >
            {saveLabel}
          </button>
          <span aria-live="polite">{error}</span>
        </form>

        <CardFigures
          items={[
            { label: "差異", value: <span className={diffTone}>{diffText}</span> },
            {
              label: "差異率",
              value:
                diffRate != null ? (
                  <span className={big ? "text-amber-700" : ""}>
                    {diffRate > 0 ? "+" : ""}
                    {fmtNum(diffRate, 1)}%
                  </span>
                ) : (
                  "—"
                ),
            },
            {
              label: "差異金額",
              value: diffValue != null ? fmtJpy(Math.round(diffValue)) : "—",
            },
          ]}
        />

        {(repeated || big) && (
          <span className="flex flex-wrap items-center gap-2">
            {repeated && <Badge tone="amber">2ヶ月連続</Badge>}
            {big && <Badge tone="amber">差異大</Badge>}
          </span>
        )}
      </li>
    );
  }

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
          <label className="sr-only" htmlFor={inputId}>
            {material.name} の実棚数（{material.unitLabel}）
          </label>
          <input
            id={inputId}
            name="countedQty"
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="—"
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? errId : undefined}
            className="w-24 min-h-9 pointer-coarse:min-h-11 rounded-input border border-line-strong bg-white px-2 py-1 text-right text-sm font-bold tabular-nums text-ink transition duration-150 ease-out placeholder:font-normal placeholder:text-muted hover:border-earth-400 focus:border-brand-600 aria-[invalid=true]:border-berry-500 aria-[invalid=true]:bg-berry-50"
          />
          <button type="submit" disabled={pending || value === ""} className={`btn-admin ${savedTint}`}>
            {saveLabel}
          </button>
        </form>
      </td>
      <td className={`admin-td admin-td-num font-bold ${diffTone}`}>{diffText}</td>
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
          {/* Only the rejection is live. The variance badges re-render on every
              keystroke and would turn a screen reader into a metronome. */}
          <span aria-live="polite">{error}</span>
        </span>
      </td>
    </tr>
  );
}

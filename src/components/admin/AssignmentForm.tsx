"use client";

import { useActionState, useState } from "react";
import { createAssignment, type PlanState } from "@/app/admin/plan/actions";
import { FIELD_CONTROL, FIELD_HINT, FIELD_LABEL, Required } from "./ui";

type Worker = { id: string; name: string; displayName: string | null; employeeCode: string };
type House = {
  id: string;
  code: string;
  lots: { id: string; lotCode: string; crop: { name: string } }[];
};
type Task = { id: string; name: string; icon: string };

/**
 * Add-assignment form. The lot select is driven by the chosen house, so a
 * manager cannot plan a strawberry lot into a shiso house — the kind of
 * mismatch that silently corrupts every downstream yield figure when the same
 * plan lives in a spreadsheet.
 */
export function AssignmentForm({
  dateKey,
  workers,
  houses,
  taskTypes,
}: {
  dateKey: string;
  workers: Worker[];
  houses: House[];
  taskTypes: Task[];
}) {
  const [state, action, pending] = useActionState<PlanState, FormData>(createAssignment, {});
  const [houseId, setHouseId] = useState("");
  const lots = houses.find((h) => h.id === houseId)?.lots ?? [];

  // The server action is the authority on validity; the client only marks the
  // controls so the manager can see *where* the rejection landed.
  const invalid = Boolean(state.error);

  return (
    // The plan page only turns this into a 360px sidebar at xl. Between 640 and
    // 1279 it inherits the full content width, and a single-column form was
    // rendering 943px selects stacked one per row at 1024 — a metre of screen
    // for three fields, with the eye travelling the whole width back to the
    // next label. Two columns in that band, one column once it is the sidebar
    // it was written for.
    <form action={action} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
      <input type="hidden" name="workDate" value={dateKey} />

      <div>
        <label className={FIELD_LABEL} htmlFor="af-worker">
          作業者
          <Required />
        </label>
        <select
          id="af-worker"
          name="workerId"
          required
          aria-invalid={invalid || undefined}
          className={FIELD_CONTROL}
        >
          <option value="">選択してください</option>
          {workers.map((w) => (
            <option key={w.id} value={w.id}>
              {w.employeeCode} {w.displayName || w.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className={FIELD_LABEL} htmlFor="af-house">
          ハウス
          <Required />
        </label>
        <select
          id="af-house"
          name="houseId"
          required
          value={houseId}
          onChange={(e) => setHouseId(e.target.value)}
          aria-invalid={invalid || undefined}
          className={FIELD_CONTROL}
        >
          <option value="">選択してください</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.code}
            </option>
          ))}
        </select>
        {houseId && lots.length === 0 && (
          <span className={FIELD_HINT}>このハウスに生育中のロットはありません。</span>
        )}
      </div>

      {lots.length > 0 && (
        <div>
          <label className={FIELD_LABEL} htmlFor="af-lot">
            栽培ロット
          </label>
          <select id="af-lot" name="lotId" className={FIELD_CONTROL}>
            <option value="">自動（生育中のロット）</option>
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.crop.name} · {l.lotCode}
              </option>
            ))}
          </select>
          <span className={FIELD_HINT}>選んだハウスのロットだけが表示されます。</span>
        </div>
      )}

      <div>
        <label className={FIELD_LABEL} htmlFor="af-task">
          作業
          <Required />
        </label>
        <select
          id="af-task"
          name="taskTypeId"
          required
          aria-invalid={invalid || undefined}
          className={FIELD_CONTROL}
        >
          <option value="">選択してください</option>
          {taskTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.icon} {t.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:col-span-2 xl:col-span-1">
        <div>
          <label className={FIELD_LABEL} htmlFor="af-min">
            予定時間
          </label>
          <div className="flex items-center gap-2">
            <input
              id="af-min"
              name="plannedMinutes"
              type="number"
              min={0}
              max={1440}
              placeholder="120"
              className={`${FIELD_CONTROL} text-right`}
            />
            <span className="shrink-0 text-sm font-bold text-muted">分</span>
          </div>
          <span className={FIELD_HINT}>0〜1440</span>
        </div>
        <div>
          <label className={FIELD_LABEL} htmlFor="af-qty">
            目標数量
          </label>
          <input
            id="af-qty"
            name="plannedQuantity"
            type="number"
            min={0}
            step="0.1"
            placeholder="任意"
            className={`${FIELD_CONTROL} text-right`}
          />
          <span className={FIELD_HINT}>作物の単位で入力</span>
        </div>
      </div>

      {/* Result of the last submit. Live region so a screen reader hears it
          without the focus moving off the submit button. */}
      <div aria-live="polite" className="sm:col-span-2 xl:col-span-1">
        {state.error && (
          <p className="error-field">
            <span aria-hidden>⚠️</span>
            {state.error}
          </p>
        )}
        {state.ok && (
          <p className="mt-2 flex items-start gap-2 text-sm font-bold text-brand-700">
            <span aria-hidden>✓</span>
            配員を登録しました
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="btn-admin-primary min-h-12 w-full py-3 sm:col-span-2 xl:col-span-1"
      >
        {pending ? "登録中…" : "配員を追加"}
      </button>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";
import { createAssignment, type PlanState } from "@/app/admin/plan/actions";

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

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="workDate" value={dateKey} />

      <label className="block">
        <span className="mb-1 block text-xs font-bold text-muted">作業者</span>
        <select name="workerId" required className="w-full rounded-lg border-2 border-earth-200 px-3 py-2 text-sm">
          <option value="">選択してください</option>
          {workers.map((w) => (
            <option key={w.id} value={w.id}>
              {w.employeeCode} {w.displayName || w.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="mb-1 block text-xs font-bold text-muted">ハウス</span>
        <select
          name="houseId"
          required
          value={houseId}
          onChange={(e) => setHouseId(e.target.value)}
          className="w-full rounded-lg border-2 border-earth-200 px-3 py-2 text-sm"
        >
          <option value="">選択してください</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.code}
            </option>
          ))}
        </select>
      </label>

      {lots.length > 0 && (
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-muted">栽培ロット</span>
          <select name="lotId" className="w-full rounded-lg border-2 border-earth-200 px-3 py-2 text-sm">
            <option value="">自動</option>
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.crop.name} · {l.lotCode}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block">
        <span className="mb-1 block text-xs font-bold text-muted">作業</span>
        <select name="taskTypeId" required className="w-full rounded-lg border-2 border-earth-200 px-3 py-2 text-sm">
          <option value="">選択してください</option>
          {taskTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.icon} {t.name}
            </option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-muted">予定時間（分）</span>
          <input
            name="plannedMinutes"
            type="number"
            min={0}
            max={1440}
            className="w-full rounded-lg border-2 border-earth-200 px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-muted">目標数量</span>
          <input
            name="plannedQuantity"
            type="number"
            min={0}
            step="0.1"
            className="w-full rounded-lg border-2 border-earth-200 px-3 py-2 text-sm"
          />
        </label>
      </div>

      {state.error && <p className="text-sm font-bold text-berry-600">{state.error}</p>}
      {state.ok && <p className="text-sm font-bold text-brand-700">登録しました</p>}

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-brand-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
      >
        {pending ? "登録中…" : "配員を追加"}
      </button>
    </form>
  );
}

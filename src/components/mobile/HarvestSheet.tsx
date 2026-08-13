"use client";

import { useState } from "react";
import type { HarvestGrade, Unit } from "@prisma/client";
import { Keypad } from "@/components/Keypad";
import { Sheet } from "./Sheet";
import { GRADE_LABEL, unitLabel } from "@/lib/units";
import { recordHarvest } from "@/lib/offline/actions";
import { useApp } from "./AppProvider";

const GRADES: HarvestGrade[] = ["A", "B", "C", "OUT"];

/**
 * Harvest entry: a number, a grade, done.
 *
 * The unit is shown but never chosen — it is fixed by the crop on the lot, so
 * a 大葉 picker sees 束 and an いちご picker sees kg without deciding anything.
 * Removing that choice removes the most common data-quality failure in
 * spreadsheet-based harvest logs: the same column holding two different units.
 */
export function HarvestSheet({
  open,
  onClose,
  lotId,
  cropName,
  unit,
  color,
}: {
  open: boolean;
  onClose: () => void;
  lotId: string;
  cropName: string;
  unit: Unit;
  color: string;
}) {
  const { t } = useApp();
  const [value, setValue] = useState("");
  const [grade, setGrade] = useState<HarvestGrade>("A");
  const [saving, setSaving] = useState(false);

  const qty = Number(value);
  const valid = value !== "" && Number.isFinite(qty) && qty > 0;

  async function save() {
    if (!valid || saving) return;
    setSaving(true);
    try {
      await recordHarvest({ lotId, quantity: qty, grade });
      navigator.vibrate?.(40);
      setValue("");
      setGrade("A");
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      title={t("addHarvest")}
      onClose={onClose}
      footer={
        <button
          type="button"
          className="btn-primary"
          disabled={!valid || saving}
          onClick={() => void save()}
        >
          {saving ? t("loading") : t("save")}
        </button>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="card flex flex-col items-center gap-2 py-6">
          <span className="flex items-center gap-2 text-sm font-bold text-muted">
            <span
              aria-hidden
              className="h-2.5 w-2.5 rounded-full"
              style={{ background: color }}
            />
            {cropName}
          </span>
          {/* The one place a crop colour is allowed to carry a value: at 60px
              the 3:1 large-text threshold is the one that applies. */}
          <span className="flex items-baseline gap-2">
            <span className="text-6xl font-black tabular-nums" style={{ color }}>
              {value || "0"}
            </span>
            <span className="text-2xl font-bold text-muted">{unitLabel(unit)}</span>
          </span>
        </div>

        <Keypad value={value} onChange={setValue} maxLength={6} allowDecimal={unit === "KG"} />

        <div>
          <span className="label-field">{t("grade")}</span>
          <div className="grid grid-cols-4 gap-2">
            {GRADES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGrade(g)}
                aria-pressed={grade === g}
                className={`btn-sub px-2 ${
                  grade === g
                    ? "border-brand-600 bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-700"
                    : ""
                }`}
              >
                {GRADE_LABEL[g]}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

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
    <Sheet open={open} title={t("addHarvest")} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex items-baseline justify-center gap-2 rounded-2xl bg-white p-4">
          <span className="text-6xl font-black tabular-nums" style={{ color }}>
            {value || "0"}
          </span>
          <span className="text-2xl font-bold text-muted">{unitLabel(unit)}</span>
        </div>
        <p className="-mt-2 text-center text-sm font-bold text-muted">{cropName}</p>

        <Keypad value={value} onChange={setValue} maxLength={6} allowDecimal={unit === "KG"} />

        <div>
          <span className="label-field">{t("grade")}</span>
          <div className="grid grid-cols-4 gap-2">
            {GRADES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGrade(g)}
                className={`btn-sub !min-h-14 ${grade === g ? "!border-brand-600 !bg-brand-50 !text-brand-800" : ""}`}
              >
                {GRADE_LABEL[g]}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="btn-primary" disabled={!valid || saving} onClick={() => void save()}>
          {saving ? t("loading") : t("save")}
        </button>
      </div>
    </Sheet>
  );
}

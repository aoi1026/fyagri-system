"use client";

import { useId, useState } from "react";
import type { HarvestGrade, Unit } from "@prisma/client";
import { Keypad } from "@/components/Keypad";
import { Sheet } from "./Sheet";
import { GRADE_LABEL, unitLabel } from "@/lib/units";
import { recordHarvest } from "@/lib/offline/actions";
import { useApp } from "./AppProvider";
import { useToast } from "./Toast";
import {
  CAPTION_COMPACT,
  KEYPAD_COMPACT,
  SHEET_BODY,
  SLOT_KEYPAD,
  SLOT_READOUT,
  SLOT_REST,
} from "./density";

const GRADES: HarvestGrade[] = ["A", "B", "C", "OUT"];

/**
 * Harvest entry: a number, a grade, done.
 *
 * The unit is shown but never chosen — it is fixed by the crop on the lot, so
 * a 大葉 picker sees 束 and an いちご picker sees kg without deciding anything.
 * Removing that choice removes the most common data-quality failure in
 * spreadsheet-based harvest logs: the same column holding two different units.
 *
 * The read-out is an <output aria-live="polite">, matching the login keypad.
 * The pad is the only way to enter a number here (the app never opens the OS
 * keyboard), and without a live region a screen-reader user tapping 1-2-5 hears
 * three key names and never the accumulated value — with no input to navigate
 * back to before pressing 保存.
 *
 * Saving used to be confirmed by navigator.vibrate alone, which is a no-op on
 * iOS and on any phone with haptics off; it now writes into the shell's status
 * region, and says so honestly when the record is only on the device.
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
  const { t, online } = useApp();
  const toast = useToast();
  const gradeLabelId = useId();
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
      toast(
        online
          ? `${t("harvestSaved")} · ${qty}${unitLabel(unit)}`
          : `${t("savedOnDevice")} · ${qty}${unitLabel(unit)}`,
      );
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
      <div className={SHEET_BODY}>
        {/* Stacked normally; one line once the viewport is short, which is 26px
            the keypad below it gets to keep. */}
        <div
          className={`card flex flex-col items-center gap-2 py-4
                      [@media(max-height:700px)]:flex-row [@media(max-height:700px)]:items-baseline
                      [@media(max-height:700px)]:justify-between [@media(max-height:700px)]:gap-3
                      [@media(max-height:700px)]:py-2 ${SLOT_READOUT}`}
        >
          <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-muted">
            <span
              aria-hidden
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: color }}
            />
            <span className="truncate">{cropName}</span>
          </span>
          {/* The one place a crop colour is allowed to carry a value: at 60px
              the 3:1 large-text threshold is the one that applies. It keeps
              clearing 3:1 at the 36px short-viewport size (still "large text"
              at bold weight). */}
          <output
            aria-live="polite"
            aria-atomic="true"
            className="flex shrink-0 items-baseline gap-2"
          >
            <span
              className="text-6xl font-black tabular-nums [@media(max-height:700px)]:text-4xl"
              style={{ color }}
            >
              {value || "0"}
            </span>
            <span className="text-2xl font-bold text-muted [@media(max-height:700px)]:text-lg">
              {unitLabel(unit)}
            </span>
          </output>
        </div>

        <Keypad
          value={value}
          onChange={setValue}
          maxLength={6}
          allowDecimal={unit === "KG"}
          className={`${SLOT_KEYPAD} ${KEYPAD_COMPACT}`}
        />

        {/* role=group + aria-labelledby: the caption is styling only, so without
            this the four grade buttons are announced with no idea what they
            grade. */}
        <div role="group" aria-labelledby={gradeLabelId} className={SLOT_REST}>
          {/* The caption keeps its own line — 規格外 needs the full quarter-width
              button to stay on one line — but shrinks to 12px on a short
              viewport, which is the 17px that puts the whole grade row above the
              fold at 375x667. */}
          <span id={gradeLabelId} className={CAPTION_COMPACT}>
            {t("grade")}
          </span>
          {/* Two-up in landscape: the grade block is a narrow column there and
              規格外 was wrapping to three lines inside a 31px button. */}
          <div className="grid grid-cols-4 gap-2 [@media(max-height:500px)]:grid-cols-2">
            {GRADES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGrade(g)}
                aria-pressed={grade === g}
                className={`btn-sub px-2 [@media(max-height:700px)]:min-h-12 [@media(max-height:500px)]:text-base ${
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

"use client";

import { useId, useState } from "react";
import { Keypad } from "@/components/Keypad";
import { Sheet } from "./Sheet";
import { unitLabel } from "@/lib/units";
import { recordMaterial } from "@/lib/offline/actions";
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
import { makeLocalT, PPE, vocabLabel, WEATHER, withUnit } from "./strings";

/**
 * Pesticide / fertiliser usage.
 *
 * The PPE and weather chips are not decoration — GLOBALG.A.P. and JGAP audits
 * ask for protective equipment and application conditions on spray records, and
 * capturing them at the moment of application is the only way they are ever
 * accurate. Two taps here replaces a paper 防除日誌 that gets filled in from
 * memory a week later. What is STORED for both stays the Japanese literal, so
 * the Japanese-only console keeps reading the same records; only the label the
 * worker sees is translated (see strings.ts).
 *
 * Both numbers on this form (使用量 and 希釈倍率) are entered through the one
 * Keypad: you tap the read-out you want to change and the pad retargets. The
 * 希釈倍率 field used to be a native numeric input, which opened the OS keyboard
 * — the single thing the field app is not allowed to do.
 *
 * LAYOUT. Once a material is chosen this form used to be 1139px of content in a
 * 300px window at 320x568: the worker tapped 使用量, saw a large "0 L", and the
 * keypad was 167px below the fold with no hint it existed. Two changes fix that
 * without dropping any audit field. The step's own back control and title moved
 * into the sheet header (Sheet's onBack), which is 88px the body no longer
 * spends; and the read-outs, the warning and the section gaps compact on a short
 * viewport so the pad starts within the first screenful. Weather and PPE stay
 * below the pad — they are the fields a worker fills after the number, and a
 * sheet body is allowed to scroll as long as the primary action never does.
 */
export function MaterialSheet({
  open,
  onClose,
  houseId,
  lotId,
}: {
  open: boolean;
  onClose: () => void;
  houseId: string;
  lotId: string | null;
}) {
  const { boot, t, lang, online } = useApp();
  const toast = useToast();
  const lt = makeLocalT(lang);
  const weatherLabelId = useId();
  const ppeLabelId = useId();
  const [materialId, setMaterialId] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [dilution, setDilution] = useState("");
  const [field, setField] = useState<"amount" | "dilution">("amount");
  const [weather, setWeather] = useState<string | null>(null);
  const [ppe, setPpe] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const material = boot?.materials.find((m) => m.id === materialId);
  const amount = Number(value);
  const valid = !!material && value !== "" && Number.isFinite(amount) && amount > 0;

  function reset() {
    setMaterialId(null);
    setValue("");
    setDilution("");
    setField("amount");
    setWeather(null);
    setPpe([]);
  }

  async function save() {
    if (!valid || saving || !material) return;
    setSaving(true);
    try {
      await recordMaterial({
        materialId: material.id,
        amount,
        dilution: dilution ? Number(dilution) : (material.standardDilution ?? null),
        weather,
        ppe: ppe.length ? ppe.join("・") : null,
        houseId,
        lotId,
      });
      navigator.vibrate?.(40);
      toast(
        online
          ? `${t("materialSaved")} · ${amount}${unitLabel(material.unit)}`
          : `${t("savedOnDevice")} · ${amount}${unitLabel(material.unit)}`,
      );
      reset();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      // Step 2 names the material in the header, which is both the confirmation
      // that the right product was picked and 88px the body gets back.
      title={material ? material.name : t("materials")}
      onClose={onClose}
      onBack={material ? () => setMaterialId(null) : undefined}
      footer={
        material ? (
          <button
            type="button"
            className="btn-primary"
            disabled={!valid || saving}
            onClick={() => void save()}
          >
            {saving ? t("loading") : t("save")}
          </button>
        ) : undefined
      }
    >
      {!material ? (
        <div className="flex flex-col gap-4">
          <p className="label-field !mb-0">{t("selectMaterial")}</p>
          <ul className="flex flex-col gap-3">
            {(boot?.materials ?? []).map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  className="card flex min-h-20 w-full items-center gap-4 text-left transition duration-150 ease-out hover:shadow-raised-hover active:scale-[0.99]"
                  onClick={() => {
                    setMaterialId(m.id);
                    setField("amount");
                    setDilution(m.standardDilution ? String(m.standardDilution) : "");
                  }}
                >
                  <span
                    aria-hidden
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-2xl"
                  >
                    {m.type === "PESTICIDE" ? "🧪" : m.type === "FERTILIZER" ? "🧂" : "📦"}
                  </span>
                  <span className="min-w-0 flex-1">
                    {/* Two lines rather than an ellipsis: at 320px サンクリスタル乳剤
                        truncated to サンクリスタル…, which leaves the worker
                        identifying a pesticide by its product code. */}
                    <span className="block text-lg leading-snug font-bold [overflow-wrap:anywhere]">
                      {m.name}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      {m.code}
                      {m.preHarvestDays != null &&
                        ` · ${lt("preHarvestDays")} ${withUnit(m.preHarvestDays, lt("days"), lang)}`}
                    </span>
                  </span>
                  <span aria-hidden className="shrink-0 text-2xl text-faint">›</span>
                </button>
              </li>
            ))}
            {(boot?.materials ?? []).length === 0 && (
              <li className="empty-state">
                <span className="empty-state-icon" aria-hidden>🧪</span>
                <p className="empty-state-title">{t("noDataYet")}</p>
              </li>
            )}
          </ul>
        </div>
      ) : (
        <div className={SHEET_BODY}>
          <div className={`flex flex-col gap-3 ${SLOT_READOUT}`}>
            {material.preHarvestDays != null && (
              <p className="flex items-center gap-2 rounded-card border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-700 [@media(max-height:700px)]:p-2 [@media(max-height:700px)]:text-xs">
                <span aria-hidden className="text-xl [@media(max-height:700px)]:text-base">
                  ⚠️
                </span>
                {lt("preHarvestDays")} {withUnit(material.preHarvestDays, lt("days"), lang)}
              </p>
            )}

            {/* Two read-outs, one keypad. The selected one takes the brand ring so
                it is obvious which number the next digit lands in, and carries the
                live region so the digits are announced as they accumulate. */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setField("amount")}
                aria-pressed={field === "amount"}
                className={`card flex min-h-24 flex-col items-center justify-center gap-1 text-center transition duration-150 ease-out [@media(max-height:700px)]:min-h-14 [@media(max-height:700px)]:p-2 ${
                  field === "amount"
                    ? "border-2 border-brand-600 ring-4 ring-brand-600/20"
                    : "border-2 border-line"
                }`}
              >
                <span className="text-xs font-bold text-muted">{t("amount")}</span>
                <output
                  aria-live={field === "amount" ? "polite" : "off"}
                  aria-atomic="true"
                  className="flex items-baseline gap-1"
                >
                  <span className="text-4xl font-black tabular-nums [@media(max-height:700px)]:text-2xl">
                    {value || "0"}
                  </span>
                  <span className="text-base font-bold text-muted">
                    {unitLabel(material.unit)}
                  </span>
                </output>
              </button>

              <button
                type="button"
                onClick={() => setField("dilution")}
                aria-pressed={field === "dilution"}
                className={`card flex min-h-24 flex-col items-center justify-center gap-1 text-center transition duration-150 ease-out [@media(max-height:700px)]:min-h-14 [@media(max-height:700px)]:p-2 ${
                  field === "dilution"
                    ? "border-2 border-brand-600 ring-4 ring-brand-600/20"
                    : "border-2 border-line"
                }`}
              >
                <span className="text-xs font-bold text-muted">{t("dilution")}</span>
                <output
                  aria-live={field === "dilution" ? "polite" : "off"}
                  aria-atomic="true"
                  className="flex items-baseline gap-1"
                >
                  <span className="text-4xl font-black tabular-nums [@media(max-height:700px)]:text-2xl">
                    {dilution || "—"}
                  </span>
                  <span className="text-base font-bold text-muted">{lt("dilutionUnit")}</span>
                </output>
              </button>
            </div>
          </div>

          <Keypad
            value={field === "amount" ? value : dilution}
            onChange={field === "amount" ? setValue : setDilution}
            maxLength={6}
            allowDecimal={field === "amount"}
            className={`${SLOT_KEYPAD} ${KEYPAD_COMPACT}`}
          />

          <div className={`flex flex-col gap-6 [@media(max-height:700px)]:gap-3 ${SLOT_REST}`}>
            <div role="group" aria-labelledby={weatherLabelId}>
              <span id={weatherLabelId} className={CAPTION_COMPACT}>
                {t("weather")}
              </span>
              <div className="grid grid-cols-4 gap-2">
                {WEATHER.map((w) => (
                  <button
                    key={w.value}
                    type="button"
                    onClick={() => setWeather((cur) => (cur === w.value ? null : w.value))}
                    aria-pressed={weather === w.value}
                    className={`btn-sub flex-col gap-0.5 px-1 text-sm [@media(max-height:700px)]:min-h-14 ${
                      weather === w.value
                        ? "border-brand-600 bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-700"
                        : ""
                    }`}
                  >
                    {vocabLabel(w, lang)}
                  </button>
                ))}
              </div>
            </div>

            <div role="group" aria-labelledby={ppeLabelId}>
              <span id={ppeLabelId} className={CAPTION_COMPACT}>
                {t("ppe")}
              </span>
              <div className="flex flex-wrap gap-2">
                {PPE.map((p) => {
                  const on = ppe.includes(p.value);
                  return (
                    <button
                      key={p.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setPpe((cur) =>
                          cur.includes(p.value)
                            ? cur.filter((x) => x !== p.value)
                            : [...cur, p.value],
                        )
                      }
                      // 64px even as a chip: these are toggles a gloved hand has to
                      // hit while holding a sprayer. Only a short viewport, where
                      // the alternative is not seeing them at all, drops to 48.
                      className={`chip min-h-16 border-2 px-5 text-base transition duration-150 ease-out [@media(max-height:700px)]:min-h-12 ${
                        on
                          ? "border-brand-600 bg-brand-600 text-white"
                          : "border-line-strong bg-white text-ink"
                      }`}
                    >
                      <span aria-hidden>{on ? "✓" : "＋"}</span>
                      {vocabLabel(p, lang)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </Sheet>
  );
}

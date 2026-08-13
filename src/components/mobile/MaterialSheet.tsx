"use client";

import { useState } from "react";
import { Keypad } from "@/components/Keypad";
import { Sheet } from "./Sheet";
import { unitLabel } from "@/lib/units";
import { recordMaterial } from "@/lib/offline/actions";
import { useApp } from "./AppProvider";

const WEATHER = ["☀️ 晴", "☁️ 曇", "🌧 雨", "💨 風"];
const PPE = ["マスク", "手袋", "防護服", "ゴーグル", "長靴"];

/**
 * Pesticide / fertiliser usage.
 *
 * The PPE and weather chips are not decoration — GLOBALG.A.P. and JGAP audits
 * ask for protective equipment and application conditions on spray records, and
 * capturing them at the moment of application is the only way they are ever
 * accurate. Two taps here replaces a paper 防除日誌 that gets filled in from
 * memory a week later.
 *
 * Both numbers on this form (使用量 and 希釈倍率) are entered through the one
 * Keypad: you tap the read-out you want to change and the pad retargets. The
 * 希釈倍率 field used to be a native numeric input, which opened the OS keyboard
 * — the single thing the field app is not allowed to do.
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
  const { boot, t } = useApp();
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
      reset();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      title={t("materials")}
      onClose={onClose}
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
                    <span className="block truncate text-lg font-bold">{m.name}</span>
                    <span className="block truncate text-sm text-muted">
                      {m.code}
                      {m.preHarvestDays != null && ` · 収穫前${m.preHarvestDays}日`}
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
        <div className="flex flex-col gap-6">
          <button
            type="button"
            className="btn-sub justify-start text-base"
            onClick={() => setMaterialId(null)}
          >
            <span aria-hidden>←</span>
            <span className="min-w-0 truncate">{material.name}</span>
          </button>

          {material.preHarvestDays != null && (
            <p className="flex items-center gap-2 rounded-card border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-700">
              <span aria-hidden className="text-xl">⚠️</span>
              収穫前日数 {material.preHarvestDays}日
            </p>
          )}

          {/* Two read-outs, one keypad. The selected one takes the brand ring so
              it is obvious which number the next digit lands in. */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setField("amount")}
              aria-pressed={field === "amount"}
              className={`card flex min-h-24 flex-col items-center justify-center gap-1 text-center transition duration-150 ease-out ${
                field === "amount"
                  ? "border-2 border-brand-600 ring-4 ring-brand-600/20"
                  : "border-2 border-line"
              }`}
            >
              <span className="text-xs font-bold text-muted">{t("amount")}</span>
              <span className="flex items-baseline gap-1">
                <span className="text-4xl font-black tabular-nums">{value || "0"}</span>
                <span className="text-base font-bold text-muted">
                  {unitLabel(material.unit)}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setField("dilution")}
              aria-pressed={field === "dilution"}
              className={`card flex min-h-24 flex-col items-center justify-center gap-1 text-center transition duration-150 ease-out ${
                field === "dilution"
                  ? "border-2 border-brand-600 ring-4 ring-brand-600/20"
                  : "border-2 border-line"
              }`}
            >
              <span className="text-xs font-bold text-muted">{t("dilution")}</span>
              <span className="flex items-baseline gap-1">
                <span className="text-4xl font-black tabular-nums">{dilution || "—"}</span>
                <span className="text-base font-bold text-muted">倍</span>
              </span>
            </button>
          </div>

          <Keypad
            value={field === "amount" ? value : dilution}
            onChange={field === "amount" ? setValue : setDilution}
            maxLength={6}
            allowDecimal={field === "amount"}
          />

          <div>
            <span className="label-field">{t("weather")}</span>
            <div className="grid grid-cols-4 gap-2">
              {WEATHER.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWeather((cur) => (cur === w ? null : w))}
                  aria-pressed={weather === w}
                  className={`btn-sub flex-col gap-0.5 px-1 text-sm ${
                    weather === w
                      ? "border-brand-600 bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-700"
                      : ""
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="label-field">{t("ppe")}</span>
            <div className="flex flex-wrap gap-2">
              {PPE.map((p) => {
                const on = ppe.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setPpe((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]))
                    }
                    // 64px even as a chip: these are toggles a gloved hand has to
                    // hit while holding a sprayer.
                    className={`chip min-h-16 border-2 px-5 text-base transition duration-150 ease-out ${
                      on
                        ? "border-brand-600 bg-brand-600 text-white"
                        : "border-line-strong bg-white text-ink"
                    }`}
                  >
                    <span aria-hidden>{on ? "✓" : "＋"}</span>
                    {p}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Sheet>
  );
}

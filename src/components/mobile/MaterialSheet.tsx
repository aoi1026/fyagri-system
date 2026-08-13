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
    <Sheet open={open} title={t("materials")} onClose={onClose}>
      {!material ? (
        <ul className="flex flex-col gap-2">
          {(boot?.materials ?? []).map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className="card flex w-full items-center gap-3 text-left"
                onClick={() => {
                  setMaterialId(m.id);
                  setDilution(m.standardDilution ? String(m.standardDilution) : "");
                }}
              >
                <span className="text-2xl" aria-hidden>
                  {m.type === "PESTICIDE" ? "🧪" : m.type === "FERTILIZER" ? "🧂" : "📦"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{m.name}</span>
                  <span className="block text-xs text-muted">
                    {m.code}
                    {m.preHarvestDays != null && ` · 収穫前${m.preHarvestDays}日`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col gap-4">
          <button type="button" className="btn-sub !min-h-12" onClick={() => setMaterialId(null)}>
            ← {material.name}
          </button>

          {material.preHarvestDays != null && (
            <p className="rounded-xl bg-amber-500/15 p-3 text-center text-sm font-bold text-amber-700">
              ⚠️ 収穫前日数 {material.preHarvestDays}日
            </p>
          )}

          <div className="flex items-baseline justify-center gap-2 rounded-2xl bg-white p-4">
            <span className="text-5xl font-black tabular-nums">{value || "0"}</span>
            <span className="text-xl font-bold text-muted">{unitLabel(material.unit)}</span>
          </div>

          <Keypad value={value} onChange={setValue} maxLength={6} allowDecimal />

          <div>
            <span className="label-field">{t("dilution")}</span>
            <div className="flex items-center gap-2">
              <input
                className="input-field flex-1"
                inputMode="numeric"
                value={dilution}
                onChange={(e) => setDilution(e.target.value.replace(/\D/g, ""))}
                placeholder="1000"
              />
              <span className="text-xl font-bold text-muted">倍</span>
            </div>
          </div>

          <div>
            <span className="label-field">{t("weather")}</span>
            <div className="grid grid-cols-4 gap-2">
              {WEATHER.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWeather((cur) => (cur === w ? null : w))}
                  className={`btn-sub !min-h-14 !text-base ${weather === w ? "!border-brand-600 !bg-brand-50" : ""}`}
                >
                  {w}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="label-field">{t("ppe")}</span>
            <div className="flex flex-wrap gap-2">
              {PPE.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() =>
                    setPpe((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]))
                  }
                  className={`chip border-2 ${
                    ppe.includes(p)
                      ? "border-brand-600 bg-brand-50 text-brand-800"
                      : "border-earth-200 bg-white text-muted"
                  }`}
                >
                  {ppe.includes(p) ? "✓ " : ""}
                  {p}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="btn-primary" disabled={!valid || saving} onClick={() => void save()}>
            {saving ? t("loading") : t("save")}
          </button>
        </div>
      )}
    </Sheet>
  );
}

"use client";

import { useState } from "react";
import type { IssueSeverity } from "@prisma/client";
import { Sheet } from "./Sheet";
import { recordQuality } from "@/lib/offline/actions";
import { queuePhoto } from "@/lib/offline/photos";
import { useApp } from "./AppProvider";

const CATEGORIES = [
  { key: "虫害", icon: "🐛" },
  { key: "病害", icon: "🍂" },
  { key: "変色", icon: "🎨" },
  { key: "異物", icon: "⚠️" },
  { key: "規格外", icon: "📏" },
  { key: "その他", icon: "❓" },
];

/**
 * Severity uses the system's own tones instead of ad-hoc hex: brand for 軽い
 * (nothing is wrong yet), amber for ふつう (look at this), berry for 重い —
 * berry being reserved for exactly this and for destructive actions. All three
 * fills carry white text above 4.5:1.
 */
const SEVERITIES: {
  key: IssueSeverity;
  labelKey: "severityLow" | "severityMedium" | "severityHigh";
  fill: string;
}[] = [
  { key: "LOW", labelKey: "severityLow", fill: "border-brand-600 bg-brand-600 hover:bg-brand-700" },
  {
    key: "MEDIUM",
    labelKey: "severityMedium",
    fill: "border-amber-500 bg-amber-500 hover:bg-amber-600",
  },
  { key: "HIGH", labelKey: "severityHigh", fill: "border-berry-600 bg-berry-600 hover:bg-berry-700" },
];

/**
 * Quality report.
 *
 * Category and severity are icon buttons so a report can be filed without
 * writing a word — free text is optional and stays optional, because requiring
 * Japanese prose is exactly how a quality log stops being used by the people
 * best placed to spot problems.
 *
 * Note what this screen does *not* do: it never asks who is at fault. The brief
 * was explicit that the goal is evidence for a manager to judge, not automatic
 * blame. Attribution comes for free from the work session already running.
 */
export function QualitySheet({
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
  const { t } = useApp();
  const [category, setCategory] = useState<string | null>(null);
  const [severity, setSeverity] = useState<IssueSeverity>("MEDIUM");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!category || saving) return;
    setSaving(true);
    try {
      const issueUuid = await recordQuality({
        houseId,
        lotId,
        category,
        severity,
        // Category alone is a valid report; keep the record readable regardless.
        description: description.trim() || category,
      });
      if (photo) {
        await queuePhoto({
          file: photo,
          kind: "QUALITY",
          houseId,
          lotId,
          qualityClientUuid: issueUuid,
        });
      }
      navigator.vibrate?.(40);
      setCategory(null);
      setDescription("");
      setPhoto(null);
      setSeverity("MEDIUM");
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      title={t("reportQuality")}
      onClose={onClose}
      footer={
        <button
          type="button"
          className="btn-primary"
          disabled={!category || saving}
          onClick={() => void save()}
        >
          {saving ? t("loading") : t("save")}
        </button>
      }
    >
      <div className="flex flex-col gap-6">
        <div>
          <span className="label-field">{t("issueCategory")}</span>
          <div className="grid grid-cols-3 gap-2">
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setCategory(c.key)}
                aria-pressed={category === c.key}
                className={`btn-sub min-h-24 flex-col gap-1 px-2 ${
                  category === c.key
                    ? "border-brand-600 bg-brand-50 text-brand-800"
                    : ""
                }`}
              >
                <span className="text-3xl" aria-hidden>{c.icon}</span>
                <span className="text-sm leading-tight">{c.key}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="label-field">{t("severity")}</span>
          <div className="grid grid-cols-3 gap-2">
            {SEVERITIES.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSeverity(s.key)}
                aria-pressed={severity === s.key}
                className={`btn-sub px-2 ${severity === s.key ? `${s.fill} text-white` : ""}`}
              >
                {t(s.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <label
          className={`btn-sub focus-ring-within cursor-pointer ${
            photo ? "border-brand-600 bg-brand-50 text-brand-800" : ""
          }`}
        >
          <span aria-hidden className="text-2xl">📸</span>
          {photo ? `✓ ${t("photo")}` : t("takePhoto")}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
          />
        </label>

        <div>
          <span className="label-field">
            {t("description")} <span className="font-normal">（任意 / optional）</span>
          </span>
          <textarea
            className="input-field min-h-24"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
          />
        </div>
      </div>
    </Sheet>
  );
}

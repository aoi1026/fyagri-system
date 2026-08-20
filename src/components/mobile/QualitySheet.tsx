"use client";

import { useId, useState } from "react";
import type { IssueSeverity } from "@prisma/client";
import { Sheet } from "./Sheet";
import { recordQuality } from "@/lib/offline/actions";
import { queuePhoto } from "@/lib/offline/photos";
import { useApp } from "./AppProvider";
import { useToast } from "./Toast";
import { QUALITY_CATEGORIES, vocabLabel } from "./strings";
import { CAPTION_COMPACT } from "./density";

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
 * best placed to spot problems. The categories themselves were Japanese-only
 * until now, which defeated that: the icons carry 虫害 and 病害 well enough, but
 * 規格外 against その他 is unguessable without the word. They are translated in
 * strings.ts while the STORED category stays the Japanese literal the console
 * reads.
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
  const { t, lang, online } = useApp();
  const toast = useToast();
  const categoryLabelId = useId();
  const severityLabelId = useId();
  const descriptionId = useId();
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
      toast(online ? t("qualitySaved") : t("savedOnDevice"));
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
      <div className="flex flex-col gap-6 [@media(max-height:700px)]:gap-3">
        {/* Each caption is a styled span, not a <label> — it cannot own the
            buttons the way a label owns an input. role="group" +
            aria-labelledby is what actually attaches "種類" to these six. */}
        <div role="group" aria-labelledby={categoryLabelId}>
          <span id={categoryLabelId} className={CAPTION_COMPACT}>
            {t("issueCategory")}
          </span>
          <div className="grid grid-cols-3 gap-2">
            {QUALITY_CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setCategory(c.value)}
                aria-pressed={category === c.value}
                className={`btn-sub min-h-24 flex-col gap-1 px-2 [@media(max-height:700px)]:min-h-16 ${
                  category === c.value
                    ? "border-brand-600 bg-brand-50 text-brand-800"
                    : ""
                }`}
              >
                <span className="text-3xl [@media(max-height:700px)]:text-2xl" aria-hidden>
                  {c.icon}
                </span>
                <span className="text-sm leading-tight [@media(max-height:700px)]:text-xs">
                  {vocabLabel(c, lang)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div role="group" aria-labelledby={severityLabelId}>
          <span id={severityLabelId} className={CAPTION_COMPACT}>
            {t("severity")}
          </span>
          <div className="grid grid-cols-3 gap-2">
            {SEVERITIES.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setSeverity(s.key)}
                aria-pressed={severity === s.key}
                className={`btn-sub px-2 [@media(max-height:700px)]:min-h-14 ${
                  severity === s.key ? `${s.fill} text-white` : ""
                }`}
              >
                {t(s.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <label
          className={`btn-sub focus-ring-within cursor-pointer [@media(max-height:700px)]:min-h-14 ${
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
          {/* A real <label htmlFor>. This is the only place in the worker app
              where a person types prose, and it was the one form control in the
              product with no accessible name at all — a screen reader announced
              it as "edit text, blank". */}
          <label htmlFor={descriptionId} className={CAPTION_COMPACT}>
            {t("description")} <span className="font-normal">（任意 / optional）</span>
          </label>
          <textarea
            id={descriptionId}
            className="input-field min-h-24 [@media(max-height:700px)]:min-h-16"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
          />
        </div>
      </div>
    </Sheet>
  );
}

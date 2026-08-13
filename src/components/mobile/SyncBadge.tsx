"use client";

import { useApp } from "./AppProvider";

/**
 * Persistent connection/queue indicator.
 *
 * Deliberately calm about being offline: it reads "オフライン（あとで送信します）",
 * not an error. Going offline is the expected state inside a greenhouse, and if
 * the app looked broken every time signal dropped, workers would stop trusting
 * it and go back to paper. The one thing it does assert loudly is the unsent
 * count, so nobody hands their phone back at the end of a shift with 40 records
 * still sitting in the outbox.
 */
export function SyncBadge() {
  const { online, pending, syncing, syncNow, t } = useApp();

  const tone = !online
    ? "bg-earth-600 text-white"
    : pending > 0
      ? "bg-amber-500 text-white"
      : "bg-brand-600 text-white";

  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      disabled={!online || pending === 0 || syncing}
      className={`chip ${tone} disabled:opacity-100`}
      aria-live="polite"
    >
      <span aria-hidden>{!online ? "📴" : syncing ? "🔄" : pending > 0 ? "⏳" : "✅"}</span>
      <span>
        {!online
          ? // Show the queue depth while offline too. This is precisely when a
            // worker needs it: at the end of a shift, "offline · 14 unsent" is
            // what stops them walking away from a day's records.
            pending > 0
            ? `${t("offline")} · ${pending}`
            : t("offline")
          : syncing
            ? t("syncing")
            : pending > 0
              ? `${t("pendingSync")} ${pending}`
              : t("online")}
      </span>
    </button>
  );
}

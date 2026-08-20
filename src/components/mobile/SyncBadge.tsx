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
 *
 * The three tones come straight from the system's colour semantics: earth for
 * offline (calm, expected), amber for "queued, look at this eventually", brand
 * for everything sent. Berry never appears here.
 */
export function SyncBadge() {
  const { online, pending, syncing, syncNow, t } = useApp();

  const tone = !online ? "chip-earth" : pending > 0 ? "chip-amber" : "chip-brand";
  const tappable = online && pending > 0 && !syncing;

  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      disabled={!tappable}
      // Full opacity when disabled: this is a status read-out first and a button
      // second, and a faded "未送信 14" is the one thing that must never fade.
      //
      // The visible chip stays 44px so it sits inside the 56px header row, but
      // the TARGET is 64px: the ::after box extends past the chip top and bottom
      // without moving anything. This is the control a worker jabs at with
      // gloves at the end of a shift when they see 未送信 14 and want it flushed
      // before handing the phone back, and 44px is under this product's own
      // minimum. z-0/relative keeps the expanded box from covering the name.
      className={`chip ${tone} relative z-0 min-h-11 max-w-[13rem] px-4 transition duration-150 ease-out disabled:opacity-100
                  after:absolute after:inset-x-0 after:top-1/2 after:h-16 after:-translate-y-1/2 after:content-[''] ${
        tappable ? "active:scale-[0.97]" : ""
      }`}
      aria-live="polite"
      // The chip shows a short label so it never truncates beside the worker's
      // name, but the reassurance is what keeps people trusting the app when
      // signal drops — so the full sentence lives here, for screen readers and
      // as a long-press tooltip.
      aria-label={!online ? `${t("offline")}${pending > 0 ? ` — ${t("pendingSync")} ${pending}` : ""}` : undefined}
      title={!online ? t("offline") : undefined}
    >
      <span aria-hidden className="text-base leading-none">
        {!online ? "📴" : syncing ? "🔄" : pending > 0 ? "⏳" : "✅"}
      </span>
      <span className="truncate">
        {!online
          ? // Show the queue depth while offline too. This is precisely when a
            // worker needs it: at the end of a shift, "offline · 14 unsent" is
            // what stops them walking away from a day's records.
            pending > 0
            ? `${t("offlineShort")} · ${pending}`
            : t("offlineShort")
          : syncing
            ? t("syncing")
            : pending > 0
              ? `${t("pendingSync")} ${pending}`
              : t("online")}
      </span>
    </button>
  );
}

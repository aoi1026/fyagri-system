"use client";

import Link from "next/link";
import { useElapsed } from "@/hooks/useElapsed";
import { taskById } from "@/lib/offline/bootstrap";
import { taskName } from "@/lib/i18n";
import { useApp } from "./AppProvider";

/**
 * Sticky reminder that a task is running, on every screen but /m/work itself.
 *
 * Two details that are not cosmetic:
 *
 * - Focus. This is a full-bleed bar, so the global 2px :focus-visible outline
 *   loses its left and right edges off the viewport and its top edge under the
 *   sticky header — the indicator survived as a single 2px hairline along the
 *   bottom, in brand green, directly against a large field of nearly the same
 *   green. It draws its own INSET white ring instead, which cannot be clipped by
 *   the viewport edge or painted over by the header and reads ~6.8:1 on
 *   brand-700.
 * - Height. On a short viewport (landscape, or a phone at 200% zoom) the 作業中
 *   caption wraps to three lines and this bar plus the header plus the tab bar
 *   take 61% of the screen. Below 640px of height the caption drops and the bar
 *   becomes a single line: house · task on the left, clock on the right.
 */
export function ActiveWorkBar() {
  const { active, boot, lang, t } = useApp();
  const elapsed = useElapsed(active?.startedAt);

  if (!active) return null;
  const task = boot ? taskById(boot, active.taskTypeId) : undefined;

  return (
    <Link
      href="/m/work"
      // Parks on the header's bottom edge — see the --chrome-top note in
      // MobileShell. Once the header stops sticking (<=560px tall) there is
      // nothing above it to park under, so it takes the top itself.
      className="sticky top-[var(--chrome-top)] z-20 bg-brand-700 text-white shadow-raised
                 transition duration-150 ease-out active:bg-brand-800
                 focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_4px_#ffffff]
                 [@media(max-height:560px)]:top-0"
    >
      <span className="mx-auto flex min-h-16 w-full max-w-md items-center justify-between gap-4 px-4 py-3 [@media(max-height:640px)]:min-h-14 [@media(max-height:640px)]:py-2">
        <span className="flex min-w-0 items-center gap-3">
          <span className="relative flex h-3 w-3 shrink-0" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-white" />
          </span>
          <span className="min-w-0">
            {/* Kept for assistive tech at every size — only the ink is dropped
                on a short viewport, never the word. */}
            <span className="sr-only block text-xs font-bold text-brand-100 [@media(min-height:641px)]:not-sr-only">
              {t("inProgress")}
            </span>
            <span className="block truncate text-base font-bold leading-tight">
              {active.houseCode}
              {task ? ` · ${taskName(task, lang)}` : ""}
            </span>
          </span>
        </span>

        <span className="flex shrink-0 items-center gap-2">
          <span className="text-2xl font-black tabular-nums [@media(max-height:640px)]:text-xl">
            {elapsed.label}
          </span>
          <span aria-hidden className="text-xl text-brand-100">
            ›
          </span>
        </span>
      </span>
    </Link>
  );
}

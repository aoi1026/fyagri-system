"use client";

import Link from "next/link";
import { useElapsed } from "@/hooks/useElapsed";
import { taskById } from "@/lib/offline/bootstrap";
import { taskName } from "@/lib/i18n";
import { useApp } from "./AppProvider";

/** Sticky reminder that a task is running, on every screen but /m/work itself. */
export function ActiveWorkBar() {
  const { active, boot, lang, t } = useApp();
  const elapsed = useElapsed(active?.startedAt);

  if (!active) return null;
  const task = boot ? taskById(boot, active.taskTypeId) : undefined;

  return (
    <Link
      href="/m/work"
      // Parks on the header's bottom edge — see the --chrome-top note in MobileShell.
      className="sticky top-[var(--chrome-top)] z-20 flex min-h-16 items-center justify-between gap-4 bg-brand-700 px-4 py-3 text-white shadow-raised transition duration-150 ease-out active:bg-brand-800"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="relative flex h-3 w-3 shrink-0" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-white" />
        </span>
        <span className="min-w-0">
          <span className="block text-xs font-bold text-brand-100">{t("inProgress")}</span>
          <span className="block truncate text-base font-bold leading-tight">
            {active.houseCode}
            {task ? ` · ${taskName(task, lang)}` : ""}
          </span>
        </span>
      </span>

      <span className="flex shrink-0 items-center gap-2">
        <span className="text-2xl font-black tabular-nums">{elapsed.label}</span>
        <span aria-hidden className="text-xl text-brand-100">
          ›
        </span>
      </span>
    </Link>
  );
}

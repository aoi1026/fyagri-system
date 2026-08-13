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
      className="sticky top-[3.25rem] z-10 flex items-center justify-between gap-3 bg-brand-700 px-4 py-3 text-white shadow-md"
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="relative flex h-3 w-3 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-white" />
        </span>
        <span className="truncate font-bold">
          {active.houseCode} · {task ? taskName(task, lang) : t("inProgress")}
        </span>
      </span>
      <span className="shrink-0 text-xl font-black tabular-nums">{elapsed.label}</span>
    </Link>
  );
}

"use client";

import { use, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/mobile/AppProvider";
import { makeLocalT } from "@/components/mobile/strings";
import { CropTag } from "@/components/mobile/CropTag";
import { houseById, resolveScan, taskById } from "@/lib/offline/bootstrap";
import { taskName } from "@/lib/i18n";
import { startWork } from "@/lib/offline/actions";

/**
 * Post-scan context screen.
 *
 * This is where the brief's "auto-detect as much as possible" is cashed in.
 * One scan already fixed block, house, lot and crop; if today's plan names
 * exactly one task for this worker here, the task is pre-selected too and the
 * screen collapses to a single green button. Everything remains overridable —
 * plans are wrong often enough that locking the worker in would be worse than
 * the extra tap.
 */
export default function HousePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { boot, t, lang, active } = useApp();
  const lt = makeLocalT(lang);
  const router = useRouter();

  const house = boot ? houseById(boot, id) : undefined;
  const ctx = useMemo(() => (boot && house ? resolveScan(boot, house) : null), [boot, house]);

  const [lotId, setLotId] = useState<string | null>(null);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!boot || !house || !ctx) {
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <span className="skeleton h-40 w-full" />
        <span className="skeleton-line w-1/3" />
        <span className="skeleton-block" />
        <span className="sr-only">{t("loading")}</span>
      </div>
    );
  }

  const chosenLot = ctx.lots.find((l) => l.id === lotId) ?? ctx.lot ?? ctx.lots[0];
  const chosenTaskId = taskId ?? ctx.autoTask?.id ?? null;
  const chosenTask = chosenTaskId ? taskById(boot, chosenTaskId) : undefined;

  // Suggested tasks first (from today's plan), then everything else.
  const plannedIds = new Set(ctx.assignments.map((a) => a.taskTypeId));
  const suggested = boot.taskTypes.filter((tt) => plannedIds.has(tt.id));
  const others = boot.taskTypes.filter((tt) => !plannedIds.has(tt.id));

  async function begin() {
    if (!chosenTaskId || busy || !house) return;
    setBusy(true);
    const assignment = ctx!.assignments.find(
      (a) => a.taskTypeId === chosenTaskId && (!chosenLot || !a.lotId || a.lotId === chosenLot.id),
    );
    await startWork({
      houseId: house.id,
      houseCode: house.code,
      lotId: chosenLot?.id ?? null,
      taskTypeId: chosenTaskId,
      assignmentId: assignment?.id ?? null,
      source: "QR",
    });
    router.push("/m/work");
  }

  return (
    <div className="flex flex-col gap-block">
      {/* Confirmation card — the worker must be able to see, at a glance, that
          the machine understood which greenhouse they are standing in. The house
          code therefore gets the whole card at 48px on deep brand green, with the
          crop colour as the rail across the top (crop colours are chosen for
          printed labels and are not reliable text grounds). */}
      <section className="relative overflow-hidden rounded-3xl bg-brand-800 px-6 pt-8 pb-6 text-white shadow-raised">
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-2"
          style={{ background: chosenLot?.crop.color ?? "#177d47" }}
        />
        <p className="text-sm font-bold text-brand-100">
          {house.block.name} · {t("house")}
        </p>
        {/* The house code is already rendered at 48px as this page's obvious
            title; it is now also its h1. The page previously exposed a single
            h2 and no h1 at all. */}
        <h1 className="text-5xl font-black">{house.code}</h1>
        {chosenLot ? (
          <p className="mt-3 flex flex-wrap items-center gap-2">
            <CropTag name={chosenLot.crop.name} color={chosenLot.crop.color} onDark />
            <span className="text-sm font-semibold text-brand-100">{chosenLot.lotCode}</span>
          </p>
        ) : (
          <p className="mt-3 text-sm font-semibold text-brand-100">{lt("noLot")}</p>
        )}
      </section>

      {active && (
        <div className="flex flex-col gap-3 rounded-card border border-amber-300 bg-amber-50 p-4">
          <p className="flex items-center gap-2 font-bold text-amber-700">
            <span aria-hidden className="text-xl">⏱</span>
            {t("workingNow")} — {active.houseCode}
          </p>
          <button type="button" className="btn-sub" onClick={() => router.push("/m/work")}>
            {t("inProgress")} →
          </button>
        </div>
      )}

      {ctx.lots.length > 1 && (
        <section>
          <h2 className="label-field">{t("lot")}</h2>
          <div className="grid grid-cols-2 gap-3">
            {ctx.lots.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLotId(l.id)}
                aria-pressed={chosenLot?.id === l.id}
                className={`btn-sub min-h-20 flex-col items-start gap-1 px-4 ${
                  chosenLot?.id === l.id ? "border-brand-600 bg-brand-50" : ""
                }`}
              >
                <span className="flex items-center gap-2 font-black">
                  <span
                    aria-hidden
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ background: l.crop.color }}
                  />
                  {l.crop.name}
                </span>
                <span className="text-xs font-bold text-muted">{l.lotCode}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="label-field !mb-0">{t("selectTask")}</h2>

        {suggested.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {suggested.map((tt) => (
              <TaskButton
                key={tt.id}
                task={tt}
                label={taskName(tt, lang)}
                selected={chosenTaskId === tt.id}
                highlight
                onClick={() => setTaskId(tt.id)}
              />
            ))}
          </div>
        )}

        <details open={suggested.length === 0} className="group">
          <summary className="tap-safe flex cursor-pointer list-none items-center justify-between gap-4 rounded-card px-4 font-bold text-muted [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2">
              {t("otherTask")}
              <span className="chip chip-neutral tabular-nums">{others.length}</span>
            </span>
            <span
              aria-hidden
              className="text-xl transition duration-150 ease-out group-open:rotate-180"
            >
              ⌄
            </span>
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-3">
            {others.map((tt) => (
              <TaskButton
                key={tt.id}
                task={tt}
                label={taskName(tt, lang)}
                selected={chosenTaskId === tt.id}
                onClick={() => setTaskId(tt.id)}
              />
            ))}
          </div>
        </details>
      </section>

      {/* The start button only exists once a task is chosen.
          Rendering it disabled the rest of the time cost 96px of a small screen
          and covered the very task tiles the worker is trying to read — and an
          opacity-40 button over a scrolling grid reads as a rendering fault.
          A scan usually auto-selects the task, so in the common path this bar is
          present immediately anyway.

          Sticky above the tab bar; --sticky-bottom is published by MobileShell
          and already accounts for the home indicator. The bar bleeds past the
          shell's padding (-mx-4) and carries a short gradient above it so
          content scrolling underneath separates cleanly. */}
      {chosenTaskId && (
        <div
          className="sticky bottom-[var(--sticky-bottom)] z-10 -mx-4 mt-2 bg-canvas px-4 pb-2 pt-3
                     before:pointer-events-none before:absolute before:inset-x-0 before:-top-6
                     before:h-6 before:bg-gradient-to-t before:from-canvas before:to-transparent"
        >
          <button
            type="button"
            className="btn-primary flex-col gap-1"
            disabled={busy || !!active}
            onClick={() => void begin()}
          >
            <span>▶ {t("startWork")}</span>
            {chosenTask && (
              <span className="text-base font-bold opacity-90">{taskName(chosenTask, lang)}</span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

function TaskButton({
  task,
  label,
  selected,
  highlight,
  onClick,
}: {
  task: { icon: string; color: string };
  label: string;
  selected: boolean;
  highlight?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`btn-sub min-h-24 flex-col gap-2 px-2 ${
        selected
          ? "border-brand-600 bg-brand-50 text-brand-800"
          : highlight
            ? "border-brand-300"
            : ""
      }`}
    >
      <span
        aria-hidden
        className="flex h-11 w-11 items-center justify-center rounded-xl text-2xl"
        style={{ background: `${task.color}1f` }}
      >
        {task.icon}
      </span>
      <span className="text-center text-sm leading-tight">{label}</span>
    </button>
  );
}

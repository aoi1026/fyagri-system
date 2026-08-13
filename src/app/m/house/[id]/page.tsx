"use client";

import { use, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/mobile/AppProvider";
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
  const router = useRouter();

  const house = boot ? houseById(boot, id) : undefined;
  const ctx = useMemo(() => (boot && house ? resolveScan(boot, house) : null), [boot, house]);

  const [lotId, setLotId] = useState<string | null>(null);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!boot || !house || !ctx) {
    return <p className="p-6 text-center text-muted">{t("loading")}</p>;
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
    <div className="flex flex-col gap-5">
      {/* Confirmation card — the worker must be able to see, at a glance, that
          the machine understood which greenhouse they are standing in. */}
      <section
        className="rounded-2xl p-5 text-white shadow-md"
        style={{ background: chosenLot?.crop.color ?? "#16a34a" }}
      >
        <p className="text-sm font-bold opacity-90">
          {house.block.name} · {t("house")}
        </p>
        <p className="text-5xl font-black leading-tight">{house.code}</p>
        {chosenLot ? (
          <p className="mt-2 text-lg font-bold">
            {chosenLot.crop.name}
            <span className="ml-2 text-sm font-semibold opacity-80">{chosenLot.lotCode}</span>
          </p>
        ) : (
          <p className="mt-2 text-sm font-semibold opacity-80">栽培ロットなし</p>
        )}
      </section>

      {active && (
        <div className="rounded-xl bg-amber-500/15 p-4 text-center font-bold text-amber-700">
          {t("workingNow")} — {active.houseCode}
          <button type="button" className="btn-sub mt-3" onClick={() => router.push("/m/work")}>
            {t("inProgress")} →
          </button>
        </div>
      )}

      {ctx.lots.length > 1 && (
        <section>
          <h2 className="label-field">{t("lot")}</h2>
          <div className="grid grid-cols-2 gap-2">
            {ctx.lots.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLotId(l.id)}
                className={`btn-sub flex-col !items-start !px-3 ${
                  chosenLot?.id === l.id ? "!border-brand-600 !bg-brand-50" : ""
                }`}
              >
                <span className="font-black" style={{ color: l.crop.color }}>{l.crop.name}</span>
                <span className="text-xs text-muted">{l.lotCode}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="label-field">{t("selectTask")}</h2>

        {suggested.length > 0 && (
          <div className="mb-3 grid grid-cols-2 gap-2">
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

        <details open={suggested.length === 0}>
          <summary className="cursor-pointer py-2 font-bold text-muted">
            {t("otherTask")} ({others.length})
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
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

      <button
        type="button"
        className="btn-primary sticky bottom-20"
        disabled={!chosenTaskId || busy || !!active}
        onClick={() => void begin()}
      >
        ▶ {t("startWork")}
        {chosenTask && <span className="text-lg font-bold opacity-90">· {taskName(chosenTask, lang)}</span>}
      </button>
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
      className={`btn-sub !h-auto flex-col gap-1 py-3 ${
        selected ? "!border-brand-600 !bg-brand-50" : highlight ? "!border-brand-300" : ""
      }`}
      style={selected ? { borderColor: task.color } : undefined}
    >
      <span className="text-3xl" aria-hidden>{task.icon}</span>
      <span className="text-center text-sm leading-tight">{label}</span>
    </button>
  );
}

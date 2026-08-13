"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/mobile/AppProvider";
import { houseById, taskById } from "@/lib/offline/bootstrap";
import { taskName } from "@/lib/i18n";
import { startWork } from "@/lib/offline/actions";
import { formatDuration } from "@/lib/date";

/**
 * Home. One dominant action (scan), then today's plan as one-tap start buttons.
 *
 * The plan list exists so the app still works when a QR label is muddy, torn
 * off, or the worker is already standing in the right house — but scanning
 * stays the primary path because it is the only one that cannot pick the wrong
 * greenhouse.
 */
export default function MobileHome() {
  const { boot, ready, t, lang, active } = useApp();
  const router = useRouter();

  const greeting = new Date().getHours() < 11 ? t("greetingMorning") : t("greetingDay");
  const todo = (boot?.assignments ?? []).filter((a) => a.status !== "DONE");
  const done = (boot?.assignments ?? []).filter((a) => a.status === "DONE");

  async function quickStart(a: NonNullable<typeof boot>["assignments"][number]) {
    if (!boot) return;
    const house = houseById(boot, a.houseId);
    if (!house) return;
    await startWork({
      houseId: a.houseId,
      houseCode: house.code,
      lotId: a.lotId ?? house.lots[0]?.id ?? null,
      taskTypeId: a.taskTypeId,
      assignmentId: a.id,
      source: "MANUAL",
    });
    router.push("/m/work");
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-lg font-bold text-muted">{greeting}</p>

      {!active && (
        <Link href="/m/scan" className="btn-primary">
          <span className="text-4xl" aria-hidden>📷</span>
          {t("scanToStart")}
        </Link>
      )}

      <section>
        <h2 className="mb-3 text-xl font-black">{t("todaysWork")}</h2>

        {!ready && <p className="text-muted">{t("loading")}</p>}

        {ready && todo.length === 0 && done.length === 0 && (
          <div className="card text-center text-muted">
            <p className="text-4xl" aria-hidden>🌤️</p>
            <p className="mt-2 font-bold">{t("noWorkToday")}</p>
            <p className="mt-1 text-sm">{t("scanToStart")}</p>
          </div>
        )}

        <ul className="flex flex-col gap-3">
          {todo.map((a) => {
            const house = boot ? houseById(boot, a.houseId) : undefined;
            const task = boot ? taskById(boot, a.taskTypeId) : undefined;
            const lot = house?.lots.find((l) => l.id === a.lotId) ?? house?.lots[0];
            const isCurrent = active?.assignmentId === a.id;

            return (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => (isCurrent ? router.push("/m/work") : void quickStart(a))}
                  disabled={!!active && !isCurrent}
                  className="card flex w-full items-center gap-3 text-left disabled:opacity-40"
                >
                  <span
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-3xl"
                    style={{ background: `${task?.color ?? "#16a34a"}1a` }}
                    aria-hidden
                  >
                    {task?.icon ?? "🌱"}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xl font-black">
                      {house?.code ?? "—"}
                      {lot && (
                        <span className="ml-2 text-base font-bold" style={{ color: lot.crop.color }}>
                          {lot.crop.name}
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-base font-bold text-muted">
                      {task ? taskName(task, lang) : ""}
                      {a.plannedMinutes ? ` · ${formatDuration(a.plannedMinutes)}` : ""}
                    </span>
                  </span>

                  <span className={`chip shrink-0 ${isCurrent ? "bg-brand-600 text-white" : "bg-earth-100 text-muted"}`}>
                    {isCurrent ? t("inProgress") : t("planned")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {done.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer py-2 font-bold text-muted">
              {t("done")} ({done.length})
            </summary>
            <ul className="mt-2 flex flex-col gap-2">
              {done.map((a) => {
                const house = boot ? houseById(boot, a.houseId) : undefined;
                const task = boot ? taskById(boot, a.taskTypeId) : undefined;
                return (
                  <li key={a.id} className="card flex items-center gap-3 opacity-60">
                    <span aria-hidden className="text-2xl">✅</span>
                    <span className="font-bold">{house?.code}</span>
                    <span className="text-muted">{task ? taskName(task, lang) : ""}</span>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}

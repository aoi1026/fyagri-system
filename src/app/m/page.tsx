"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/mobile/AppProvider";
import { CropTag } from "@/components/mobile/CropTag";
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
 *
 * Reading order is deliberately: greeting → the one big green thing to do →
 * today's rows. Each row leads with the crop colour as a rail and a tinted task
 * tile, so "which house am I looking for" is answerable before any text is read.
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
    <div className="flex flex-col gap-block">
      <header className="flex flex-col gap-1">
        <p className="text-sm font-bold text-muted">{greeting}</p>
        <h1 className="text-3xl font-black">{t("todaysWork")}</h1>
      </header>

      {!active && (
        <Link href="/m/scan" className="btn-primary">
          <span className="text-4xl" aria-hidden>📷</span>
          {t("scanToStart")}
        </Link>
      )}

      <section className="flex flex-col gap-4">
        {ready && todo.length > 0 && (
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-black">{t("planned")}</h2>
            <span className="chip chip-neutral tabular-nums">{todo.length}</span>
          </div>
        )}

        {/* Skeletons in the shape of the rows they replace, so the list does not
            jump when the cached bootstrap lands a frame later. */}
        {!ready && (
          <ul className="flex flex-col gap-4" aria-hidden>
            {[0, 1, 2].map((i) => (
              <li key={i} className="skeleton-block" />
            ))}
          </ul>
        )}

        {ready && todo.length === 0 && done.length === 0 && (
          <div className="card empty-state">
            <span className="empty-state-icon" aria-hidden>🌤️</span>
            <h3 className="empty-state-title">{t("noWorkToday")}</h3>
            <p className="empty-state-text">{t("scanHouseQr")}</p>
            <Link href="/m/scan" className="btn-primary mt-2">
              <span className="text-4xl" aria-hidden>📷</span>
              {t("scan")}
            </Link>
          </div>
        )}

        {todo.length > 0 && (
          <ul className="flex flex-col gap-4">
            {todo.map((a) => {
              const house = boot ? houseById(boot, a.houseId) : undefined;
              const task = boot ? taskById(boot, a.taskTypeId) : undefined;
              const lot = house?.lots.find((l) => l.id === a.lotId) ?? house?.lots[0];
              const isCurrent = active?.assignmentId === a.id;
              const rail = lot?.crop.color ?? task?.color ?? "#177d47";

              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => (isCurrent ? router.push("/m/work") : void quickStart(a))}
                    disabled={!!active && !isCurrent}
                    className="card relative flex min-h-24 w-full items-center gap-4 overflow-hidden pl-6 text-left transition duration-150 ease-out hover:shadow-raised-hover active:scale-[0.99] disabled:opacity-40 disabled:shadow-raised disabled:active:scale-100"
                  >
                    {/* Crop colour as a rail: the fastest thing on the card to
                        find at arm's length, and it never has to be legible. */}
                    <span
                      aria-hidden
                      className="absolute inset-y-0 left-0 w-2"
                      style={{ background: rail }}
                    />

                    <span
                      className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl"
                      style={{ background: `${task?.color ?? "#177d47"}1f` }}
                      aria-hidden
                    >
                      {task?.icon ?? "🌱"}
                    </span>

                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-xl font-black">{house?.code ?? "—"}</span>
                        {lot && <CropTag name={lot.crop.name} color={lot.crop.color} />}
                      </span>
                      <span className="truncate text-base font-bold text-muted">
                        {task ? taskName(task, lang) : ""}
                        {a.plannedMinutes ? ` · ${formatDuration(a.plannedMinutes)}` : ""}
                      </span>
                    </span>

                    {isCurrent ? (
                      <span className="chip chip-brand shrink-0">
                        <span className="relative flex h-2 w-2" aria-hidden>
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                        </span>
                        {t("inProgress")}
                      </span>
                    ) : (
                      <span aria-hidden className="shrink-0 text-2xl text-faint">›</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {done.length > 0 && (
          <details className="group">
            <summary className="tap-safe flex cursor-pointer list-none items-center justify-between gap-4 rounded-card px-4 font-bold text-muted [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-2">
                <span aria-hidden>✅</span>
                {t("done")}
                <span className="chip chip-neutral tabular-nums">{done.length}</span>
              </span>
              <span
                aria-hidden
                className="text-xl transition duration-150 ease-out group-open:rotate-180"
              >
                ⌄
              </span>
            </summary>

            <ul className="mt-2 flex flex-col gap-2">
              {done.map((a) => {
                const house = boot ? houseById(boot, a.houseId) : undefined;
                const task = boot ? taskById(boot, a.taskTypeId) : undefined;
                return (
                  <li
                    key={a.id}
                    className="surface-flat flex min-h-16 items-center gap-3 rounded-card px-4 py-3"
                  >
                    <span aria-hidden className="text-xl">✅</span>
                    <span className="font-bold">{house?.code}</span>
                    <span className="min-w-0 truncate text-muted">
                      {task ? taskName(task, lang) : ""}
                    </span>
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

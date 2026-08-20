"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/mobile/AppProvider";
import { useToast } from "@/components/mobile/Toast";
import { makeLocalT } from "@/components/mobile/strings";
import { CropTag } from "@/components/mobile/CropTag";
import { HarvestSheet } from "@/components/mobile/HarvestSheet";
import { MaterialSheet } from "@/components/mobile/MaterialSheet";
import { QualitySheet } from "@/components/mobile/QualitySheet";
import { Sheet } from "@/components/mobile/Sheet";
import { useElapsed } from "@/hooks/useElapsed";
import { houseById, taskById } from "@/lib/offline/bootstrap";
import { taskName } from "@/lib/i18n";
import { endWork } from "@/lib/offline/actions";
import { queuePhoto } from "@/lib/offline/photos";
import { patchActive } from "@/lib/offline/session-state";
import { unitLabel } from "@/lib/units";
import { clockJst } from "@/lib/date";

type SheetName = "harvest" | "material" | "quality" | "end" | null;

/**
 * The running-work screen: a large clock, a running harvest total, and the
 * four things a worker might need to record without leaving the row they are
 * standing in. Ending the task is the only destructive action, so it is the
 * only one behind a confirmation.
 *
 * This screen is open for hours, often propped on a cart, so the timer is the
 * whole top of the screen at 72px. The hero ground is deep brand green rather
 * than the crop colour: crop colours are picked for label printing and several
 * of them (#16a34a, #65a30d, #0891b2) sit near 3:1 against white, which is not
 * a surface to put a status line on outdoors. The crop keeps its wayfinding job
 * through the top rail and the tag under the house code.
 *
 * SHORT VIEWPORTS. That 72px hero plus an opaque sticky 終了 bar does not fit
 * under 640px of viewport height. Rotating the phone — which the brief says
 * happens constantly — put the bar at y=173..289 and the timer at y=215..287:
 * the running clock, the entire point of this screen, was completely behind the
 * button that stops it, and only readable after a scroll the screen gave no
 * reason to attempt. At 320x568 the same bar covered all four recording
 * actions, so the screen read as "this screen's job is to stop the timer".
 *
 * Below 640px the hero shrinks (5xl clock, tighter padding) and the end-work bar
 * leaves the sticky layer and sits at the end of the page in normal flow. The
 * timer is then never the thing that gets occluded, and 終了 is one scroll away
 * instead of one mis-tap away — the right trade for the only destructive action
 * on the screen.
 */
export default function WorkPage() {
  const { boot, active, t, lang, online } = useApp();
  const toast = useToast();
  const lt = makeLocalT(lang);
  const router = useRouter();
  const elapsed = useElapsed(active?.startedAt);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [breakMin, setBreakMin] = useState(0);
  const [ending, setEnding] = useState(false);

  if (!active) {
    return (
      <div className="empty-state">
        <span className="empty-state-icon" aria-hidden>🌱</span>
        <h1 className="empty-state-title">{t("noWorkToday")}</h1>
        <p className="empty-state-text">{t("scanHouseQr")}</p>
        <button
          type="button"
          className="btn-primary mt-2"
          onClick={() => router.push("/m/scan")}
        >
          <span className="text-4xl" aria-hidden>📷</span>
          {t("scanToStart")}
        </button>
      </div>
    );
  }

  const house = boot ? houseById(boot, active.houseId) : undefined;
  const task = boot ? taskById(boot, active.taskTypeId) : undefined;
  // No silent fallback to lots[0]. `active.lotId` is null whenever the house had
  // two or more active lots and nothing named one (resolveScan only auto-picks
  // at lots.length === 1), and it also fails to resolve when the lot has left
  // the bootstrap payload because it was closed mid-session. In both cases
  // lots[0] is a DIFFERENT lot — potentially a different crop, which means
  // /api/sync derives the wrong unit and the wrong unitToKg factor from it, the
  // one failure HarvestSheet's fixed-unit design exists to eliminate. When the
  // lot is unknown the harvest tile is withheld and the worker is sent to pick
  // one, rather than being shown a crop name that is a guess.
  const lot =
    house?.lots.find((l) => l.id === active.lotId) ??
    (house?.lots.length === 1 ? house.lots[0] : undefined);
  const netMin = Math.max(0, elapsed.minutes - breakMin);
  const accent = lot?.crop.color ?? task?.color ?? "#177d47";

  async function finish() {
    if (ending) return;
    setEnding(true);
    await endWork({ breakMin });
    router.replace("/m");
  }

  async function addPhoto(file: File) {
    await queuePhoto({
      file,
      kind: task?.category === "HARVEST" ? "HARVEST" : "GROWTH",
      houseId: active!.houseId,
      lotId: active!.lotId,
      sessionClientUuid: active!.clientUuid,
    });
    patchActive({ photoCount: (active!.photoCount ?? 0) + 1 });
    navigator.vibrate?.(40);
    // vibrate is a no-op on iOS and wherever haptics are off; without this the
    // only feedback for "your photo was queued" was a counter chip appearing.
    toast(online ? t("photoAdded") : t("savedOnDevice"));
  }

  return (
    <div className="flex flex-col gap-block">
      {/* Column on a phone; two side-by-side groups (what am I doing / how long)
          below 500px of height, which is what turns a 200px hero into ~110px and
          puts the four record actions back on the first screenful in landscape. */}
      <section
        className="relative overflow-hidden rounded-3xl bg-brand-800 px-6 pt-8 pb-6 text-center text-white shadow-raised
                   [@media(max-height:640px)]:pt-4 [@media(max-height:640px)]:pb-4
                   [@media(max-height:500px)]:flex [@media(max-height:500px)]:items-center
                   [@media(max-height:500px)]:justify-between [@media(max-height:500px)]:gap-6
                   [@media(max-height:500px)]:text-left"
      >
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-2"
          style={{ background: accent }}
        />

        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-center gap-2 [@media(max-height:500px)]:justify-start">
            <span className="text-sm font-bold text-brand-100">
              {house?.block.name} · {house?.code}
            </span>
            {lot && <CropTag name={lot.crop.name} color={lot.crop.color} onDark />}
          </div>

          {/* The page's h1. This screen returned zero headings of any level —
              the app's most-used surface, with nothing for a screen-reader user to
              orient by, and the sheets' h2 titles appearing under no h1 at all. */}
          <h1 className="mt-2 flex items-center justify-center gap-2 text-2xl font-black [@media(max-height:640px)]:text-xl [@media(max-height:500px)]:justify-start">
            <span aria-hidden>{task?.icon}</span>
            {task ? taskName(task, lang) : ""}
          </h1>
        </div>

        <div className="shrink-0 [@media(max-height:500px)]:text-right">
        <p className="mt-6 text-7xl font-black tabular-nums [@media(max-height:640px)]:mt-3 [@media(max-height:640px)]:text-5xl [@media(max-height:500px)]:mt-0">
          {elapsed.label}
        </p>

        <p className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm font-semibold text-brand-100 [@media(max-height:640px)]:mt-2 [@media(max-height:500px)]:justify-end">
          <span className="inline-flex items-center gap-2">
            <span className="relative flex h-2 w-2" aria-hidden>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
            </span>
            {t("startedAt")} {clockJst(new Date(active.startedAt))}
          </span>
          {breakMin > 0 && (
            <span className="tabular-nums">
              ☕ {t("breakTime")} {breakMin}
              {t("minutes")}
            </span>
          )}
        </p>
        </div>
      </section>

      {active.harvestTotal > 0 && lot && (
        <div className="card flex items-center justify-between gap-4 p-5">
          <span className="flex items-center gap-2 text-base font-bold text-muted">
            <span
              aria-hidden
              className="h-3 w-3 rounded-full"
              style={{ background: lot.crop.color }}
            />
            {t("totalToday")}
          </span>
          {/* Ink, not the crop colour: this number is checked against a paper
              tally in full sun, so it takes the highest contrast available. */}
          <span className="text-4xl font-black tabular-nums">
            {active.harvestTotal}
            <span className="ml-1 text-lg font-bold text-muted">
              {unitLabel(lot.crop.primaryUnit)}
            </span>
          </span>
        </div>
      )}

      {/* The harvest tile is missing when the lot is unknown, so say why and
          offer the picker that already exists on the house screen. Silence here
          would read as "this app cannot record harvest", and a guess would read
          as the wrong crop. */}
      {!lot && (
        <div className="flex flex-col gap-3 rounded-card border border-amber-300 bg-amber-50 p-4">
          <p className="flex items-center gap-2 font-bold text-amber-700">
            <span aria-hidden className="text-xl">🌱</span>
            {lt("pickLotFirst")}
          </p>
          <button
            type="button"
            className="btn-sub"
            onClick={() => router.push(`/m/house/${active!.houseId}`)}
          >
            {lt("pickLotAction")} →
          </button>
        </div>
      )}

      {/* Four distinct targets. Each carries its own tint so it is identified by
          shape and colour before the label is read: brand = the positive record,
          earth = the neutral one, amber = chemicals (they carry PHI rules), and
          berry = a quality problem, matching the system's colour semantics. */}
      <div className="grid grid-cols-2 gap-4">
        {lot && (
          <button
            type="button"
            className="card flex min-h-28 flex-col items-center justify-center gap-2 text-center transition duration-150 ease-out hover:shadow-raised-hover active:scale-[0.98]"
            onClick={() => setSheet("harvest")}
          >
            <span
              aria-hidden
              className="flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-200 bg-brand-50 text-3xl"
            >
              🧺
            </span>
            <span className="text-base font-bold leading-tight">{t("harvestQty")}</span>
          </button>
        )}

        <label className="card focus-ring-within relative flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 text-center transition duration-150 ease-out hover:shadow-raised-hover active:scale-[0.98]">
          <span
            aria-hidden
            className="flex h-14 w-14 items-center justify-center rounded-2xl border border-earth-200 bg-earth-100 text-3xl"
          >
            📸
          </span>
          <span className="text-base font-bold leading-tight">{t("takePhoto")}</span>
          {active.photoCount > 0 && (
            <span className="chip chip-brand absolute top-2 right-2 tabular-nums">
              ✓ {active.photoCount}
            </span>
          )}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void addPhoto(f);
              e.target.value = "";
            }}
          />
        </label>

        <button
          type="button"
          className="card flex min-h-28 flex-col items-center justify-center gap-2 text-center transition duration-150 ease-out hover:shadow-raised-hover active:scale-[0.98]"
          onClick={() => setSheet("material")}
        >
          <span
            aria-hidden
            className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 text-3xl"
          >
            🧪
          </span>
          <span className="text-base font-bold leading-tight">{t("materials")}</span>
        </button>

        <button
          type="button"
          className="card flex min-h-28 flex-col items-center justify-center gap-2 text-center transition duration-150 ease-out hover:shadow-raised-hover active:scale-[0.98]"
          onClick={() => setSheet("quality")}
        >
          <span
            aria-hidden
            className="flex h-14 w-14 items-center justify-center rounded-2xl border border-berry-200 bg-berry-50 text-3xl"
          >
            🔍
          </span>
          <span className="text-base font-bold leading-tight">{t("reportQuality")}</span>
        </button>
      </div>

      <button type="button" className="btn-sub" onClick={() => setBreakMin((b) => b + 15)}>
        ☕ {t("addBreak")} +15{t("minutes")}
      </button>

      {/* Sticky above the tab bar — --sticky-bottom is published by MobileShell
          and already accounts for the home indicator. Opaque bar with a short
          gradient above it, so quick actions scrolling underneath separate
          cleanly instead of colliding with the end-work button.
          Below 640px of viewport height it drops out of the sticky layer
          entirely: there it was not floating above the content, it was covering
          the timer and the four record actions. See the SHORT VIEWPORTS note. */}
      <div
        className="sticky bottom-[var(--sticky-bottom)] z-10 -mx-4 mt-2 bg-canvas px-4 pb-2 pt-3
                   before:pointer-events-none before:absolute before:inset-x-0 before:-top-6
                   before:h-6 before:bg-gradient-to-t before:from-canvas before:to-transparent
                   [@media(max-height:640px)]:static [@media(max-height:640px)]:before:hidden"
      >
        <button type="button" className="btn-danger" onClick={() => setSheet("end")}>
          ■ {t("endWork")}
        </button>
      </div>

      {lot && (
        <HarvestSheet
          open={sheet === "harvest"}
          onClose={() => setSheet(null)}
          lotId={lot.id}
          cropName={lot.crop.name}
          unit={lot.crop.primaryUnit}
          color={lot.crop.color}
        />
      )}

      <MaterialSheet
        open={sheet === "material"}
        onClose={() => setSheet(null)}
        houseId={active.houseId}
        lotId={active.lotId}
      />

      <QualitySheet
        open={sheet === "quality"}
        onClose={() => setSheet(null)}
        houseId={active.houseId}
        lotId={active.lotId}
      />

      <Sheet
        open={sheet === "end"}
        title={t("confirmEnd")}
        onClose={() => setSheet(null)}
        footer={
          // Stacked on a phone; side by side once the viewport is short. At
          // 844x390 the stacked pair took 205px of a 359px panel and left a
          // 60px window over a 221px summary — the worker could see the house
          // and half the task, while 作業時間, 休憩 and 収穫 were all hidden and
          // the ✓終了 button was fully exposed one tap away. Confirming numbers
          // you cannot see is the one thing this sheet exists to prevent.
          // row-reverse keeps 終了 under the thumb on the right.
          <div className="flex flex-col gap-3 [@media(max-height:500px)]:flex-row-reverse [@media(max-height:500px)]:gap-4">
            <button
              type="button"
              className="btn-danger [@media(max-height:500px)]:flex-1"
              disabled={ending}
              onClick={() => void finish()}
            >
              {ending ? t("loading") : `✓ ${t("endWork")}`}
            </button>
            <button
              type="button"
              className="btn-sub [@media(max-height:500px)]:flex-1"
              onClick={() => setSheet(null)}
            >
              {t("cancel")}
            </button>
          </div>
        }
      >
        {/* Show the worker exactly what is about to be filed. A wrong number
            is far cheaper to fix here than in next month's payroll review. */}
        <dl className="card flex flex-col divide-y divide-line [@media(max-height:500px)]:p-3">
          <Row label={t("house")} value={`${house?.code ?? ""} ${lot ? `· ${lot.crop.name}` : ""}`} />
          <Row label={t("task")} value={task ? taskName(task, lang) : ""} />
          <Row label={t("workedTime")} value={`${netMin} ${t("minutes")}`} />
          {breakMin > 0 && <Row label={t("breakTime")} value={`${breakMin} ${t("minutes")}`} />}
          {active.harvestTotal > 0 && lot && (
            <Row
              label={t("harvest")}
              value={`${active.harvestTotal} ${unitLabel(lot.crop.primaryUnit)}`}
            />
          )}
        </dl>
      </Sheet>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0 [@media(max-height:500px)]:py-1.5">
      <dt className="text-sm font-bold text-muted">{label}</dt>
      <dd className="text-lg font-black tabular-nums [@media(max-height:500px)]:text-base">
        {value}
      </dd>
    </div>
  );
}

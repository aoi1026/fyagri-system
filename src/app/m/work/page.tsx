"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/mobile/AppProvider";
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
 */
export default function WorkPage() {
  const { boot, active, t, lang } = useApp();
  const router = useRouter();
  const elapsed = useElapsed(active?.startedAt);
  const [sheet, setSheet] = useState<SheetName>(null);
  const [breakMin, setBreakMin] = useState(0);
  const [ending, setEnding] = useState(false);

  if (!active) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <span className="text-6xl" aria-hidden>🌱</span>
        <p className="text-lg font-bold text-muted">{t("noWorkToday")}</p>
        <button type="button" className="btn-primary" onClick={() => router.push("/m/scan")}>
          📷 {t("scanToStart")}
        </button>
      </div>
    );
  }

  const house = boot ? houseById(boot, active.houseId) : undefined;
  const task = boot ? taskById(boot, active.taskTypeId) : undefined;
  const lot = house?.lots.find((l) => l.id === active.lotId) ?? house?.lots[0];
  const netMin = Math.max(0, elapsed.minutes - breakMin);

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
  }

  return (
    <div className="flex flex-col gap-4">
      <section
        className="rounded-2xl p-5 text-center text-white shadow-md"
        style={{ background: lot?.crop.color ?? task?.color ?? "#15803d" }}
      >
        <p className="text-sm font-bold opacity-90">
          {house?.block.name} · {house?.code}
          {lot && ` · ${lot.crop.name}`}
        </p>
        <p className="mt-1 text-2xl font-black">
          {task?.icon} {task ? taskName(task, lang) : ""}
        </p>
        <p className="mt-3 text-7xl font-black tabular-nums leading-none">{elapsed.label}</p>
        <p className="mt-2 text-sm font-semibold opacity-90">
          {t("startedAt")} {clockJst(new Date(active.startedAt))}
          {breakMin > 0 && ` · ${t("breakTime")} ${breakMin}${t("minutes")}`}
        </p>
      </section>

      {active.harvestTotal > 0 && lot && (
        <div className="card flex items-center justify-between">
          <span className="font-bold text-muted">{t("totalToday")}</span>
          <span className="text-3xl font-black tabular-nums" style={{ color: lot.crop.color }}>
            {active.harvestTotal} <span className="text-lg">{unitLabel(lot.crop.primaryUnit)}</span>
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        {lot && (
          <button
            type="button"
            className="btn-sub !h-auto flex-col gap-1 py-5"
            onClick={() => setSheet("harvest")}
          >
            <span className="text-4xl" aria-hidden>🧺</span>
            {t("harvestQty")}
          </button>
        )}

        <label className="btn-sub !h-auto cursor-pointer flex-col gap-1 py-5">
          <span className="text-4xl" aria-hidden>📸</span>
          {t("takePhoto")}
          {active.photoCount > 0 && <span className="text-xs text-brand-700">✓ {active.photoCount}</span>}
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
          className="btn-sub !h-auto flex-col gap-1 py-5"
          onClick={() => setSheet("material")}
        >
          <span className="text-4xl" aria-hidden>🧪</span>
          {t("materials")}
        </button>

        <button
          type="button"
          className="btn-sub !h-auto flex-col gap-1 py-5"
          onClick={() => setSheet("quality")}
        >
          <span className="text-4xl" aria-hidden>🔍</span>
          {t("reportQuality")}
        </button>
      </div>

      <button
        type="button"
        className="btn-sub"
        onClick={() => setBreakMin((b) => b + 15)}
      >
        ☕ {t("addBreak")} +15{t("minutes")}
      </button>

      <button type="button" className="btn-danger sticky bottom-20" onClick={() => setSheet("end")}>
        ■ {t("endWork")}
      </button>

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

      <Sheet open={sheet === "end"} title={t("confirmEnd")} onClose={() => setSheet(null)}>
        <div className="flex flex-col gap-4">
          {/* Show the worker exactly what is about to be filed. A wrong number
              is far cheaper to fix here than in next month's payroll review. */}
          <dl className="card flex flex-col gap-2">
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

          <button type="button" className="btn-danger" disabled={ending} onClick={() => void finish()}>
            {ending ? t("loading") : `✓ ${t("endWork")}`}
          </button>
          <button type="button" className="btn-sub" onClick={() => setSheet(null)}>
            {t("cancel")}
          </button>
        </div>
      </Sheet>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-sm font-bold text-muted">{label}</dt>
      <dd className="text-lg font-black">{value}</dd>
    </div>
  );
}

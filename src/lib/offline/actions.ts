"use client";

import { enqueue } from "./outbox";
import { deviceId, newUuid } from "./store";
import { getActive, patchActive, setActive, type ActiveSession } from "./session-state";

/**
 * Field actions. Every one of these is write-to-device-then-queue: the UI can
 * report success the instant IndexedDB accepts the row, because from the farm's
 * point of view the record now exists and will arrive. Nothing here awaits the
 * network, so the app behaves identically with five bars or none.
 */

/** Best-effort location. Never blocks the worker — 3s and we move on. */
async function coords(): Promise<{ lat: number | null; lng: number | null }> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return { lat: null, lng: null };
  }
  return new Promise((resolve) => {
    const done = (v: { lat: number | null; lng: number | null }) => resolve(v);
    const timer = setTimeout(() => done({ lat: null, lng: null }), 3000);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(timer);
        done({ lat: p.coords.latitude, lng: p.coords.longitude });
      },
      () => {
        clearTimeout(timer);
        done({ lat: null, lng: null });
      },
      { enableHighAccuracy: false, timeout: 3000, maximumAge: 60_000 },
    );
  });
}

export type StartWorkInput = {
  houseId: string;
  houseCode: string;
  lotId: string | null;
  taskTypeId: string;
  assignmentId?: string | null;
  source?: "QR" | "MANUAL";
};

export async function startWork(input: StartWorkInput): Promise<ActiveSession> {
  const clientUuid = newUuid();
  const startedAt = new Date().toISOString();

  const session: ActiveSession = {
    clientUuid,
    houseId: input.houseId,
    houseCode: input.houseCode,
    lotId: input.lotId,
    taskTypeId: input.taskTypeId,
    assignmentId: input.assignmentId ?? null,
    startedAt,
    breakMin: 0,
    harvestTotal: 0,
    photoCount: 0,
  };
  setActive(session);

  const { lat, lng } = await coords();
  await enqueue({
    kind: "START_WORK",
    clientUuid,
    houseId: input.houseId,
    lotId: input.lotId,
    taskTypeId: input.taskTypeId,
    assignmentId: input.assignmentId ?? null,
    startedAt,
    source: input.source ?? "QR",
    deviceId: deviceId(),
    lat,
    lng,
  });

  return session;
}

export async function endWork(opts: { breakMin?: number; note?: string | null } = {}) {
  const active = getActive();
  if (!active) return;

  await enqueue({
    kind: "END_WORK",
    // Its own outbox key. Reusing the session's uuid here would overwrite a
    // START_WORK row that has not been sent yet — the outbox is keyed on
    // clientUuid — and destroy the entire session.
    clientUuid: newUuid(),
    sessionClientUuid: active.clientUuid,
    endedAt: new Date().toISOString(),
    breakMin: opts.breakMin ?? active.breakMin ?? 0,
    note: opts.note ?? null,
  });

  setActive(null);
}

/** Abandon a session that was started by mistake, before it means anything. */
export function discardWork() {
  setActive(null);
}

export async function recordHarvest(input: {
  lotId: string;
  quantity: number;
  grade?: "A" | "B" | "C" | "OUT";
  containers?: number | null;
  note?: string | null;
}) {
  const active = getActive();
  if (!active) throw new Error("no active session");

  await enqueue({
    kind: "HARVEST",
    clientUuid: newUuid(),
    sessionClientUuid: active.clientUuid,
    houseId: active.houseId,
    lotId: input.lotId,
    quantity: input.quantity,
    grade: input.grade ?? "A",
    containers: input.containers ?? null,
    harvestedAt: new Date().toISOString(),
    note: input.note ?? null,
  });

  // Keep the on-screen running total truthful even while the queue is backed up.
  patchActive({ harvestTotal: (active.harvestTotal ?? 0) + input.quantity });
}

export async function recordMaterial(input: {
  materialId: string;
  amount: number;
  dilution?: number | null;
  areaM2?: number | null;
  weather?: string | null;
  ppe?: string | null;
  note?: string | null;
  houseId?: string;
  lotId?: string | null;
  taskTypeId?: string | null;
}) {
  const active = getActive();
  const houseId = input.houseId ?? active?.houseId;
  if (!houseId) throw new Error("house required");

  await enqueue({
    kind: "MATERIAL",
    clientUuid: newUuid(),
    sessionClientUuid: active?.clientUuid ?? null,
    materialId: input.materialId,
    houseId,
    lotId: input.lotId ?? active?.lotId ?? null,
    taskTypeId: input.taskTypeId ?? active?.taskTypeId ?? null,
    amount: input.amount,
    dilution: input.dilution ?? null,
    areaM2: input.areaM2 ?? null,
    appliedAt: new Date().toISOString(),
    weather: input.weather ?? null,
    ppe: input.ppe ?? null,
    note: input.note ?? null,
  });
}

export async function recordQuality(input: {
  houseId: string;
  lotId?: string | null;
  category: string;
  severity?: "LOW" | "MEDIUM" | "HIGH";
  description: string;
  affectedQty?: number | null;
}): Promise<string> {
  const active = getActive();
  const clientUuid = newUuid();

  await enqueue({
    kind: "QUALITY",
    clientUuid,
    sessionClientUuid: active?.clientUuid ?? null,
    houseId: input.houseId,
    lotId: input.lotId ?? null,
    category: input.category,
    severity: input.severity ?? "MEDIUM",
    description: input.description,
    affectedQty: input.affectedQty ?? null,
    occurredAt: new Date().toISOString(),
  });

  // Returned so a photo can be attached to this issue by client uuid.
  return clientUuid;
}

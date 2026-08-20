"use client";

import type { Lang, MaterialType, Role, TaskCategory, Unit } from "@prisma/client";
import { cachedFetch, getRef } from "./store";

/** Shape of /api/ref/bootstrap, mirrored for the client cache. */
export type Bootstrap = {
  worker: {
    id: string;
    name: string;
    displayName: string | null;
    lang: Lang;
    role: Role;
    employeeCode: string;
  } | null;
  crops: {
    id: string; name: string; color: string;
    primaryUnit: Unit; unitToKg: number; standardRatePerHour: number | null;
  }[];
  taskTypes: {
    id: string; code: string; name: string;
    nameEn: string | null; nameVi: string | null; nameId: string | null; nameZh: string | null;
    category: TaskCategory; icon: string; color: string;
    requiresHarvest: boolean; requiresMaterial: boolean; requiresPhoto: boolean;
  }[];
  houses: {
    id: string; code: string; name: string; qrToken: string; areaM2: number | null;
    block: { code: string; name: string };
    lots: {
      id: string; lotCode: string; status: string; plantedOn: string | null;
      crop: { id: string; name: string; color: string; primaryUnit: Unit };
    }[];
  }[];
  materials: {
    id: string; code: string; name: string; type: MaterialType; unit: Unit;
    standardDilution: number | null; preHarvestDays: number | null;
  }[];
  assignments: {
    id: string; houseId: string; lotId: string | null; taskTypeId: string;
    plannedMinutes: number | null; plannedQuantity: number | null;
    status: string; note: string | null;
  }[];
  openSessions: {
    id: string; clientUuid: string; houseId: string; lotId: string | null;
    taskTypeId: string; startedAt: string;
  }[];
  /**
   * Optional: served as the `x-generated-at` response header rather than in the
   * body, so the body's ETag only changes when the data does. Older cached
   * payloads may still carry it.
   */
  generatedAt?: string;
};

const KEY = "bootstrap";

/** Network-first, cache-fallback. Never throws — an offline app still boots. */
export async function loadBootstrap(): Promise<Bootstrap | null> {
  return cachedFetch<Bootstrap>("/api/ref/bootstrap", KEY);
}

/** Cache only — for instant first paint before the network call resolves. */
export async function cachedBootstrap(): Promise<Bootstrap | null> {
  return getRef<Bootstrap>(KEY, Number.MAX_SAFE_INTEGER);
}

// --- lookups ----------------------------------------------------------------

export type HouseRef = Bootstrap["houses"][number];
export type TaskRef = Bootstrap["taskTypes"][number];

export function houseByToken(b: Bootstrap, token: string): HouseRef | undefined {
  return b.houses.find((h) => h.qrToken === token);
}

export function houseById(b: Bootstrap, id: string): HouseRef | undefined {
  return b.houses.find((h) => h.id === id);
}

export function taskById(b: Bootstrap, id: string): TaskRef | undefined {
  return b.taskTypes.find((t) => t.id === id);
}

/**
 * The auto-detection the brief asked for: one scan should decide block, house,
 * lot, crop and — where possible — the task, so the worker taps once.
 *
 * Precedence: today's plan for this worker at this house wins, because it is
 * the most specific statement of intent available. With no plan we fall back to
 * the house's only active lot, and let the worker pick the task.
 */
export function resolveScan(b: Bootstrap, house: HouseRef) {
  const assignments = b.assignments.filter((a) => a.houseId === house.id && a.status !== "DONE");
  const lots = house.lots;

  const primary = assignments[0];
  const lot =
    (primary?.lotId && lots.find((l) => l.id === primary.lotId)) ||
    (lots.length === 1 ? lots[0] : undefined);

  return {
    house,
    lot,
    lots,
    assignments,
    /** Exactly one planned task → skip task selection entirely. */
    autoTask: assignments.length === 1 ? taskById(b, assignments[0].taskTypeId) : undefined,
    autoAssignmentId: assignments.length === 1 ? assignments[0].id : undefined,
  };
}

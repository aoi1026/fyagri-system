import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { workDate } from "@/lib/date";
import { sendJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Everything the phone needs to operate with no network at all.
 *
 * The worker app is useless offline if it can only remember what you typed —
 * it also has to *resolve a scanned QR into a house, lot, crop and task list*
 * without asking the server. So the whole reference set ships in one payload
 * (~300 houses ≈ 120 KB of JSON) and is cached in IndexedDB. Refreshed on every
 * app open; stale data is still served when the network is gone.
 */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const today = workDate();

  const [worker, crops, taskTypes, houses, materials, assignments, openSessions] =
    await Promise.all([
      db.worker.findUnique({
        where: { id: session.sub },
        select: { id: true, name: true, displayName: true, lang: true, role: true, employeeCode: true },
      }),
      db.crop.findMany({
        where: { active: true },
        select: {
          id: true, name: true, color: true, primaryUnit: true,
          unitToKg: true, standardRatePerHour: true,
        },
      }),
      db.taskType.findMany({
        where: { active: true },
        orderBy: [{ sortOrder: "asc" }],
        select: {
          id: true, code: true, name: true, nameEn: true, nameVi: true, nameId: true, nameZh: true,
          category: true, icon: true, color: true,
          requiresHarvest: true, requiresMaterial: true, requiresPhoto: true,
        },
      }),
      db.house.findMany({
        where: { active: true },
        orderBy: [{ sortOrder: "asc" }],
        select: {
          id: true, code: true, name: true, qrToken: true, areaM2: true,
          block: { select: { code: true, name: true } },
          lots: {
            where: { status: { in: ["GROWING", "HARVESTING"] } },
            select: {
              id: true, lotCode: true, status: true, plantedOn: true,
              crop: { select: { id: true, name: true, color: true, primaryUnit: true } },
            },
          },
        },
      }),
      db.material.findMany({
        where: { active: true },
        orderBy: [{ type: "asc" }, { name: "asc" }],
        select: {
          id: true, code: true, name: true, type: true, unit: true,
          standardDilution: true, preHarvestDays: true,
        },
      }),
      db.workAssignment.findMany({
        where: { workDate: today, workerId: session.sub },
        orderBy: { sortOrder: "asc" },
        select: {
          id: true, houseId: true, lotId: true, taskTypeId: true,
          plannedMinutes: true, plannedQuantity: true, status: true, note: true,
        },
      }),
      // Sessions left open — e.g. the phone died mid-task. The app offers to
      // resume or close these rather than silently starting a second one.
      db.workSession.findMany({
        where: { workerId: session.sub, status: "ACTIVE" },
        select: {
          id: true, clientUuid: true, houseId: true, lotId: true,
          taskTypeId: true, startedAt: true,
        },
      }),
    ]);

  // `no-cache` (revalidate every time), NOT `no-store` (never keep it at all).
  // The payload is ~130 KB of master data that changes about once a month, and
  // `no-store` made it impossible for a phone to ever ask "has this changed?" —
  // so every app open re-downloaded the house list in full to learn nothing.
  // With a validator the same question costs a few hundred bytes.
  //
  // The per-worker parts (assignments, openSessions) are ~1% of the bytes and DO
  // change during the day; they are inside the hashed body, so a 304 is only
  // ever returned when nothing at all changed. Vary on cookie so two workers
  // sharing a handset can never be served each other's plan out of the cache.
  //
  // `generatedAt` moved to a header on purpose: in the body it changed on every
  // request and would have defeated the validator single-handedly.
  return sendJson(
    req,
    { worker, crops, taskTypes, houses, materials, assignments, openSessions },
    {
      etag: true,
      headers: {
        "cache-control": "private, no-cache, must-revalidate",
        vary: "cookie",
        "x-generated-at": new Date().toISOString(),
      },
    },
  );
}

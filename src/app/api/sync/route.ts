import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { workDate } from "@/lib/date";
import { toKg } from "@/lib/units";
import { phiWarnings } from "@/lib/metrics";
import { SyncRequest, type OpResult, type SyncOp, type SyncResponse } from "@/lib/sync-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Batch sync endpoint for the offline outbox.
 *
 * Contract:
 *  - Ops are applied **in array order**; later ops may reference earlier ones by
 *    clientUuid (END_WORK → its session, HARVEST → its session).
 *  - Every op is **idempotent**, keyed on the unique `clientUuid` column. A
 *    replayed batch returns `ok` without writing anything twice.
 *  - One failing op never aborts the batch. Each gets its own result so the
 *    device can drop what succeeded and retry only what did not — otherwise a
 *    single poisoned record would wedge a phone's queue forever.
 *  - `workerId` always comes from the session cookie, never from the payload.
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = SyncRequest.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid payload", detail: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const workerId = session.sub;
  const { deviceId, ops } = parsed.data;
  const results: OpResult[] = [];

  /** clientUuid → server session, for references inside this same batch. */
  const sessionIds = new Map<string, { id: string; lotId: string | null }>();

  // Scoped to the caller, for the same reason workerId itself comes from the
  // cookie: a session reference is just a string in a payload, and one worker's
  // records must never be able to attach themselves to another's session.
  const resolveSession = async (clientUuid: string | null | undefined) => {
    if (!clientUuid) return null;
    const cached = sessionIds.get(clientUuid);
    if (cached) return cached;
    const row = await db.workSession.findFirst({
      where: { clientUuid, workerId },
      select: { id: true, lotId: true },
    });
    if (row) sessionIds.set(clientUuid, row);
    return row ?? null;
  };

  for (const op of ops) {
    try {
      const r = await applyOp(op, { workerId, deviceId, resolveSession, sessionIds });
      results.push(r);
    } catch (err) {
      results.push({
        clientUuid: op.clientUuid,
        kind: op.kind,
        status: "failed",
        error: err instanceof Error ? err.message : "unknown error",
      });
    }
  }

  const res: SyncResponse = { results, serverTime: new Date().toISOString() };
  return NextResponse.json(res);
}

type ResolvedSession = { id: string; lotId: string | null };

type Ctx = {
  workerId: string;
  deviceId?: string;
  resolveSession: (u: string | null | undefined) => Promise<ResolvedSession | null>;
  sessionIds: Map<string, ResolvedSession>;
};

/**
 * A child op (harvest / material / quality) that names a session we cannot find
 * must NOT be applied unlinked.
 *
 * The reference is what ties a quantity to the minutes that produced it. Writing
 * the row with `workSessionId: null` and reporting `ok` makes the device drop
 * the op, and nothing ever backfills the link — the quantity then counts towards
 * the crop's total while its minutes do not, permanently inflating that crop's
 * 収穫効率, and the worker's 収穫 column reads "—" for a two-hour picking task.
 * Reporting `failed` instead keeps the op on the device, exactly as END_WORK
 * already does, so it retries once its START_WORK lands.
 */
function unresolvedSession(op: SyncOp): OpResult {
  return {
    clientUuid: op.clientUuid,
    kind: op.kind,
    status: "failed",
    error: "session not found — start op not yet applied",
  };
}

async function applyOp(op: SyncOp, ctx: Ctx): Promise<OpResult> {
  const { workerId, deviceId } = ctx;

  switch (op.kind) {
    case "START_WORK": {
      const startedAt = new Date(op.startedAt);
      // How long this record sat on the device before reaching us. Surfacing it
      // lets managers see which houses actually have dead signal.
      const syncLagSec = Math.max(0, Math.round((Date.now() - startedAt.getTime()) / 1000));

      const row = await db.workSession.upsert({
        where: { clientUuid: op.clientUuid },
        update: {}, // replay → no-op
        create: {
          clientUuid: op.clientUuid,
          workerId,
          houseId: op.houseId,
          lotId: op.lotId ?? null,
          taskTypeId: op.taskTypeId,
          assignmentId: op.assignmentId ?? null,
          workDate: workDate(startedAt),
          startedAt,
          status: "ACTIVE",
          source: op.source,
          deviceId: op.deviceId ?? deviceId ?? null,
          lat: op.lat ?? null,
          lng: op.lng ?? null,
          syncLagSec,
        },
        select: { id: true, lotId: true },
      });
      ctx.sessionIds.set(op.clientUuid, row);

      if (op.assignmentId) {
        await db.workAssignment.updateMany({
          where: { id: op.assignmentId, status: "PLANNED" },
          data: { status: "IN_PROGRESS" },
        });
      }

      // Advise (never block) if the lot is inside a pesticide PHI window.
      const warnings: string[] = [];
      if (row.lotId) {
        for (const w of await phiWarnings(row.lotId, startedAt)) {
          warnings.push(
            `${w.materialName}: 収穫前日数${w.preHarvestDays}日 — あと${w.daysRemaining}日`,
          );
        }
      }

      return {
        clientUuid: op.clientUuid,
        kind: op.kind,
        status: "ok",
        serverId: row.id,
        ...(warnings.length ? { warnings } : {}),
      };
    }

    case "END_WORK": {
      // END_WORK now carries its own clientUuid and names its session in
      // `sessionClientUuid`. Ops queued by an older build put the session's uuid
      // in `clientUuid` and have no `sessionClientUuid`, so fall back to it —
      // those rows may still be sitting on a handset that has not been opened.
      const sessionUuid = op.sessionClientUuid ?? op.clientUuid;
      const existing = await db.workSession.findFirst({
        // Scoped to the caller — see `resolveSession`.
        where: { clientUuid: sessionUuid, workerId },
        select: { id: true, startedAt: true, status: true, assignmentId: true },
      });
      if (!existing) {
        // The START_WORK op is presumably still queued behind a failure. Report
        // failure so the device keeps this op and retries after the start lands.
        return unresolvedSession(op);
      }

      const endedAt = new Date(op.endedAt);
      const gross = Math.max(
        0,
        Math.round((endedAt.getTime() - existing.startedAt.getTime()) / 60000),
      );
      const durationMin = Math.max(0, gross - op.breakMin);

      await db.workSession.update({
        where: { id: existing.id },
        data: {
          endedAt,
          breakMin: op.breakMin,
          durationMin,
          status: "COMPLETED",
          note: op.note ?? undefined,
        },
      });

      if (existing.assignmentId) {
        await db.workAssignment.update({
          where: { id: existing.assignmentId },
          data: { status: "DONE" },
        });
      }

      return { clientUuid: op.clientUuid, kind: op.kind, status: "ok", serverId: existing.id };
    }

    case "HARVEST": {
      // The counting unit and kg factor belong to the crop, not the phone, so
      // the device never sends them — one source of truth for conversions.
      const lot = await db.cultivationLot.findUnique({
        where: { id: op.lotId },
        select: { id: true, crop: { select: { primaryUnit: true, unitToKg: true } } },
      });
      if (!lot) throw new Error(`unknown lot ${op.lotId}`);

      const session = await ctx.resolveSession(op.sessionClientUuid);
      if (op.sessionClientUuid && !session) return unresolvedSession(op);

      // A harvest session with no lot is not meaningful data for a traceability
      // system, and it breaks every rate: the minutes reach the crop through
      // `work_sessions.lotId` (an inner join) while the quantity reaches it
      // through `harvest_records.lotId`, so a lotless session contributes
      // harvest with no time behind it and overstates that crop's 収穫効率.
      // START_WORK is allowed to omit the lot — the worker may pick the bed
      // after starting — so adopt the lot the harvest itself names.
      if (session && session.lotId == null) {
        await db.workSession.updateMany({
          where: { id: session.id, lotId: null },
          data: { lotId: op.lotId },
        });
        session.lotId = op.lotId;
      }

      const harvestedAt = new Date(op.harvestedAt);
      const row = await db.harvestRecord.upsert({
        where: { clientUuid: op.clientUuid },
        update: {},
        create: {
          clientUuid: op.clientUuid,
          workSessionId: session?.id ?? null,
          workerId,
          houseId: op.houseId,
          lotId: op.lotId,
          workDate: workDate(harvestedAt),
          harvestedAt,
          quantity: op.quantity,
          unit: lot.crop.primaryUnit,
          quantityKg: toKg(op.quantity, lot.crop.unitToKg),
          grade: op.grade,
          containers: op.containers ?? null,
          note: op.note ?? null,
        },
        select: { id: true },
      });

      return { clientUuid: op.clientUuid, kind: op.kind, status: "ok", serverId: row.id };
    }

    case "MATERIAL": {
      const material = await db.material.findUnique({
        where: { id: op.materialId },
        select: { id: true, unit: true },
      });
      if (!material) throw new Error(`unknown material ${op.materialId}`);

      const session = await ctx.resolveSession(op.sessionClientUuid);
      if (op.sessionClientUuid && !session) return unresolvedSession(op);

      const appliedAt = new Date(op.appliedAt);

      // Unlike the other ops this one has a side effect — it draws down stock —
      // so a plain upsert is not safe: a replayed batch would decrement twice.
      // Create and decrement together in one transaction, and treat a unique
      // violation on clientUuid as "already applied" rather than an error.
      const already = await db.materialUsage.findUnique({
        where: { clientUuid: op.clientUuid },
        select: { id: true },
      });
      if (already) {
        return { clientUuid: op.clientUuid, kind: op.kind, status: "ok", serverId: already.id };
      }

      let usageId: string;
      try {
        const [usage] = await db.$transaction([
          db.materialUsage.create({
            data: {
              clientUuid: op.clientUuid,
              workSessionId: session?.id ?? null,
              materialId: op.materialId,
              workerId,
              houseId: op.houseId,
              lotId: op.lotId ?? null,
              taskTypeId: op.taskTypeId ?? null,
              workDate: workDate(appliedAt),
              appliedAt,
              amount: op.amount,
              unit: material.unit,
              dilution: op.dilution ?? null,
              areaM2: op.areaM2 ?? null,
              weather: op.weather ?? null,
              ppe: op.ppe ?? null,
              note: op.note ?? null,
            },
            select: { id: true },
          }),
          // Theoretical stock. The monthly 棚卸 reconciles it against a physical count.
          db.material.update({
            where: { id: op.materialId },
            data: { stockQty: { decrement: op.amount } },
          }),
        ]);
        usageId = usage.id;
      } catch (err) {
        // Concurrent duplicate of the same op — the transaction rolled back, so
        // stock was not touched. Report the winner's row.
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          const winner = await db.materialUsage.findUnique({
            where: { clientUuid: op.clientUuid },
            select: { id: true },
          });
          if (winner) {
            return { clientUuid: op.clientUuid, kind: op.kind, status: "ok", serverId: winner.id };
          }
        }
        throw err;
      }

      return { clientUuid: op.clientUuid, kind: op.kind, status: "ok", serverId: usageId };
    }

    case "QUALITY": {
      const session = await ctx.resolveSession(op.sessionClientUuid);
      if (op.sessionClientUuid && !session) return unresolvedSession(op);

      const occurredAt = new Date(op.occurredAt);
      const row = await db.qualityIssue.upsert({
        where: { clientUuid: op.clientUuid },
        update: {},
        create: {
          clientUuid: op.clientUuid,
          houseId: op.houseId,
          lotId: op.lotId ?? null,
          workSessionId: session?.id ?? null,
          reportedById: workerId,
          workDate: workDate(occurredAt),
          occurredAt,
          category: op.category,
          severity: op.severity,
          description: op.description,
          affectedQty: op.affectedQty ?? null,
          status: "OPEN",
        },
        select: { id: true },
      });

      return { clientUuid: op.clientUuid, kind: op.kind, status: "ok", serverId: row.id };
    }
  }
}

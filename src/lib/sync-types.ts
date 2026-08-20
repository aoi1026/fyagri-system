import { z } from "zod";

/**
 * Wire contract for offline sync. Shared verbatim by the phone's outbox and the
 * server's /api/sync handler, so the two can never drift.
 *
 * Every operation carries a `clientUuid` minted on the device *before* the
 * record is written to IndexedDB. That key is UNIQUE in Postgres, so replaying
 * a batch — which happens routinely when a phone loses signal mid-POST and
 * retries — is a no-op instead of a duplicate harvest record.
 *
 * Ops that depend on an earlier op (ending a session, attaching harvest to it)
 * reference it by *client* uuid, not server id. The device may never have seen
 * a server id: it could have started and finished a two-hour job entirely
 * offline. The server resolves these references at apply time.
 */

export const OpKind = z.enum([
  "START_WORK",
  "END_WORK",
  "HARVEST",
  "MATERIAL",
  "QUALITY",
]);
export type OpKind = z.infer<typeof OpKind>;

const uuid = z.string().min(8).max(64);
const iso = z.string().datetime({ offset: true });

export const StartWorkOp = z.object({
  kind: z.literal("START_WORK"),
  clientUuid: uuid,
  houseId: z.string(),
  lotId: z.string().nullish(),
  taskTypeId: z.string(),
  assignmentId: z.string().nullish(),
  startedAt: iso,
  source: z.enum(["QR", "MANUAL", "ADMIN"]).default("QR"),
  deviceId: z.string().nullish(),
  lat: z.number().nullish(),
  lng: z.number().nullish(),
});

/**
 * Ending a session is its OWN op with its own key, exactly like HARVEST.
 *
 * It used to reuse the session's clientUuid. The outbox is keyed on clientUuid
 * and enqueues with `put()`, so queueing the end of a session silently REPLACED
 * the still-unsent start of it — a worker who started and finished a task in a
 * dead-signal greenhouse lost the whole session, and any harvest from it landed
 * with no session to attach to, inflating that crop's rate with quantity that
 * nobody spent any minutes on.
 *
 * `sessionClientUuid` is nullish only for backwards compatibility: an op queued
 * by an older build carries the session id in `clientUuid` and nothing here, and
 * the server falls back to that. New ops always set it.
 */
export const EndWorkOp = z.object({
  kind: z.literal("END_WORK"),
  clientUuid: uuid, // this op's own key
  sessionClientUuid: uuid.nullish(), // the session being ended
  endedAt: iso,
  breakMin: z.number().int().min(0).max(600).default(0),
  note: z.string().max(500).nullish(),
});

export const HarvestOp = z.object({
  kind: z.literal("HARVEST"),
  clientUuid: uuid,
  sessionClientUuid: uuid.nullish(),
  houseId: z.string(),
  lotId: z.string(),
  quantity: z.number().positive().max(100_000),
  grade: z.enum(["A", "B", "C", "OUT"]).default("A"),
  containers: z.number().int().min(0).max(10_000).nullish(),
  harvestedAt: iso,
  note: z.string().max(500).nullish(),
});

export const MaterialOp = z.object({
  kind: z.literal("MATERIAL"),
  clientUuid: uuid,
  sessionClientUuid: uuid.nullish(),
  materialId: z.string(),
  houseId: z.string(),
  lotId: z.string().nullish(),
  taskTypeId: z.string().nullish(),
  amount: z.number().positive().max(1_000_000),
  dilution: z.number().int().positive().max(100_000).nullish(),
  areaM2: z.number().positive().max(1_000_000).nullish(),
  appliedAt: iso,
  weather: z.string().max(50).nullish(),
  ppe: z.string().max(200).nullish(),
  note: z.string().max(500).nullish(),
});

export const QualityOp = z.object({
  kind: z.literal("QUALITY"),
  clientUuid: uuid,
  sessionClientUuid: uuid.nullish(),
  houseId: z.string(),
  lotId: z.string().nullish(),
  category: z.string().min(1).max(50),
  severity: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  description: z.string().min(1).max(2000),
  affectedQty: z.number().positive().nullish(),
  occurredAt: iso,
});

export const SyncOp = z.discriminatedUnion("kind", [
  StartWorkOp,
  EndWorkOp,
  HarvestOp,
  MaterialOp,
  QualityOp,
]);
export type SyncOp = z.infer<typeof SyncOp>;

export const SyncRequest = z.object({
  deviceId: z.string().max(64).optional(),
  /** Ops MUST stay in the order they were created — later ops reference earlier ones. */
  ops: z.array(SyncOp).max(200),
});
export type SyncRequest = z.infer<typeof SyncRequest>;

export type OpResult = {
  clientUuid: string;
  kind: OpKind;
  /** `ok` covers both "applied" and "already applied" — both mean: drop from outbox. */
  status: "ok" | "failed";
  serverId?: string;
  error?: string;
  /** Non-fatal advisories, e.g. a pre-harvest-interval breach. */
  warnings?: string[];
};

export type SyncResponse = {
  results: OpResult[];
  serverTime: string;
};

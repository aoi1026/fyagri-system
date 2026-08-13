/**
 * End-to-end smoke test for the offline sync path.
 *
 * Exercises the property everything else depends on: replaying a batch must not
 * duplicate records. Simulates a phone that starts a task offline, records two
 * harvests and a spray, ends the task, syncs — and then syncs the identical
 * batch again, as happens whenever a response is lost on a flaky connection.
 */

import { SignJWT } from "jose";
import { PrismaClient } from "@prisma/client";

const BASE = process.env.BASE ?? "http://localhost:3939";
const db = new PrismaClient();

const secret = new TextEncoder().encode(process.env.AUTH_SECRET);

let failures = 0;
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "  ✓" : "  ✗"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failures++;
};

async function main() {
  const worker = await db.worker.findFirst({ where: { role: "WORKER", active: true } });
  const lot = await db.cultivationLot.findFirst({
    where: { status: "HARVESTING" },
    include: { house: true, crop: true },
  });
  const task = await db.taskType.findFirst({ where: { category: "HARVEST" } });
  const material = await db.material.findFirst({ where: { type: "PESTICIDE" } });

  const token = await new SignJWT({
    code: worker.employeeCode, name: worker.name, role: worker.role, lang: worker.lang,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(worker.id)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(secret);

  const stamp = Date.now().toString(36);
  const sUuid = `smoke-ws-${stamp}`;
  const h1 = `smoke-hv1-${stamp}`;
  const h2 = `smoke-hv2-${stamp}`;
  const mUuid = `smoke-mu-${stamp}`;

  const startedAt = new Date(Date.now() - 90 * 60_000).toISOString();
  const endedAt = new Date().toISOString();

  const ops = [
    { kind: "START_WORK", clientUuid: sUuid, houseId: lot.houseId, lotId: lot.id, taskTypeId: task.id, startedAt, source: "QR", deviceId: "smoke-device" },
    { kind: "HARVEST", clientUuid: h1, sessionClientUuid: sUuid, houseId: lot.houseId, lotId: lot.id, quantity: 42.5, grade: "A", harvestedAt: endedAt },
    { kind: "HARVEST", clientUuid: h2, sessionClientUuid: sUuid, houseId: lot.houseId, lotId: lot.id, quantity: 7.5, grade: "B", harvestedAt: endedAt },
    { kind: "MATERIAL", clientUuid: mUuid, sessionClientUuid: sUuid, materialId: material.id, houseId: lot.houseId, lotId: lot.id, amount: 2.5, dilution: 1000, appliedAt: endedAt, ppe: "マスク・手袋" },
    { kind: "END_WORK", clientUuid: sUuid, endedAt, breakMin: 15 },
  ];

  const post = () =>
    fetch(`${BASE}/api/sync`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: `fyagri_session=${token}` },
      body: JSON.stringify({ deviceId: "smoke-device", ops }),
    });

  const stockBefore = (await db.material.findUnique({ where: { id: material.id } })).stockQty;

  console.log("\n▶ first sync (as if connectivity just returned)");
  const r1 = await post();
  const b1 = await r1.json();
  check("HTTP 200", r1.status === 200, `got ${r1.status}`);
  check("all 5 ops ok", b1.results?.every((r) => r.status === "ok"), JSON.stringify(b1.results?.filter((r) => r.status !== "ok")));

  console.log("\n▶ replaying the identical batch (lost-response retry)");
  const r2 = await post();
  const b2 = await r2.json();
  check("replay returns 200", r2.status === 200);
  check("replay all ok", b2.results?.every((r) => r.status === "ok"));

  console.log("\n▶ verifying no duplication");
  const sessions = await db.workSession.count({ where: { clientUuid: sUuid } });
  const harvests = await db.harvestRecord.count({ where: { clientUuid: { in: [h1, h2] } } });
  const usages = await db.materialUsage.count({ where: { clientUuid: mUuid } });
  check("1 work session", sessions === 1, `got ${sessions}`);
  check("2 harvest records", harvests === 2, `got ${harvests}`);
  check("1 material usage", usages === 1, `got ${usages}`);

  const stockAfter = (await db.material.findUnique({ where: { id: material.id } })).stockQty;
  const drawdown = Math.round((stockBefore - stockAfter) * 1000) / 1000;
  check("stock decremented exactly once (2.5)", drawdown === 2.5, `drew down ${drawdown}`);

  const session = await db.workSession.findUnique({ where: { clientUuid: sUuid } });
  check("session COMPLETED", session.status === "COMPLETED");
  check("duration nets out the 15min break (75)", session.durationMin === 75, `got ${session.durationMin}`);
  check("workDate is a JST date", session.workDate instanceof Date);

  const kg = await db.harvestRecord.findUnique({ where: { clientUuid: h1 } });
  const expectedKg = Math.round(42.5 * lot.crop.unitToKg * 1000) / 1000;
  check(`kg conversion (${lot.crop.name} ×${lot.crop.unitToKg})`, kg.quantityKg === expectedKg, `${kg.quantityKg} vs ${expectedKg}`);
  check("unit taken from crop, not client", kg.unit === lot.crop.primaryUnit);

  console.log("\n▶ dependency ordering: END_WORK before its START_WORK");
  const orphan = `smoke-orphan-${stamp}`;
  const r3 = await fetch(`${BASE}/api/sync`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `fyagri_session=${token}` },
    body: JSON.stringify({ ops: [{ kind: "END_WORK", clientUuid: orphan, endedAt, breakMin: 0 }] }),
  });
  const b3 = await r3.json();
  check("orphan END_WORK reports failed (kept for retry)", b3.results[0].status === "failed", b3.results[0].error);

  console.log("\n▶ auth");
  const r4 = await fetch(`${BASE}/api/sync`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ops: [] }),
  });
  check("unauthenticated sync rejected", r4.status === 401, `got ${r4.status}`);

  // Leave the database as we found it.
  await db.harvestRecord.deleteMany({ where: { clientUuid: { in: [h1, h2] } } });
  await db.materialUsage.deleteMany({ where: { clientUuid: mUuid } });
  await db.workSession.deleteMany({ where: { clientUuid: sUuid } });
  await db.material.update({ where: { id: material.id }, data: { stockQty: stockBefore } });

  console.log(failures === 0 ? "\n✅ sync smoke test passed\n" : `\n❌ ${failures} check(s) failed\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
}).finally(() => db.$disconnect());

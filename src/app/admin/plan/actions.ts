"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { dateKeyToUtc } from "@/lib/date";

const AssignmentInput = z.object({
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  workerId: z.string().min(1),
  houseId: z.string().min(1),
  lotId: z.string().optional(),
  taskTypeId: z.string().min(1),
  plannedMinutes: z.coerce.number().int().min(0).max(1440).optional(),
  plannedQuantity: z.coerce.number().min(0).optional(),
  note: z.string().max(500).optional(),
});

export type PlanState = { error?: string; ok?: boolean };

export async function createAssignment(_prev: PlanState, form: FormData): Promise<PlanState> {
  const actor = await requireAdmin();

  const raw = Object.fromEntries(form.entries());
  const parsed = AssignmentInput.safeParse({
    ...raw,
    lotId: raw.lotId || undefined,
    plannedMinutes: raw.plannedMinutes || undefined,
    plannedQuantity: raw.plannedQuantity || undefined,
    note: raw.note || undefined,
  });
  if (!parsed.success) return { error: "入力内容を確認してください" };

  const d = parsed.data;
  try {
    await db.workAssignment.upsert({
      // Matches the @@unique([workDate, workerId, houseId, taskTypeId]) —
      // re-planning the same slot updates it rather than erroring at the manager.
      where: {
        workDate_workerId_houseId_taskTypeId: {
          workDate: dateKeyToUtc(d.workDate),
          workerId: d.workerId,
          houseId: d.houseId,
          taskTypeId: d.taskTypeId,
        },
      },
      update: {
        lotId: d.lotId ?? null,
        plannedMinutes: d.plannedMinutes ?? null,
        plannedQuantity: d.plannedQuantity ?? null,
        note: d.note ?? null,
      },
      create: {
        workDate: dateKeyToUtc(d.workDate),
        workerId: d.workerId,
        houseId: d.houseId,
        lotId: d.lotId ?? null,
        taskTypeId: d.taskTypeId,
        plannedMinutes: d.plannedMinutes ?? null,
        plannedQuantity: d.plannedQuantity ?? null,
        note: d.note ?? null,
      },
    });

    await db.auditLog.create({
      data: {
        actorId: actor.sub,
        action: "assignment.upsert",
        entity: "WorkAssignment",
        entityId: `${d.workDate}:${d.workerId}:${d.houseId}`,
        after: d,
      },
    });
  } catch {
    return { error: "登録できませんでした" };
  }

  revalidatePath("/admin/plan");
  return { ok: true };
}

export async function deleteAssignment(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  // Only remove plans nobody has acted on — deleting one mid-task would orphan
  // a running session on somebody's phone.
  const deleted = await db.workAssignment.deleteMany({
    where: { id, status: "PLANNED" },
  });

  if (deleted.count > 0) {
    await db.auditLog.create({
      data: { actorId: actor.sub, action: "assignment.delete", entity: "WorkAssignment", entityId: id },
    });
  }
  revalidatePath("/admin/plan");
}

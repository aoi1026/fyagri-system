"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

const CountInput = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/),
  materialId: z.string().min(1),
  countedQty: z.coerce.number().min(0).max(1_000_000),
  note: z.string().max(300).optional(),
});

export type CountState = { error?: string; ok?: boolean };

/**
 * Record a physical count.
 *
 * The theoretical figure is snapshotted into `systemQty` at the moment of
 * counting rather than read live afterwards — otherwise a spray recorded an
 * hour later would silently rewrite history and the variance would stop
 * meaning anything.
 *
 * Note what this does NOT do: it does not overwrite `Material.stockQty` with
 * the counted value. Physically correcting stock is a separate, deliberate act;
 * silently truing up the number here would erase the very discrepancy the count
 * exists to surface.
 */
export async function saveCount(_prev: CountState, form: FormData): Promise<CountState> {
  const actor = await requireAdmin();

  const parsed = CountInput.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) return { error: "数量を確認してください" };

  const { period, materialId, countedQty, note } = parsed.data;

  const material = await db.material.findUnique({
    where: { id: materialId },
    select: { stockQty: true, unitCostJpy: true },
  });
  if (!material) return { error: "資材が見つかりません" };

  const systemQty = material.stockQty;
  const diffQty = Math.round((countedQty - systemQty) * 1000) / 1000;

  await db.inventoryCount.upsert({
    where: { period_materialId: { period, materialId } },
    update: { systemQty, countedQty, diffQty, note: note ?? null, countedById: actor.sub, countedAt: new Date() },
    create: {
      period,
      materialId,
      systemQty,
      countedQty,
      diffQty,
      unitCostJpy: material.unitCostJpy,
      note: note ?? null,
      countedById: actor.sub,
    },
  });

  await db.auditLog.create({
    data: {
      actorId: actor.sub,
      action: "inventory.count",
      entity: "InventoryCount",
      entityId: `${period}:${materialId}`,
      after: { systemQty, countedQty, diffQty },
    },
  });

  revalidatePath("/admin/inventory");
  return { ok: true };
}

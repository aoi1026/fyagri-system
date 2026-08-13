"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

/** Close out a quality issue. Recorded in the audit log — GAP wants the trail. */
export async function resolveIssue(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const resolution = String(formData.get("resolution") ?? "").trim();
  if (!id) return;

  const before = await db.qualityIssue.findUnique({
    where: { id },
    select: { status: true, resolution: true },
  });
  if (!before) return;

  await db.qualityIssue.update({
    where: { id },
    data: {
      status: "RESOLVED",
      resolution: resolution || "対応済",
      resolvedAt: new Date(),
    },
  });

  await db.auditLog.create({
    data: {
      actorId: actor.sub,
      action: "quality.resolve",
      entity: "QualityIssue",
      entityId: id,
      before,
      after: { status: "RESOLVED", resolution: resolution || "対応済" },
    },
  });

  revalidatePath("/admin/quality");
}

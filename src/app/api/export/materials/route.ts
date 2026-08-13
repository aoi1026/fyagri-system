import { getSession } from "@/lib/auth";
import { canUseAdmin } from "@/lib/session";
import { db } from "@/lib/db";
import { dateKeyToUtc, fullStampJst, recentDateKeys } from "@/lib/date";
import { unitLabel } from "@/lib/units";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Escape a CSV cell — quotes doubled, field wrapped when it contains a delimiter. */
function cell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** UTF-8 BOM, built from a code point so this source file stays pure ASCII. */
const BOM = String.fromCharCode(0xfeff);

/** Auditors read this file, not developers — never emit raw enum names. */
const TYPE_JA: Record<string, string> = {
  PESTICIDE: "農薬",
  FERTILIZER: "肥料",
  SEED: "種子",
  SEEDLING: "苗",
  CONSUMABLE: "資材",
  PACKAGING: "包装資材",
  OTHER: "その他",
};

/**
 * Agrochemical application register, as CSV, for GAP audit submission.
 *
 * Emitted with a UTF-8 BOM: without it Excel on Japanese Windows opens the file
 * as Shift-JIS and every 農薬名 turns to mojibake — which is precisely the file
 * an auditor will be handed.
 */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session || !canUseAdmin(session.role)) {
    return new Response("forbidden", { status: 403 });
  }

  const days = Math.min(730, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 90));
  const keys = recentDateKeys(days);

  const rows = await db.materialUsage.findMany({
    where: { appliedAt: { gte: dateKeyToUtc(keys[0]) } },
    orderBy: { appliedAt: "asc" },
    include: {
      material: true,
      worker: { select: { name: true, displayName: true, employeeCode: true } },
      house: { select: { code: true, name: true, areaM2: true, block: { select: { name: true } } } },
      lot: { select: { lotCode: true, plantedOn: true, crop: { select: { name: true } } } },
      taskType: { select: { name: true } },
    },
  });

  const header = [
    "散布日時", "ブロック", "ハウス", "栽培ロット", "作物", "定植日",
    "資材名", "区分", "農薬登録番号", "有効成分",
    "使用量", "単位", "希釈倍率", "散布面積(㎡)",
    "収穫前日数", "出荷可能日", "作業者", "社員番号", "保護具", "天候", "作業", "備考",
  ];

  const body = rows.map((u) => {
    const safeFrom =
      u.material.preHarvestDays != null
        ? new Date(u.appliedAt.getTime() + u.material.preHarvestDays * 86_400_000)
            .toISOString()
            .slice(0, 10)
        : "";
    return [
      fullStampJst(u.appliedAt),
      u.house.block.name,
      u.house.code,
      u.lot?.lotCode ?? "",
      u.lot?.crop.name ?? "",
      u.lot?.plantedOn?.toISOString().slice(0, 10) ?? "",
      u.material.name,
      TYPE_JA[u.material.type] ?? u.material.type,
      u.material.registrationNo ?? "",
      u.material.activeIngredient ?? "",
      u.amount,
      unitLabel(u.unit),
      u.dilution ?? "",
      u.areaM2 ?? u.house.areaM2 ?? "",
      u.material.preHarvestDays ?? "",
      safeFrom,
      u.worker.displayName || u.worker.name,
      u.worker.employeeCode,
      u.ppe ?? "",
      u.weather ?? "",
      u.taskType?.name ?? "",
      u.note ?? "",
    ].map(cell).join(",");
  });

  // Prefixed with a UTF-8 BOM. Without it, Excel on Japanese Windows reads this
  // as Shift-JIS and every 農薬名 becomes mojibake — in the one file an auditor
  // actually opens. BOM is built from a code point rather than embedded as a
  // literal, because an invisible BOM in source gets silently eaten by editors.
  const csv = BOM + [header.map(cell).join(","), ...body].join("\r\n");
  const filename = `fyagri_agrochemical_${keys[0]}_${keys[keys.length - 1]}.csv`;

  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}

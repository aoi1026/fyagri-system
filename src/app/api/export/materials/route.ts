import { getSession } from "@/lib/auth";
import { canUseAdmin } from "@/lib/session";
import { db } from "@/lib/db";
import { dateKeyToInstant, fullStampJst, recentDateKeys, workDateKey } from "@/lib/date";
import { sendText } from "@/lib/http";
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

/** Hard ceiling on rows per export. See the `take` below for why. */
const MAX_ROWS = 20_000;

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
    // `appliedAt` is an instant, not a work date: bounding it with the UTC
    // midnight of a JST key would start the window at 09:00 JST and silently
    // drop that morning's spraying — and 7–8 a.m. is when spraying is done.
    where: { appliedAt: { gte: dateKeyToInstant(keys[0]) } },
    orderBy: { appliedAt: "asc" },
    // A ceiling on an audit register that is never pruned. Two years across 300
    // houses is plausibly six figures of rows, each with five hydrated relation
    // objects, assembled into one in-memory string — a single request able to
    // stall the whole process. Truncation is announced in the file itself so an
    // auditor can never mistake a clipped register for a complete one.
    take: MAX_ROWS + 1,
    select: {
      appliedAt: true,
      amount: true,
      unit: true,
      dilution: true,
      areaM2: true,
      ppe: true,
      weather: true,
      note: true,
      material: {
        select: {
          name: true, type: true, registrationNo: true,
          activeIngredient: true, preHarvestDays: true,
        },
      },
      worker: { select: { name: true, displayName: true, employeeCode: true } },
      house: { select: { code: true, areaM2: true, block: { select: { name: true } } } },
      lot: { select: { lotCode: true, plantedOn: true, crop: { select: { name: true } } } },
      taskType: { select: { name: true } },
    },
  });

  const truncated = rows.length > MAX_ROWS;
  if (truncated) rows.length = MAX_ROWS;

  const header = [
    "散布日時", "ブロック", "ハウス", "栽培ロット", "作物", "定植日",
    "資材名", "区分", "農薬登録番号", "有効成分",
    "使用量", "単位", "希釈倍率", "散布面積(㎡)",
    "収穫前日数", "出荷可能日", "作業者", "社員番号", "保護具", "天候", "作業", "備考",
  ];

  const body = rows.map((u) => {
    // 出荷可能日 is the JST calendar date from which the crop may be shipped, so
    // it must be formatted in JST. `.toISOString()` on an instant gives the UTC
    // date, which is the day BEFORE for anything applied before 09:00 JST —
    // understating a pesticide withholding period in the document submitted for
    // GAP audit. (Line 78 below is different: `plantedOn` is a real @db.Date at
    // UTC midnight, where slicing the ISO string is correct.)
    const safeFrom =
      u.material.preHarvestDays != null
        ? workDateKey(new Date(u.appliedAt.getTime() + u.material.preHarvestDays * 86_400_000))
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
  if (truncated) {
    body.push(
      cell(`※ 件数上限 ${MAX_ROWS} 件で打ち切りました。期間を分けて再出力してください。`),
    );
  }

  const csv = BOM + [header.map(cell).join(","), ...body].join("\r\n");
  const filename = `fyagri_agrochemical_${keys[0]}_${keys[keys.length - 1]}.csv`;

  // Gzipped when the browser accepts it — this file is highly repetitive text
  // and route handlers are not otherwise compressed by the framework.
  return sendText(req, csv, {
    contentType: "text/csv; charset=utf-8",
    headers: { "content-disposition": `attachment; filename="${filename}"` },
  });
}

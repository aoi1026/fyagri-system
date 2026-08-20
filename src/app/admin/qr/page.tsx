import Link from "next/link";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import {
  dataInk,
  EmptyState,
  FIELD_CONTROL,
  FIELD_LABEL,
  PageHeader,
  SegGroup,
  segClass,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/**
 * Printable QR labels, one per greenhouse.
 *
 * Encodes `fyagri://h/<qrToken>` — an opaque token, never the database id or
 * the house code. Two reasons: a stolen or photographed label reveals nothing,
 * and a token can be rotated if a label is compromised without renumbering the
 * greenhouse.
 *
 * Rendered as inline SVG at print size. Labels get laminated and zip-tied to a
 * frame where they live for years in UV and condensation, so the human-readable
 * house code is printed large alongside the code: when a QR finally becomes
 * unreadable, the worker can still fall back to manual selection.
 */

/**
 * Rendered SVG per token.
 *
 * A QR is a pure function of its token, and a token only changes when a label
 * is deliberately rotated — yet the page is `force-dynamic` (it is behind
 * auth), so every load was re-deriving 300 error-correction-H symbols: 638ms
 * of server time and 1.88MB of HTML, identical every time. Memoising per token
 * costs ~1.9MB of process memory for this farm and removes the whole cost from
 * the second load onward. Keyed by token, so a rotated label misses the cache
 * and re-renders on its own.
 */
const svgCache = new Map<string, string>();

async function qrSvg(token: string): Promise<string> {
  const hit = svgCache.get(token);
  if (hit) return hit;
  const svg = await QRCode.toString(`fyagri://h/${token}`, {
    type: "svg",
    margin: 0,
    // High error correction: these labels get dirty, scratched and rained on.
    errorCorrectionLevel: "H",
  });
  svgCache.set(token, svg);
  return svg;
}

export default async function QrPage({
  searchParams,
}: {
  searchParams: Promise<{ block?: string; all?: string }>;
}) {
  const { block, all } = await searchParams;
  // Printing all 300 labels is a real thing to want once, and a very expensive
  // default: a manager reprinting one greenhouse block paid for the whole farm
  // on every load. So the sheet is opt-in — pick a block, or say "everything"
  // explicitly.
  const showAll = !block && all === "1";
  const chooser = !block && !showAll;

  const [blocks, counts] = await Promise.all([
    db.block.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, name: true },
    }),
    db.house.groupBy({ by: ["blockId"], where: { active: true }, _count: { _all: true } }),
  ]);
  const countBy = new Map(counts.map((c) => [c.blockId, c._count._all]));
  const totalHouses = counts.reduce((a, c) => a + c._count._all, 0);

  const houses = chooser
    ? []
    : await db.house.findMany({
        where: { active: true, ...(block ? { blockId: block } : {}) },
        orderBy: [{ sortOrder: "asc" }],
        include: {
          block: { select: { name: true } },
          lots: {
            where: { status: { in: ["GROWING", "HARVESTING"] } },
            select: { crop: { select: { name: true, color: true } } },
            take: 1,
          },
        },
      });

  const labels = await Promise.all(
    houses.map(async (h) => ({ ...h, svg: await qrSvg(h.qrToken) })),
  );

  const selected = blocks.find((b) => b.id === block);

  return (
    <div className="flex flex-col gap-section">
      <div className="no-print flex flex-col gap-4">
        <PageHeader
          title="QRラベル発行"
          sub={
            chooser
              ? `ハウスに貼付するQRコードです。ブロックを選ぶと、そのブロック分だけを印刷できます（全 ${totalHouses} 棟）。`
              : `ハウスに貼付するQRコードです（${labels.length} 枚${
                  selected ? ` · ${selected.name}` : ""
                }）。A4用紙に印刷し、ラミネート加工してご使用ください。`
          }
        />

        {/* The filter is the primary control on this screen, and the block list
            is data-driven — it can grow past any phone's width. Below `sm` it
            is therefore a select, which stays one line however many blocks the
            farm adds; from `sm` up it is the pill row, where seeing all the
            options at once is worth the space. */}
        <form method="get" action="/admin/qr" className="flex items-end gap-2 sm:hidden">
          <input type="hidden" name="all" value="1" />
          <div className="min-w-0 flex-1">
            <label className={FIELD_LABEL} htmlFor="qr-block">
              ブロック
            </label>
            <select id="qr-block" name="block" defaultValue={block ?? ""} className={FIELD_CONTROL}>
              <option value="">すべて（{totalHouses} 棟）</option>
              {blocks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}（{countBy.get(b.id) ?? 0} 棟）
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-admin-primary shrink-0 whitespace-nowrap">
            表示
          </button>
        </form>

        <div className="hidden sm:block">
          <SegGroup>
            {/* Plain <a>: a full navigation, so the print view always starts
                from a clean document. */}
            <a href="/admin/qr?all=1" className={segClass(showAll)}>
              すべて
            </a>
            {blocks.map((b) => (
              <a key={b.id} href={`/admin/qr?block=${b.id}`} className={segClass(block === b.id)}>
                {b.name}
              </a>
            ))}
          </SegGroup>
        </div>
      </div>

      {chooser ? (
        <section className="admin-card no-print overflow-hidden">
          <header className="section-header">
            <h2 className="section-title">ブロックを選択</h2>
            <span className="section-sub">印刷したいブロックを選んでください</span>
          </header>
          <ul className="divide-y divide-line">
            {blocks.map((b) => (
              <li key={b.id}>
                <a
                  href={`/admin/qr?block=${b.id}`}
                  className="flex min-h-14 items-center justify-between gap-4 px-4 py-3 transition-colors duration-150 ease-out hover:bg-earth-50"
                >
                  <span className="min-w-0">
                    <span className="block font-black">{b.name}</span>
                    <span className="block font-mono text-xs text-muted">{b.code}</span>
                  </span>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-muted">
                    {countBy.get(b.id) ?? 0} 棟 <span aria-hidden>→</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <div className="border-t border-line p-gutter">
            <a href="/admin/qr?all=1" className="btn-admin w-full whitespace-nowrap">
              すべてのハウス（{totalHouses} 枚）を表示
            </a>
          </div>
        </section>
      ) : labels.length === 0 ? (
        <section className="admin-card no-print">
          <EmptyState
            icon="🏷"
            title="対象のハウスがありません"
            text="このブロックには有効なハウスが登録されていません。ブロックの絞り込みを外すか、ハウスを登録してください。"
            action={
              <Link href="/admin/qr" className="btn-admin-primary whitespace-nowrap">
                ブロックを選び直す
              </Link>
            }
          />
        </section>
      ) : (
        // print:grid-cols-3 governs paper and is deliberately untouched; the
        // ladder above it is the on-screen review step, which had no reason to
        // stop at four columns on a 1920 monitor and 75 rows of scrolling.
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8 print:grid-cols-3">
          {labels.map((h) => (
            <div
              key={h.id}
              className="flex break-inside-avoid flex-col items-center gap-2 rounded-card border border-line-strong bg-white p-4"
            >
              <div
                className="h-36 w-36 [&>svg]:h-full [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: h.svg }}
              />
              <p className="text-3xl font-black leading-none tabular-nums">{h.code}</p>
              <p className="text-xs font-bold text-muted">{h.block.name}</p>
              {h.lots[0] && (
                // The crop hex is a label-at-three-metres colour, not a
                // reading colour: raw, 大葉 measures 3.30:1 and ベビーリーフ
                // 3.09:1 as 14px text, and print-color-adjust: exact forces
                // that onto the laminated sheet for years. Ink-mixed here,
                // identity preserved.
                <p className="text-sm font-bold" style={{ color: dataInk(h.lots[0].crop.color) }}>
                  {h.lots[0].crop.name}
                </p>
              )}
              {h.areaM2 && <p className="text-xs tabular-nums text-muted">{h.areaM2}㎡</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

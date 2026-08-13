import QRCode from "qrcode";
import { db } from "@/lib/db";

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
export default async function QrPage({
  searchParams,
}: {
  searchParams: Promise<{ block?: string }>;
}) {
  const { block } = await searchParams;

  const [blocks, houses] = await Promise.all([
    db.block.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, code: true, name: true } }),
    db.house.findMany({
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
    }),
  ]);

  const labels = await Promise.all(
    houses.map(async (h) => ({
      ...h,
      svg: await QRCode.toString(`fyagri://h/${h.qrToken}`, {
        type: "svg",
        margin: 0,
        // High error correction: these labels get dirty, scratched and rained on.
        errorCorrectionLevel: "H",
      }),
    })),
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">QRラベル発行</h1>
          <p className="text-sm text-muted">
            ハウスに貼付するQRコードです（{labels.length} 枚）。A4用紙に印刷し、ラミネート加工してご使用ください。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/admin/qr"
            className={`rounded-lg px-3 py-2 text-sm font-bold ${!block ? "bg-brand-600 text-white" : "bg-white text-muted"}`}
          >
            すべて
          </a>
          {blocks.map((b) => (
            <a
              key={b.id}
              href={`/admin/qr?block=${b.id}`}
              className={`rounded-lg px-3 py-2 text-sm font-bold ${block === b.id ? "bg-brand-600 text-white" : "bg-white text-muted"}`}
            >
              {b.name}
            </a>
          ))}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-3">
        {labels.map((h) => (
          <div
            key={h.id}
            className="flex break-inside-avoid flex-col items-center gap-2 rounded-xl border-2 border-earth-200 bg-white p-4"
          >
            <div
              className="h-36 w-36 [&>svg]:h-full [&>svg]:w-full"
              dangerouslySetInnerHTML={{ __html: h.svg }}
            />
            <p className="text-3xl font-black leading-none">{h.code}</p>
            <p className="text-xs font-bold text-muted">{h.block.name}</p>
            {h.lots[0] && (
              <p className="text-sm font-bold" style={{ color: h.lots[0].crop.color }}>
                {h.lots[0].crop.name}
              </p>
            )}
            {h.areaM2 && <p className="text-[10px] text-muted">{h.areaM2}㎡</p>}
          </div>
        ))}
      </div>

      {labels.length === 0 && (
        <p className="rounded-xl bg-white p-10 text-center text-muted">対象のハウスがありません</p>
      )}
    </div>
  );
}

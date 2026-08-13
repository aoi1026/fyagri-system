import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { phiWarnings } from "@/lib/metrics";
import { dateKeyToUtc, formatDuration, fullStampJst, recentDateKeys, stampJst } from "@/lib/date";
import { fmtNum, GRADE_LABEL, unitLabel } from "@/lib/units";
import { StatTile, SectionCard, Badge } from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/**
 * ハウスカルテ — the single screen the brief asked for: harvest, work history,
 * man-hours, agrochemical history, quality and photos for one greenhouse.
 *
 * The centrepiece is a *unified* timeline. Keeping five separate lists would
 * have been easier, but the questions this screen exists to answer are all
 * cross-type — "we found damage on the 14th; what happened in this house that
 * week?" — and answering those by eye across five tables is exactly the job
 * the Excel workbooks already fail at.
 */
export default async function HouseKartePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const days = recentDateKeys(60);
  const from = dateKeyToUtc(days[0]);

  const house = await db.house.findUnique({
    where: { code: decodeURIComponent(code) },
    include: {
      block: true,
      lots: {
        orderBy: { plantedOn: "desc" },
        include: { crop: true, variety: true },
      },
    },
  });
  if (!house) notFound();

  const activeLot = house.lots.find((l) => l.status === "GROWING" || l.status === "HARVESTING");

  const [sessions, harvests, materials, issues, photos, phi] = await Promise.all([
    db.workSession.findMany({
      where: { houseId: house.id, startedAt: { gte: from } },
      orderBy: { startedAt: "desc" },
      take: 200,
      include: {
        worker: { select: { name: true, displayName: true } },
        taskType: { select: { name: true, icon: true, color: true } },
      },
    }),
    db.harvestRecord.findMany({
      where: { houseId: house.id, harvestedAt: { gte: from } },
      orderBy: { harvestedAt: "desc" },
      take: 200,
      include: { worker: { select: { name: true, displayName: true } } },
    }),
    db.materialUsage.findMany({
      where: { houseId: house.id, appliedAt: { gte: from } },
      orderBy: { appliedAt: "desc" },
      take: 100,
      include: {
        material: true,
        worker: { select: { name: true, displayName: true } },
      },
    }),
    db.qualityIssue.findMany({
      where: { houseId: house.id },
      orderBy: { occurredAt: "desc" },
      take: 50,
      include: { reportedBy: { select: { name: true } } },
    }),
    db.photo.findMany({
      where: { houseId: house.id },
      orderBy: { takenAt: "desc" },
      take: 24,
    }),
    activeLot ? phiWarnings(activeLot.id) : Promise.resolve([]),
  ]);

  const totalKg = harvests.reduce((a, h) => a + h.quantityKg, 0);
  const totalQty = harvests.reduce((a, h) => a + h.quantity, 0);
  const totalMin = sessions.reduce((a, s) => a + (s.durationMin ?? 0), 0);
  const yieldPerM2 = house.areaM2 ? totalKg / house.areaM2 : null;
  const kgPerHour = totalMin > 0 ? totalKg / (totalMin / 60) : null;

  // One merged, reverse-chronological stream across all five record types.
  type Event = {
    at: Date;
    kind: "work" | "harvest" | "material" | "quality";
    icon: string;
    color: string;
    title: string;
    detail: string;
    who: string;
  };

  const events: Event[] = [
    ...sessions.map((s) => ({
      at: s.startedAt,
      kind: "work" as const,
      icon: s.taskType.icon,
      color: s.taskType.color,
      title: s.taskType.name,
      detail:
        s.status === "ACTIVE"
          ? "作業中"
          : `${formatDuration(s.durationMin)}${s.breakMin ? `（休憩${s.breakMin}分）` : ""}`,
      who: s.worker.displayName || s.worker.name,
    })),
    ...harvests.map((h) => ({
      at: h.harvestedAt,
      kind: "harvest" as const,
      icon: "🧺",
      color: "#16a34a",
      title: "収穫",
      detail: `${fmtNum(h.quantity, 1)} ${unitLabel(h.unit)}（${GRADE_LABEL[h.grade]}）= ${fmtNum(h.quantityKg, 2)} kg`,
      who: h.worker.displayName || h.worker.name,
    })),
    ...materials.map((m) => ({
      at: m.appliedAt,
      kind: "material" as const,
      icon: m.material.type === "PESTICIDE" ? "🧪" : "🧂",
      color: m.material.type === "PESTICIDE" ? "#7c3aed" : "#0891b2",
      title: m.material.name,
      detail: [
        `${fmtNum(m.amount, 2)} ${unitLabel(m.unit)}`,
        m.dilution ? `${m.dilution}倍` : null,
        m.material.registrationNo ? `登録${m.material.registrationNo}` : null,
        m.ppe ? `保護具: ${m.ppe}` : null,
        m.weather,
      ]
        .filter(Boolean)
        .join(" · "),
      who: m.worker.displayName || m.worker.name,
    })),
    ...issues.map((q) => ({
      at: q.occurredAt,
      kind: "quality" as const,
      icon: "🔍",
      color: q.severity === "HIGH" ? "#dc2626" : q.severity === "MEDIUM" ? "#ca8a04" : "#65a30d",
      title: `品質: ${q.category}`,
      detail: q.description,
      who: q.reportedBy.name,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin/houses" className="text-sm font-bold text-brand-700">
            ← ハウス一覧
          </Link>
          <h1 className="mt-1 flex items-baseline gap-3 text-3xl font-black">
            {house.code}
            {activeLot && (
              <Badge tone={activeLot.crop.color}>
                {activeLot.crop.name}
                {activeLot.variety ? ` / ${activeLot.variety.name}` : ""}
              </Badge>
            )}
          </h1>
          <p className="text-sm text-muted">
            {house.block.name} · {house.name}
            {house.areaM2 && ` · ${house.areaM2}㎡`}
            {activeLot?.plantedOn && ` · 定植 ${activeLot.plantedOn.toISOString().slice(0, 10)}`}
            {activeLot && ` · ${activeLot.lotCode}`}
          </p>
        </div>
      </header>

      {phi.length > 0 && (
        <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4">
          <p className="font-black text-amber-800">⚠️ 収穫前日数（PHI）期間中</p>
          <ul className="mt-2 flex flex-col gap-1 text-sm text-amber-900">
            {phi.map((w) => (
              <li key={w.materialName}>
                <strong>{w.materialName}</strong>
                {w.registrationNo && `（登録 ${w.registrationNo}）`} — {fullStampJst(w.appliedAt)} 散布 ·
                収穫前 {w.preHarvestDays} 日 · 出荷可能 {w.safeFrom.toISOString().slice(0, 10)}（あと{w.daysRemaining}日）
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="収穫（60日）" value={fmtNum(totalKg, 1)} unit="kg" sub={`${fmtNum(totalQty, 0)} ${activeLot ? unitLabel(activeLot.crop.primaryUnit) : ""}`} />
        <StatTile label="投入工数（60日）" value={fmtNum(totalMin / 60, 1)} unit="h" accent="#8a7355" />
        <StatTile label="単収" value={yieldPerM2 != null ? fmtNum(yieldPerM2, 2) : "—"} unit="kg/㎡" />
        <StatTile label="作業効率" value={kgPerHour != null ? fmtNum(kgPerHour, 2) : "—"} unit="kg/h" />
        <StatTile
          label="品質問題"
          value={issues.filter((i) => i.status === "OPEN" || i.status === "INVESTIGATING").length}
          unit="件"
          accent="#be123c"
        />
      </div>

      {photos.length > 0 && (
        <SectionCard title={`写真（${photos.length}）`}>
          <div className="no-scrollbar flex gap-3 overflow-x-auto p-4">
            {photos.map((p) => (
              <figure key={p.id} className="shrink-0">
                {/* Auth-gated route handler, so a plain <img> — not next/image. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/photos/${p.id}`}
                  alt={p.caption ?? `${house.code} ${stampJst(p.takenAt)}`}
                  className="h-32 w-32 rounded-lg object-cover"
                  loading="lazy"
                />
                <figcaption className="mt-1 text-center text-[11px] text-muted">
                  {stampJst(p.takenAt)}
                </figcaption>
              </figure>
            ))}
          </div>
        </SectionCard>
      )}

      <SectionCard title="履歴（作業・収穫・農薬肥料・品質）">
        <ol className="divide-y divide-earth-200/60">
          {events.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-muted">記録がありません</li>
          )}
          {events.slice(0, 150).map((e, i) => (
            <li key={i} className="flex items-start gap-3 px-4 py-3 hover:bg-canvas">
              <span
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg"
                style={{ background: `${e.color}1a` }}
                aria-hidden
              >
                {e.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-2">
                  <span className="font-bold">{e.title}</span>
                  <span className="text-xs text-muted">{e.who}</span>
                </p>
                <p className="text-sm text-muted">{e.detail}</p>
              </div>
              <time className="shrink-0 text-xs tabular-nums text-muted" dateTime={e.at.toISOString()}>
                {stampJst(e.at)}
              </time>
            </li>
          ))}
        </ol>
      </SectionCard>

      {house.lots.length > 0 && (
        <SectionCard title="栽培ロット履歴">
          <table className="w-full">
            <thead className="border-b border-earth-200 bg-canvas">
              <tr>
                <th className="admin-th">ロット</th>
                <th className="admin-th">作物 / 品種</th>
                <th className="admin-th">状態</th>
                <th className="admin-th">定植</th>
                <th className="admin-th">株数</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-earth-200/60">
              {house.lots.map((l) => (
                <tr key={l.id}>
                  <td className="admin-td font-mono text-xs">{l.lotCode}</td>
                  <td className="admin-td">
                    <Badge tone={l.crop.color}>{l.crop.name}</Badge>
                    {l.variety && <span className="ml-2 text-xs text-muted">{l.variety.name}</span>}
                  </td>
                  <td className="admin-td text-muted">{l.status}</td>
                  <td className="admin-td tabular-nums">{l.plantedOn?.toISOString().slice(0, 10) ?? "—"}</td>
                  <td className="admin-td tabular-nums">{l.plantCount ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionCard>
      )}
    </div>
  );
}

import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { phiWarnings } from "@/lib/metrics";
import {
  clockJst,
  dateKeyToUtc,
  formatDuration,
  fullStampJst,
  recentDateKeys,
  stampJst,
  workDateKey,
} from "@/lib/date";
import { fmtNum, GRADE_LABEL, unitLabel } from "@/lib/units";
import {
  StatTile,
  SectionCard,
  TableShell,
  EmptyState,
  Badge,
  PageHeader,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const LOT_STATUS: Record<string, { label: string; tone: string }> = {
  PLANNED: { label: "計画中", tone: "neutral" },
  GROWING: { label: "生育中", tone: "brand" },
  HARVESTING: { label: "収穫中", tone: "brand" },
  FINISHED: { label: "終了", tone: "earth" },
  ABANDONED: { label: "廃棄・中止", tone: "berry" },
};

/**
 * Visual typing for the merged stream.
 *
 * Colour alone cannot carry four record types on a dense screen — a manager
 * scanning for "what was sprayed that week" needs the row kind to survive
 * peripheral vision and colour-blindness both. So every event gets three
 * redundant cues: a tinted puck, a written kind label, and a fixed icon.
 *
 * The tones follow the system's meanings rather than the raw data colours:
 * work is the calm baseline (earth), harvest is the positive output (brand),
 * an agrochemical application is the row you must be able to find during a PHI
 * or audit question (amber = attention), and quality is the unresolved one
 * (berry). Crop and task-type colours still appear, but as identity dots.
 */
const KIND = {
  work: {
    label: "作業",
    puck: "bg-earth-100 text-earth-800 ring-earth-300",
    chip: "bg-earth-100 text-earth-800",
  },
  harvest: {
    label: "収穫",
    puck: "bg-brand-50 text-brand-800 ring-brand-200",
    chip: "bg-brand-100 text-brand-800",
  },
  material: {
    label: "農薬・肥料",
    puck: "bg-amber-50 text-amber-800 ring-amber-200",
    chip: "bg-amber-100 text-amber-800",
  },
  quality: {
    label: "品質",
    puck: "bg-berry-50 text-berry-700 ring-berry-200",
    chip: "bg-berry-100 text-berry-700",
  },
} as const;

const WEEKDAY = ["日", "月", "火", "水", "木", "金", "土"];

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
  const openIssues = issues.filter((i) => i.status === "OPEN" || i.status === "INVESTIGATING").length;

  // One merged, reverse-chronological stream across all five record types.
  type Event = {
    at: Date;
    kind: keyof typeof KIND;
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
      // Only show the kg conversion when the crop is counted in something else
      // (大葉 is 束). For a kg crop "35.2 kg = 35.20 kg" is pure noise.
      detail:
        h.unit === "KG"
          ? `${fmtNum(h.quantity, 1)} kg（${GRADE_LABEL[h.grade]}）`
          : `${fmtNum(h.quantity, 1)} ${unitLabel(h.unit)}（${GRADE_LABEL[h.grade]}）= ${fmtNum(h.quantityKg, 2)} kg`,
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

  // Day is the unit a manager reasons in ("what happened on the 14th"), so the
  // stream is banded by JST work date and each row only carries a clock time.
  const shown = events.slice(0, 150);
  const groups: { key: string; events: Event[] }[] = [];
  for (const e of shown) {
    const key = workDateKey(e.at);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.events.push(e);
    else groups.push({ key, events: [e] });
  }
  const todayKey = workDateKey();
  const yesterdayKey = recentDateKeys(2)[0];

  return (
    <div className="flex flex-col gap-section">
      <PageHeader
        back={{ href: "/admin/houses", label: "ハウス一覧" }}
        title={
          <>
            <span className="text-3xl">{house.code}</span>
            {activeLot && (
              <Badge tone={activeLot.crop.color}>
                {activeLot.crop.name}
                {activeLot.variety ? ` / ${activeLot.variety.name}` : ""}
              </Badge>
            )}
          </>
        }
        sub={
          <>
            {house.block.name} · {house.name}
            {house.areaM2 && ` · ${house.areaM2}㎡`}
            {activeLot?.plantedOn && ` · 定植 ${activeLot.plantedOn.toISOString().slice(0, 10)}`}
            {activeLot && ` · ${activeLot.lotCode}`}
          </>
        }
      />

      {phi.length > 0 && (
        // PHI is a legal shipping constraint, not a hint: amber, at the top,
        // above every metric on the page.
        <section className="admin-card overflow-hidden border-amber-200">
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-3">
            <span className="text-xl" aria-hidden>
              ⚠️
            </span>
            <h2 className="section-title text-amber-800">収穫前日数（PHI）期間中</h2>
            <span className="chip chip-amber px-2 py-0.5 text-xs tabular-nums">{phi.length}</span>
          </div>
          <ul className="divide-y divide-line">
            {phi.map((w) => (
              <li key={w.materialName} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <strong className="font-black">{w.materialName}</strong>
                {w.registrationNo && (
                  <span className="font-mono text-xs text-muted">登録 {w.registrationNo}</span>
                )}
                <span className="text-muted">{fullStampJst(w.appliedAt)} 散布</span>
                <span className="text-muted">収穫前 {w.preHarvestDays} 日</span>
                {/* The shipping date is the answer this row exists for, so on a
                    phone it takes its own full-width line rather than being
                    squeezed against the label. */}
                <span className="w-full font-bold tabular-nums text-amber-800 sm:ml-auto sm:w-auto">
                  出荷可能 {w.safeFrom.toISOString().slice(0, 10)}（あと {w.daysRemaining} 日）
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Same six-span row as the dashboard, and the same reason for the middle
          step: at exactly 1024 a straight jump to six columns gives 150px
          tiles and wraps the duration figures. */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatTile
          lead
          label="収穫（60日）"
          value={fmtNum(totalKg, 1)}
          unit="kg"
          sub={`実数 ${fmtNum(totalQty, 0)} ${activeLot ? unitLabel(activeLot.crop.primaryUnit) : ""}`}
        />
        <StatTile
          label="投入工数（60日）"
          value={fmtNum(totalMin / 60, 1)}
          unit="h"
          tone="earth"
          sub={`${sessions.length} 件の作業`}
        />
        <StatTile
          label="単収"
          value={yieldPerM2 != null ? fmtNum(yieldPerM2, 2) : "—"}
          unit="kg/㎡"
          sub={house.areaM2 ? `面積 ${house.areaM2}㎡` : "面積未登録"}
        />
        <StatTile
          label="作業効率"
          value={kgPerHour != null ? fmtNum(kgPerHour, 2) : "—"}
          unit="kg/h"
          sub="収穫 ÷ 全作業時間"
        />
        <StatTile
          label="品質問題"
          value={openIssues}
          unit="件"
          tone={openIssues > 0 ? "berry" : "brand"}
          sub={openIssues > 0 ? "未対応・調査中" : "未対応なし"}
        />
      </div>

      {photos.length > 0 && (
        <SectionCard title="写真" count={photos.length} sub="現場アプリから添付">
          <div className="no-scrollbar flex gap-4 overflow-x-auto p-gutter">
            {photos.map((p) => (
              <figure key={p.id} className="shrink-0">
                {/* Auth-gated route handler, so a plain <img> — not next/image.
                    `w` asks the photo route for a thumbnail derivative: the
                    stored objects are 1600px-edge JPEGs at ~200–400KB each, so
                    a full strip of 24 moves ~7MB to paint a row of 128px
                    squares. The route currently ignores the parameter and
                    still returns the original — serving the derivative is a
                    change inside /api/photos/[id], which this pass does not
                    own — but the request side is correct from here on. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/photos/${p.id}?w=256`}
                  alt={p.caption ?? `${house.code} ${stampJst(p.takenAt)}`}
                  className="h-28 w-28 rounded-xl border border-line object-cover sm:h-32 sm:w-32"
                  width={256}
                  height={256}
                  decoding="async"
                  loading="lazy"
                />
                <figcaption className="mt-2 text-center text-xs tabular-nums text-muted">
                  {stampJst(p.takenAt)}
                </figcaption>
              </figure>
            ))}
          </div>
        </SectionCard>
      )}

      <SectionCard
        title="履歴"
        count={events.length}
        sub="作業・収穫・農薬肥料・品質を1本の時系列で"
        action={
          <ul className="flex flex-wrap items-center gap-1">
            {(Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => (
              <li key={k} className={`chip px-2 py-0.5 text-xs ${KIND[k].chip}`}>
                {KIND[k].label}
              </li>
            ))}
          </ul>
        }
      >
        {groups.length === 0 ? (
          <EmptyState
            icon="🗓"
            title="この60日間の記録はありません"
            text="作業・収穫・農薬散布・品質報告が現場アプリから届くと、日付ごとにまとまってここに並びます。"
          />
        ) : (
          <ol>
            {groups.map((g) => {
              const [y, m, d] = g.key.split("-").map(Number);
              const wd = WEEKDAY[dateKeyToUtc(g.key).getUTCDay()];
              const rel = g.key === todayKey ? "今日" : g.key === yesterdayKey ? "昨日" : null;
              const counts = (Object.keys(KIND) as (keyof typeof KIND)[])
                .map((k) => ({ k, n: g.events.filter((e) => e.kind === k).length }))
                .filter((c) => c.n > 0);

              return (
                <li key={g.key}>
                  {/* Date band: the grouping has to be visible before any row is
                      read, so it gets its own ground, not just a bolder line. */}
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-y border-line bg-canvas px-4 py-2">
                    <h3 className="flex items-baseline gap-2 text-sm font-black tabular-nums">
                      <span>
                        {y}/{String(m).padStart(2, "0")}/{String(d).padStart(2, "0")}
                      </span>
                      <span className="text-xs font-bold text-muted">（{wd}）</span>
                      {rel && <span className="chip chip-brand px-2 py-0 text-xs">{rel}</span>}
                    </h3>
                    <p className="flex flex-wrap items-center gap-1">
                      {counts.map((c) => (
                        <span key={c.k} className={`chip px-2 py-0 text-xs ${KIND[c.k].chip}`}>
                          {KIND[c.k].label}
                          <span className="tabular-nums">{c.n}</span>
                        </span>
                      ))}
                    </p>
                  </div>

                  <ol>
                    {g.events.map((e, i) => (
                      // At 375 this row has ~311px to divide between a 40px
                      // puck, the text and the clock. Tightening the gutters
                      // below `sm` buys the detail line ~30px, which is the
                      // difference between "2.00 L · 1000倍 · 登録..." reading
                      // as a sentence and reading as a column of fragments.
                      <li
                        key={`${g.key}-${i}`}
                        className="relative flex items-start gap-3 px-3 py-3 transition-colors duration-150 ease-out hover:bg-earth-50 sm:gap-4 sm:px-4"
                      >
                        {/* Continuous rail behind the pucks — one thread per
                            day. Centred on the puck, so it follows the gutter. */}
                        <span
                          aria-hidden
                          className="absolute inset-y-0 left-8 w-px bg-line sm:left-[2.25rem]"
                        />
                        <span
                          aria-hidden
                          className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg ring-1 ${KIND[e.kind].puck}`}
                        >
                          {e.icon}
                        </span>

                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span
                              className={`chip px-2 py-0 text-xs ${KIND[e.kind].chip}`}
                            >
                              {KIND[e.kind].label}
                            </span>
                            <span className="font-bold">{e.title}</span>
                            {e.kind === "work" && (
                              <span
                                aria-hidden
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ background: e.color }}
                              />
                            )}
                            <span className="text-xs text-muted">{e.who}</span>
                          </p>
                          <p className="text-sm text-muted">{e.detail}</p>
                        </div>

                        <time
                          className="shrink-0 pt-0.5 text-xs font-bold tabular-nums text-muted sm:text-sm"
                          dateTime={e.at.toISOString()}
                        >
                          {clockJst(e.at)}
                        </time>
                      </li>
                    ))}
                  </ol>
                </li>
              );
            })}
          </ol>
        )}
        {events.length > shown.length && (
          <p className="border-t border-line px-4 py-3 text-xs text-muted">
            直近 {shown.length} 件を表示しています（全 {events.length} 件）。
          </p>
        )}
      </SectionCard>

      {house.lots.length > 0 && (
        <SectionCard title="栽培ロット履歴" count={house.lots.length}>
          <TableShell sticky={house.lots.length > 12}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="admin-th">ロット</th>
                  <th className="admin-th">作物 / 品種</th>
                  <th className="admin-th">状態</th>
                  <th className="admin-th admin-th-num">定植</th>
                  <th className="admin-th admin-th-num">株数</th>
                </tr>
              </thead>
              <tbody>
                {house.lots.map((l) => (
                  <tr key={l.id}>
                    <td className="admin-td font-mono text-xs">{l.lotCode}</td>
                    <td className="admin-td">
                      <span className="flex items-center gap-2">
                        <Badge tone={l.crop.color}>{l.crop.name}</Badge>
                        {l.variety && <span className="text-xs text-muted">{l.variety.name}</span>}
                      </span>
                    </td>
                    <td className="admin-td">
                      <Badge tone={LOT_STATUS[l.status]?.tone ?? "neutral"}>
                        {LOT_STATUS[l.status]?.label ?? l.status}
                      </Badge>
                    </td>
                    <td className="admin-td admin-td-num">
                      {l.plantedOn?.toISOString().slice(0, 10) ?? "—"}
                    </td>
                    <td className="admin-td admin-td-num">{l.plantCount ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableShell>
        </SectionCard>
      )}
    </div>
  );
}

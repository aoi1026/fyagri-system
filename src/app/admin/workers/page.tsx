import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { formatDuration, periodBounds, periodKey } from "@/lib/date";
import { fmtJpy } from "@/lib/units";
import { ROLE_LABEL } from "@/lib/auth";
import {
  SectionCard,
  StatTile,
  TableShell,
  Badge,
  EmptyRow,
  EmptyState,
  PageHeader,
  CardList,
  CardItem,
  CardFigures,
  WideOnly,
  FIELD_CONTROL,
  LINK,
  LINK_ROW,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const EMPLOYMENT_LABEL: Record<string, string> = {
  FULL_TIME: "正社員",
  PART_TIME: "パート",
  TECHNICAL_INTERN: "技能実習生",
  SPECIFIED_SKILLED: "特定技能",
  TEMPORARY: "臨時",
};

const LANG_LABEL: Record<string, string> = {
  JA: "日本語", EN: "English", VI: "Tiếng Việt", ID: "Bahasa", ZH: "中文",
};

type Row = {
  id: string;
  name: string;
  displayName: string | null;
  employeeCode: string;
  role: string;
  employment: string;
  lang: string;
  hourlyCostJpy: number | null;
  minutes: number;
  sessions: number;
  houses: number;
  days: number;
};

export default async function WorkersPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const sp = await searchParams;
  const period = sp.period && /^\d{4}-\d{2}$/.test(sp.period) ? sp.period : periodKey();
  const { from, to } = periodBounds(period);

  const rows = await db.$queryRaw<Row[]>(Prisma.sql`
    SELECT w.id, w.name, w."displayName", w."employeeCode", w.role::text AS role,
           w.employment::text AS employment, w.lang::text AS lang, w."hourlyCostJpy",
           COALESCE(s.minutes, 0)::float      AS "minutes",
           COALESCE(s.n, 0)::int              AS "sessions",
           COALESCE(s.houses, 0)::int         AS "houses",
           COALESCE(s.days, 0)::int           AS "days"
    FROM workers w
    LEFT JOIN (
      SELECT "workerId",
             SUM("durationMin")               AS minutes,
             COUNT(*)                         AS n,
             COUNT(DISTINCT "houseId")        AS houses,
             COUNT(DISTINCT "workDate")       AS days
      FROM work_sessions
      WHERE "workDate" BETWEEN ${from}::date AND ${to}::date
        AND status = 'COMPLETED'::"WorkStatus"
      GROUP BY "workerId"
    ) s ON s."workerId" = w.id
    WHERE w.active
    ORDER BY w."employeeCode"
  `);

  const totalMin = rows.reduce((a, r) => a + r.minutes, 0);
  const totalCost = rows.reduce((a, r) => a + (r.hourlyCostJpy ?? 0) * (r.minutes / 60), 0);
  const activeCount = rows.filter((r) => r.minutes > 0).length;

  return (
    <div className="flex flex-col gap-section">
      <PageHeader
        title="作業者"
        sub={`${period} の稼働実績`}
        actions={
          <form className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <label className="sr-only" htmlFor="wk-period">
              対象月
            </label>
            <input
              id="wk-period"
              type="month"
              name="period"
              defaultValue={period}
              className={`${FIELD_CONTROL} min-w-0 flex-1 tabular-nums sm:w-44 sm:flex-none`}
            />
            <button type="submit" className="btn-admin-primary shrink-0 whitespace-nowrap">
              表示
            </button>
          </form>
        }
      />

      {/* 5 spans only close in a 5-column row — see the note on the same shape
          in inventory/page.tsx. */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 lg:grid-cols-5">
        <StatTile
          lead
          span="md:col-span-1 lg:col-span-2"
          label="稼働した作業者"
          value={activeCount}
          unit="名"
          sub={`登録 ${rows.length} 名中 · ${period} に実績あり`}
        />
        <StatTile label="登録作業者" value={rows.length} unit="名" tone="earth" sub="在籍・有効" />
        <StatTile
          label="総工数"
          value={formatDuration(totalMin)}
          sub="完了した作業の合計"
        />
        <StatTile
          label="労務費（概算）"
          value={fmtJpy(Math.round(totalCost))}
          tone="earth"
          sub="時給 × 工数"
        />
      </div>

      <SectionCard title="一覧" count={rows.length} sub="社員番号順">
        {/* Ten columns, 993px in a 326px shell. 総工数 and 労務費 sit at x=820
            and x=926, and 氏名 (x=98–243) is long gone before you reach them —
            which makes a monthly labour-cost figure anonymous on a phone. The
            card keeps the name attached to the money. */}
        {rows.length === 0 ? (
          <div className="md:hidden">
            <EmptyState
              icon="👤"
              title="有効な作業者がいません"
              text="作業者を登録すると、月ごとの稼働日数・工数・労務費がここに集計されます。"
            />
          </div>
        ) : (
          <CardList>
            {rows.map((r) => (
              <CardItem key={r.id}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link
                    href={`/admin/workers/${r.id}?period=${period}`}
                    className={`${LINK} text-base`}
                  >
                    {r.displayName || r.name}
                  </Link>
                  <span className="font-mono text-xs text-muted">{r.employeeCode}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <Badge tone={r.employment === "FULL_TIME" ? "brand" : "earth"}>
                    {EMPLOYMENT_LABEL[r.employment] ?? r.employment}
                  </Badge>
                  <span>{ROLE_LABEL[r.role as keyof typeof ROLE_LABEL]}</span>
                  <span>{LANG_LABEL[r.lang] ?? r.lang}</span>
                </div>
                <CardFigures
                  items={[
                    { label: "総工数", value: r.minutes > 0 ? formatDuration(r.minutes) : "—" },
                    {
                      label: "労務費",
                      value: r.hourlyCostJpy
                        ? fmtJpy(Math.round((r.hourlyCostJpy * r.minutes) / 60))
                        : "—",
                    },
                  ]}
                />
                <p className="text-xs tabular-nums text-muted">
                  稼働 {r.days} 日 · 作業 {r.sessions} 件 · 担当ハウス {r.houses} 棟
                </p>
              </CardItem>
            ))}
          </CardList>
        )}

        <WideOnly>
        <TableShell sticky={rows.length > 12}>
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th">社員番号</th>
                <th className="admin-th">氏名</th>
                <th className="admin-th">権限</th>
                <th className="admin-th">雇用区分</th>
                <th className="admin-th">言語</th>
                <th className="admin-th admin-th-num">稼働日数</th>
                <th className="admin-th admin-th-num">作業件数</th>
                <th className="admin-th admin-th-num">担当ハウス</th>
                <th className="admin-th admin-th-num">総工数</th>
                <th className="admin-th admin-th-num">労務費</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <EmptyRow
                  colSpan={10}
                  icon="👤"
                  label="有効な作業者がいません"
                  hint="作業者を登録すると、月ごとの稼働日数・工数・労務費がここに集計されます。"
                />
              )}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="admin-td font-mono text-xs">{r.employeeCode}</td>
                  <td className="admin-td">
                    <Link href={`/admin/workers/${r.id}?period=${period}`} className={LINK_ROW}>
                      {r.displayName || r.name}
                    </Link>
                  </td>
                  <td className="admin-td text-muted">{ROLE_LABEL[r.role as keyof typeof ROLE_LABEL]}</td>
                  <td className="admin-td">
                    <Badge tone={r.employment === "FULL_TIME" ? "brand" : "earth"}>
                      {EMPLOYMENT_LABEL[r.employment] ?? r.employment}
                    </Badge>
                  </td>
                  <td className="admin-td text-xs text-muted">{LANG_LABEL[r.lang] ?? r.lang}</td>
                  <td className="admin-td admin-td-num">{r.days}</td>
                  <td className="admin-td admin-td-num">{r.sessions}</td>
                  <td className="admin-td admin-td-num">{r.houses}</td>
                  <td className="admin-td admin-td-num font-bold">
                    {r.minutes > 0 ? formatDuration(r.minutes) : <span className="text-muted">—</span>}
                  </td>
                  <td className="admin-td admin-td-num text-muted">
                    {r.hourlyCostJpy ? fmtJpy(Math.round((r.hourlyCostJpy * r.minutes) / 60)) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableShell>
        </WideOnly>
      </SectionCard>
    </div>
  );
}

import Link from "next/link";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { formatDuration, periodBounds, periodKey } from "@/lib/date";
import { fmtNum, fmtJpy } from "@/lib/units";
import { ROLE_LABEL } from "@/lib/auth";
import { SectionCard, StatTile, Badge, EmptyRow } from "@/components/admin/ui";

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
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">作業者</h1>
          <p className="text-sm text-muted">{period} の稼働実績</p>
        </div>
        <form className="flex gap-2">
          <input
            type="month"
            name="period"
            defaultValue={period}
            className="rounded-lg border-2 border-earth-200 px-3 py-2 text-sm font-bold"
          />
          <button type="submit" className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-bold text-white">
            表示
          </button>
        </form>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="登録作業者" value={rows.length} unit="名" />
        <StatTile label="稼働作業者" value={activeCount} unit="名" sub={`${period}に実績あり`} />
        <StatTile label="総工数" value={formatDuration(totalMin)} accent="#8a7355" />
        <StatTile label="労務費（概算）" value={fmtJpy(Math.round(totalCost))} accent="#0891b2" />
      </div>

      <SectionCard title="一覧">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-earth-200 bg-canvas">
              <tr>
                <th className="admin-th">社員番号</th>
                <th className="admin-th">氏名</th>
                <th className="admin-th">権限</th>
                <th className="admin-th">雇用区分</th>
                <th className="admin-th">言語</th>
                <th className="admin-th text-right">稼働日数</th>
                <th className="admin-th text-right">作業件数</th>
                <th className="admin-th text-right">担当ハウス</th>
                <th className="admin-th text-right">総工数</th>
                <th className="admin-th text-right">労務費</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-earth-200/60">
              {rows.length === 0 && <EmptyRow colSpan={10} />}
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-canvas">
                  <td className="admin-td font-mono text-xs">{r.employeeCode}</td>
                  <td className="admin-td">
                    <Link href={`/admin/workers/${r.id}?period=${period}`} className="font-bold text-brand-700">
                      {r.displayName || r.name}
                    </Link>
                  </td>
                  <td className="admin-td text-muted">{ROLE_LABEL[r.role as keyof typeof ROLE_LABEL]}</td>
                  <td className="admin-td">
                    <Badge tone={r.employment === "FULL_TIME" ? "#16a34a" : "#8a7355"}>
                      {EMPLOYMENT_LABEL[r.employment] ?? r.employment}
                    </Badge>
                  </td>
                  <td className="admin-td text-xs text-muted">{LANG_LABEL[r.lang] ?? r.lang}</td>
                  <td className="admin-td text-right tabular-nums">{r.days}</td>
                  <td className="admin-td text-right tabular-nums">{r.sessions}</td>
                  <td className="admin-td text-right tabular-nums">{r.houses}</td>
                  <td className="admin-td text-right tabular-nums font-bold">{formatDuration(r.minutes)}</td>
                  <td className="admin-td text-right tabular-nums text-muted">
                    {r.hourlyCostJpy ? fmtJpy(Math.round((r.hourlyCostJpy * r.minutes) / 60)) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}

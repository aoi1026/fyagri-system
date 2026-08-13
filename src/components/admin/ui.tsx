import Link from "next/link";
import { fmtNum } from "@/lib/units";

/** Small shared primitives for the console. Server components — no interactivity. */

export function StatTile({
  label,
  value,
  unit,
  sub,
  accent = "#16a34a",
  href,
}: {
  label: string;
  value: string | number;
  unit?: string;
  sub?: React.ReactNode;
  accent?: string;
  href?: string;
}) {
  const body = (
    <div className="admin-card flex flex-col gap-1 p-4 transition hover:shadow-md">
      <span className="text-xs font-bold text-muted">{label}</span>
      <span className="stat-value" style={{ color: accent }}>
        {typeof value === "number" ? fmtNum(value, 0) : value}
        {unit && <span className="ml-1 text-base font-bold text-muted">{unit}</span>}
      </span>
      {sub && <span className="text-xs text-muted">{sub}</span>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function SectionCard({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="admin-card overflow-hidden">
      <header className="flex items-center justify-between gap-3 border-b border-earth-200 px-4 py-3">
        <h2 className="font-black">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function EmptyRow({ colSpan, label = "データがありません" }: { colSpan: number; label?: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-10 text-center text-sm text-muted">
        {label}
      </td>
    </tr>
  );
}

export function Badge({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span
      className="chip text-xs"
      style={{ background: `${tone}1f`, color: tone }}
    >
      {children}
    </span>
  );
}

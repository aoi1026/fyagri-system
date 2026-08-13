"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/admin", label: "ダッシュボード", exact: true },
  { href: "/admin/plan", label: "作業計画・配員" },
  { href: "/admin/houses", label: "ハウスカルテ" },
  { href: "/admin/productivity", label: "生産性" },
  { href: "/admin/quality", label: "品質" },
  { href: "/admin/materials", label: "農薬・肥料" },
  { href: "/admin/inventory", label: "棚卸" },
  { href: "/admin/workers", label: "作業者" },
  { href: "/admin/qr", label: "QR発行" },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className="no-scrollbar -mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1">
      {ITEMS.map((item) => {
        const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-bold transition ${
              active ? "bg-brand-600 text-white" : "text-muted hover:bg-earth-100"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

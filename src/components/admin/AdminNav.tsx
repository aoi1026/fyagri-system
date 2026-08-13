"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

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

/**
 * Section tabs.
 *
 * Two things this has to survive: a laptop narrow enough that nine Japanese
 * labels do not fit, and a manager who navigated here from a link and has to
 * work out where they are. So the active tab is marked three ways at once —
 * weight, tinted ground and a 3px rule flush with the header's bottom hairline
 * — and when the strip does overflow it scrolls the current tab into view and
 * fades its live edges so the overflow is visible rather than guessed at.
 */
export function AdminNav() {
  const pathname = usePathname();
  const scroller = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft < max - 4 });
  }, []);

  useEffect(() => {
    measure();
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  // Landing on /admin/inventory from a link should not leave the manager
  // staring at a strip scrolled to "ダッシュボード".
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    measure();
  }, [pathname, measure]);

  return (
    <div className="relative -mx-1 min-w-0 flex-1">
      <div
        ref={scroller}
        onScroll={measure}
        className="no-scrollbar flex items-stretch gap-1 overflow-x-auto px-1"
      >
        {ITEMS.map((item) => {
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              ref={active ? activeRef : undefined}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative inline-flex h-11 shrink-0 items-center whitespace-nowrap rounded-t-lg px-3 text-sm transition duration-150 ease-out
                after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t-full after:transition after:duration-150 after:ease-out ${
                  active
                    ? "bg-brand-50 font-black text-brand-800 after:bg-brand-600"
                    : "font-bold text-muted after:bg-transparent hover:bg-earth-100 hover:text-ink"
                }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>

      {/* Scroll affordance: the strip's live edges fade, so an overflowing nav
          never looks like a complete one. */}
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-white to-transparent transition-opacity duration-150 ease-out ${
          edges.left ? "opacity-100" : "opacity-0"
        }`}
      />
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white to-transparent transition-opacity duration-150 ease-out ${
          edges.right ? "opacity-100" : "opacity-0"
        }`}
      />
    </div>
  );
}

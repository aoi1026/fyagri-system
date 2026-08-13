"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./AppProvider";
import { SyncBadge } from "./SyncBadge";
import { ActiveWorkBar } from "./ActiveWorkBar";

/**
 * Field app chrome: a thin header, the content, and a three-item tab bar.
 *
 * Three tabs is the ceiling. Every extra destination is one more decision for
 * someone who may not read the label, so navigation is kept to: what am I doing
 * now, scan something, how am I doing.
 *
 * The two pieces of chrome publish their own heights as CSS variables on the
 * root element:
 *
 *   --chrome-top    bottom edge of the sticky header (the active-work bar parks
 *                   itself exactly there)
 *   --sticky-bottom safe resting place for a screen's sticky primary action —
 *                   the tab bar's full height plus the home-indicator inset plus
 *                   a 12px gap.
 *
 * Screens use `top-[var(--chrome-top)]` / `bottom-[var(--sticky-bottom)]` rather
 * than a hand-guessed offset, so a 96px 開始/終了 button can never end up under
 * the tab bar on a notched phone.
 */
export function MobileShell({
  workerName,
  children,
}: {
  workerName: string;
  children: React.ReactNode;
}) {
  const { t, active } = useApp();
  const pathname = usePathname();

  const tabs = [
    { href: "/m", icon: "🏠", label: t("todaysWork") },
    { href: "/m/scan", icon: "📷", label: t("scan") },
    { href: "/m/me", icon: "📊", label: t("myPage") },
  ];

  return (
    <div
      className="flex min-h-dvh flex-col bg-canvas"
      style={
        {
          // header row (3.5rem) + its hairline + the notch inset
          "--chrome-top": "calc(3.5rem + 1px + max(0.5rem, env(safe-area-inset-top)))",
          // tab row (4.5rem) + hairline + home indicator + 0.75rem breathing gap
          "--sticky-bottom":
            "calc(5.25rem + 1px + max(1rem, env(safe-area-inset-bottom)))",
        } as React.CSSProperties
      }
    >
      <header className="pt-safe sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="flex h-14 items-center justify-between gap-4 px-4">
          <p className="min-w-0 truncate text-base font-bold leading-tight">{workerName}</p>
          <SyncBadge />
        </div>
      </header>

      {/* A running task follows the worker across every screen — the single most
          common support call in time-tracking apps is "I forgot to stop it". */}
      {active && !pathname.startsWith("/m/work") && <ActiveWorkBar />}

      <main className="flex-1 px-4 pt-6 pb-page">{children}</main>

      <nav className="pb-safe sticky bottom-0 z-30 grid grid-cols-3 border-t border-line bg-white">
        {tabs.map((tab) => {
          const activeTab =
            tab.href === "/m" ? pathname === "/m" : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={activeTab ? "page" : undefined}
              className={`relative flex h-18 flex-col items-center justify-center gap-1 text-xs font-bold transition duration-150 ease-out ${
                activeTab ? "text-brand-700" : "text-muted"
              }`}
            >
              {/* A 2px cap on the active tab: colour alone is a weak signal on a
                  sun-washed screen, and it survives being read at a glance. */}
              <span
                aria-hidden
                className={`absolute inset-x-7 top-0 h-1 rounded-b-full transition duration-150 ease-out ${
                  activeTab ? "bg-brand-600" : "bg-transparent"
                }`}
              />
              <span className="text-2xl leading-none" aria-hidden>
                {tab.icon}
              </span>
              <span className="max-w-full truncate px-1">{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

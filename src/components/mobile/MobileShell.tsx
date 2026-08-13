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
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="pt-safe sticky top-0 z-20 border-b border-earth-200 bg-white/95 backdrop-blur">
        <div className="flex items-center justify-between gap-2 px-4 py-2">
          <div className="min-w-0">
            <div className="truncate text-base font-bold">{workerName}</div>
          </div>
          <SyncBadge />
        </div>
      </header>

      {/* A running task follows the worker across every screen — the single most
          common support call in time-tracking apps is "I forgot to stop it". */}
      {active && !pathname.startsWith("/m/work") && <ActiveWorkBar />}

      <main className="flex-1 px-4 py-4">{children}</main>

      <nav className="pb-safe sticky bottom-0 z-20 grid grid-cols-3 border-t border-earth-200 bg-white">
        {tabs.map((tab) => {
          const activeTab =
            tab.href === "/m" ? pathname === "/m" : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center justify-center gap-0.5 py-3 text-xs font-bold transition ${
                activeTab ? "text-brand-700" : "text-muted"
              }`}
            >
              <span className="text-2xl" aria-hidden>
                {tab.icon}
              </span>
              <span className="truncate px-1">{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

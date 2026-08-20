"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./AppProvider";
import { SyncBadge } from "./SyncBadge";
import { ActiveWorkBar } from "./ActiveWorkBar";
import { ToastHost } from "./Toast";
import { navShortLabel } from "./strings";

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
 *
 * WIDTH. This is a phone app and it stays a phone app on a farm tablet. The
 * chrome backgrounds are full-bleed (a header that stops mid-screen reads as a
 * broken page) but every ROW inside them, and the main column, is capped at
 * `max-w-md` and centred. Without the cap a 1024px iPad rendered the 96px
 * 「QRを読み取って作業を開始」 button 977px wide with its icon and label marooned
 * in the middle, and each of the three tabs 336px wide — the thumb-reach and
 * one-handed-use rules that justify the 96px/64px sizes stop meaning anything at
 * that width.
 *
 * HEIGHT. Three sticky bars is fine on a 844px phone and is a letterbox at
 * 422px — which is what a 390px phone becomes at the 200% zoom an older worker
 * actually uses, and what every phone becomes in landscape. So the chrome sheds
 * itself as the viewport gets shorter, in this order:
 *
 *   <= 640px  the active-work bar collapses to a single line
 *   <= 560px  the tab labels drop to icons (the accessible name is kept) and
 *             the header stops sticking and scrolls away
 *
 * Tap targets are never what shrinks: the tab row keeps its 64px height at
 * every size, and it is the NUMBER of simultaneously pinned bars that goes down.
 */
export function MobileShell({
  workerName,
  children,
}: {
  workerName: string;
  children: React.ReactNode;
}) {
  const { t, lang, active } = useApp();
  const pathname = usePathname();

  const tabs = [
    { href: "/m", icon: "🏠", key: "todaysWork" as const, label: t("todaysWork") },
    { href: "/m/scan", icon: "📷", key: "scan" as const, label: t("scan") },
    { href: "/m/me", icon: "📊", key: "myPage" as const, label: t("myPage") },
  ];

  return (
    <ToastHost>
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
        {/* Below 560px of viewport height the header gives up its pin rather
            than eating a third of the screen — see the HEIGHT note above. */}
        <header className="pt-safe sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur [@media(max-height:560px)]:static">
          <div className="mx-auto flex h-14 w-full max-w-md items-center justify-between gap-4 px-4">
            <p className="min-w-0 truncate text-base font-bold leading-tight">{workerName}</p>
            <SyncBadge />
          </div>
        </header>

        {/* A running task follows the worker across every screen — the single most
            common support call in time-tracking apps is "I forgot to stop it". */}
        {active && !pathname.startsWith("/m/work") && <ActiveWorkBar />}

        <main className="mx-auto w-full max-w-md flex-1 px-4 pt-6 pb-page">{children}</main>

        <nav className="pb-safe sticky bottom-0 z-30 border-t border-line bg-white">
          <div className="mx-auto grid w-full max-w-md grid-cols-3">
            {tabs.map((tab) => {
              const activeTab =
                tab.href === "/m" ? pathname === "/m" : pathname.startsWith(tab.href);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={activeTab ? "page" : undefined}
                  // The full label is the accessible name at every size, so the
                  // control keeps its identity when the text is hidden on a
                  // short viewport and when the short form is displayed.
                  aria-label={tab.label}
                  className={`relative flex h-18 flex-col items-center justify-center gap-1 text-xs font-bold transition duration-150 ease-out [@media(max-height:560px)]:h-16 ${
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
                  {/* Short form of the label: the Vietnamese "Công việc hôm nay"
                      needs 121px against the 107px a third of a 320px screen
                      gives it. See navShortLabel. */}
                  <span
                    aria-hidden
                    className="max-w-full truncate px-1 [@media(max-height:560px)]:hidden"
                  >
                    {navShortLabel(tab.key, lang, tab.label)}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </ToastHost>
  );
}

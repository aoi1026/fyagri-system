import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { requireAdmin, ROLE_LABEL } from "@/lib/auth";
import { AdminNav } from "@/components/admin/AdminNav";
import { LogoutButton } from "@/components/mobile/LogoutButton";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();

  return (
    <div className="min-h-dvh bg-canvas">
      {/* The header carries eleven focusable elements — logo, logout and nine
          tabs — identically on every route. Without a bypass a keyboard-only
          manager tabs the whole strip again on every page load of a 40-row
          count. WCAG 2.4.1. */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand-600 focus:px-4 focus:py-3 focus:text-sm focus:font-bold focus:text-white focus:shadow-raised"
      >
        本文へスキップ
      </a>

      {/* Two rows on purpose: identity and account on top, section tabs beneath
          on the full width of the container. Nine Japanese labels do not fit
          beside a logo on a 13" laptop, and the tab underline needs the
          header's bottom hairline to sit on. */}
      <header className="no-print sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex max-w-[1600px] items-center gap-2 px-4 pt-2 sm:gap-4">
          <Link
            href="/admin"
            className="flex min-w-0 shrink items-center gap-2 rounded-lg py-1 pr-1 transition duration-150 ease-out hover:opacity-80 sm:pr-2"
          >
            <BrandMark size={28} priority />
            {/* At 375 the wordmark is what gives if the account block needs the
                room — the mark alone still identifies the product. */}
            <span className="truncate text-lg font-black text-brand-800">FY agri</span>
          </Link>

          <div className="ml-auto flex shrink-0 items-center gap-2 text-sm sm:gap-4">
            <span className="hidden items-baseline gap-2 sm:flex">
              <span className="font-bold">{session.name}</span>
              <span className="chip chip-neutral px-2 py-0.5 text-xs">
                {ROLE_LABEL[session.role]}
              </span>
            </span>
            {/* LogoutButton is a field control (64px, gloved thumb). globals.css
                is explicit that those sizes are "absurd behind a mouse", so the
                console reins it in here rather than in the shared component —
                the field app keeps its full target. */}
            <span className="[&>button]:mt-0 [&>button]:min-h-9 [&>button]:rounded-lg [&>button]:border [&>button]:px-3 [&>button]:py-1 [&>button]:text-sm">
              <LogoutButton label="ログアウト" />
            </span>
          </div>
        </div>

        <nav aria-label="セクション" className="mx-auto flex max-w-[1600px] px-4">
          <AdminNav />
        </nav>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto max-w-[1600px] px-4 py-page">
        {children}
      </main>
    </div>
  );
}

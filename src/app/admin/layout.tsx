import Link from "next/link";
import { requireAdmin, ROLE_LABEL } from "@/lib/auth";
import { AdminNav } from "@/components/admin/AdminNav";
import { LogoutButton } from "@/components/mobile/LogoutButton";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="no-print sticky top-0 z-30 border-b border-earth-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] items-center gap-4 px-4 py-2">
          <Link href="/admin" className="flex shrink-0 items-center gap-2">
            <span className="text-2xl" aria-hidden>🌱</span>
            <span className="text-lg font-black text-brand-800">FY agri</span>
          </Link>

          <AdminNav />

          <div className="ml-auto flex shrink-0 items-center gap-3 text-sm">
            <span className="hidden font-bold sm:inline">
              {session.name}
              <span className="ml-1 font-normal text-muted">({ROLE_LABEL[session.role]})</span>
            </span>
            <LogoutButton label="ログアウト" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-6">{children}</main>
    </div>
  );
}

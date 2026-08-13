import { redirect } from "next/navigation";
import { BrandMark } from "@/components/BrandMark";
import { getSession } from "@/lib/auth";
import { canUseAdmin } from "@/lib/session";
import { LoginForm } from "./LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getSession();
  if (session) redirect(canUseAdmin(session.role) ? "/admin" : "/m");

  const { next } = await searchParams;

  return (
    /* The first screen of the day, often at 6am in a cold greenhouse doorway.
       It is deliberately quiet: one warm brand wash at the top, the lockup, and
       the form. Vertically centred on tall screens, top-aligned once the keypad
       makes the page taller than the viewport (justify-center + min-h-dvh keeps
       the content scrollable rather than clipped). */
    <main className="flex min-h-dvh flex-col items-center justify-center gap-section bg-gradient-to-b from-brand-50 to-canvas px-6 py-page">
      <header className="flex flex-col items-center gap-4 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-line bg-white shadow-raised">
          <BrandMark size={52} priority />
        </div>
        <div>
          <h1 className="text-3xl font-black text-brand-800">FY agri 農場管理</h1>
          <p className="mt-1 text-sm font-semibold text-muted">株式会社エフワイアグリ</p>
        </div>
      </header>

      <LoginForm next={next ?? ""} />
    </main>
  );
}

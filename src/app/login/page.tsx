import { redirect } from "next/navigation";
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
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-gradient-to-b from-brand-50 to-canvas p-6">
      <header className="text-center">
        <div className="text-5xl">🌱</div>
        <h1 className="mt-2 text-2xl font-black text-brand-800">FY agri 農場管理</h1>
        <p className="text-sm text-muted">株式会社エフワイアグリ</p>
      </header>

      <LoginForm next={next ?? ""} />
    </main>
  );
}

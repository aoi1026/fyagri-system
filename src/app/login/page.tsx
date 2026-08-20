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
    /* The first screen of the day, often at 6am in a cold greenhouse doorway.
       It is deliberately quiet: one warm brand wash at the top, the lockup, and
       the form. Vertically centred on tall screens, top-aligned once the keypad
       makes the page taller than the viewport (justify-center + min-h-dvh keeps
       the content scrollable rather than clipped).

       The brand lockup lives inside LoginForm, not here: on a short viewport it
       collapses into one row that it shares with the language control, and the
       language control needs the form's state. The padding shrinks with the
       viewport for the same reason — on a 568px-tall phone, 40px of top and
       bottom air is 14% of the screen the keypad needs. */
    <main className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-brand-50 to-canvas px-4 py-[clamp(0.5rem,2.5svh,2.5rem)] sm:px-6">
      <LoginForm next={next ?? ""} />
    </main>
  );
}

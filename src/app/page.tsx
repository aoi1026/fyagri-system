import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { canUseAdmin } from "@/lib/session";

/** Single entry point: managers land in the console, everyone else in the PWA. */
export default async function Home() {
  const session = await getSession();
  if (!session) redirect("/login");
  redirect(canUseAdmin(session.role) ? "/admin" : "/m");
}

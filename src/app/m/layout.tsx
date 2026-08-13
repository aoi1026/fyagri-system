import { requireSession } from "@/lib/auth";
import { AppProvider } from "@/components/mobile/AppProvider";
import { ServiceWorkerRegistrar } from "@/components/mobile/ServiceWorkerRegistrar";
import { MobileShell } from "@/components/mobile/MobileShell";

export default async function MobileLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();

  return (
    <AppProvider initialLang={session.lang}>
      <ServiceWorkerRegistrar />
      <MobileShell workerName={session.name}>{children}</MobileShell>
    </AppProvider>
  );
}

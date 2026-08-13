"use client";

import { useTransition } from "react";
import { logoutAction } from "@/app/login/actions";

export function LogoutButton({ label }: { label: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      // Quiet by design: logging out is a rare, low-value action on a shared
      // farm phone, so it stays a plain secondary control at the end of the page.
      className="btn-sub text-muted"
      disabled={pending}
      onClick={() => start(() => void logoutAction())}
    >
      {label}
    </button>
  );
}

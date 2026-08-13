"use client";

import { useTransition } from "react";
import { logoutAction } from "@/app/login/actions";

export function LogoutButton({ label }: { label: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="btn-sub mt-4 !text-muted"
      disabled={pending}
      onClick={() => start(() => void logoutAction())}
    >
      {label}
    </button>
  );
}

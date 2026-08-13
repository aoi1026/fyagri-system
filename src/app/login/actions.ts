"use server";

import { redirect } from "next/navigation";
import { login, logout } from "@/lib/auth";
import { canUseAdmin } from "@/lib/session";

export type LoginState = { error?: string };

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const code = String(formData.get("employeeCode") ?? "").trim();
  const pin = String(formData.get("pin") ?? "").trim();
  const next = String(formData.get("next") ?? "");

  if (!code || !pin) return { error: "社員番号と暗証番号を入力してください" };

  const result = await login(code, pin);
  if (!result.ok) return { error: "社員番号または暗証番号がちがいます" };

  // Only follow same-origin relative paths — an attacker-supplied `next` must
  // not be able to bounce a freshly-authenticated worker off-site.
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : null;
  redirect(safeNext ?? (canUseAdmin(result.worker.role) ? "/admin" : "/m"));
}

export async function logoutAction() {
  await logout();
  redirect("/login");
}

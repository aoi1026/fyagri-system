import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import type { Role, Worker } from "@prisma/client";
import { db } from "./db";
import {
  SESSION_COOKIE,
  cookieOptions,
  signSession,
  verifySession,
  canUseAdmin,
  type SessionPayload,
} from "./session";

export { canUseAdmin };
export type { SessionPayload };

export async function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, 10);
}

/**
 * PIN login. Field staff type a short employee code and a numeric PIN — the
 * only text entry in the whole worker app. Both branches run a bcrypt compare
 * (against a dummy hash when the worker is missing) so a wrong employee code
 * and a wrong PIN take the same time and cannot be told apart by timing.
 */
const DUMMY_HASH = "$2a$10$N9qo8uLOickgx2ZMRZoMy.MH/rBqZQBaeE7Wc6UO0dGyLPRZ1qX0e";

export async function login(
  employeeCode: string,
  pin: string,
): Promise<{ ok: true; worker: Worker } | { ok: false }> {
  const worker = await db.worker.findUnique({
    where: { employeeCode: employeeCode.trim() },
  });

  const valid = await bcrypt.compare(pin, worker?.pinHash ?? DUMMY_HASH);
  if (!worker || !worker.active || !valid) return { ok: false };

  const token = await signSession({
    sub: worker.id,
    code: worker.employeeCode,
    name: worker.displayName || worker.name,
    role: worker.role,
    lang: worker.lang,
  });

  (await cookies()).set(SESSION_COOKIE, token, cookieOptions());
  return { ok: true, worker };
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Session payload from the cookie, or null. Cheap — no database round-trip. */
export async function getSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySession(token);
}

/** Require any logged-in worker; redirects to /login otherwise. */
export async function requireSession(): Promise<SessionPayload> {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** Require admin-console access; workers get bounced to the mobile app. */
export async function requireAdmin(): Promise<SessionPayload> {
  const s = await requireSession();
  if (!canUseAdmin(s.role)) redirect("/m");
  return s;
}

/** Full worker row for the current session (re-checks `active` against the DB). */
export async function currentWorker(): Promise<Worker | null> {
  const s = await getSession();
  if (!s) return null;
  const w = await db.worker.findUnique({ where: { id: s.sub } });
  return w && w.active ? w : null;
}

export async function requireWorker(): Promise<Worker> {
  const w = await currentWorker();
  if (!w) redirect("/login");
  return w;
}

export const ROLE_LABEL: Record<Role, string> = {
  WORKER: "作業者",
  LEADER: "班長",
  MANAGER: "管理者",
  ADMIN: "システム管理者",
};

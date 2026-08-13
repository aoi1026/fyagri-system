import { SignJWT, jwtVerify } from "jose";
import type { Lang, Role } from "@prisma/client";

/**
 * Edge-safe half of auth. `middleware.ts` runs on the Edge runtime where Prisma
 * and bcrypt cannot load, so token signing/verification lives here (jose only)
 * and anything touching the database lives in `auth.ts`.
 */

export const SESSION_COOKIE = "fyagri_session";

export type SessionPayload = {
  sub: string; // worker id
  code: string; // employee code
  name: string;
  role: Role;
  lang: Lang;
};

function secret(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) {
    throw new Error("AUTH_SECRET must be set and at least 32 characters long");
  }
  return new TextEncoder().encode(s);
}

const ttlHours = () => Number(process.env.SESSION_TTL_HOURS ?? 720);

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${ttlHours()}h`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (!payload.sub) return null;
    return {
      sub: payload.sub,
      code: String(payload.code ?? ""),
      name: String(payload.name ?? ""),
      role: payload.role as Role,
      lang: (payload.lang as Lang) ?? "JA",
    };
  } catch {
    return null;
  }
}

export const ADMIN_ROLES: Role[] = ["MANAGER", "ADMIN"];

export function canUseAdmin(role: Role | undefined | null): boolean {
  return !!role && ADMIN_ROLES.includes(role);
}

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ttlHours() * 3600,
  };
}

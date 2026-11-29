import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { BizError } from "./services";
import { getPasswordRecord } from "./password";
import { isPrivileged, ROLES, type Role } from "./roles";

export { ROLES, isPrivileged, PRIVILEGED_ROLES } from "./roles";
export type { Role } from "./roles";
export const COOKIE_NAME = "bp_session";
const SECRET = process.env.SESSION_SECRET ?? "ubah-secret-ini-di-produksi";

export interface Session {
  role: Role;
  unlocked: boolean;
}

/** Sidik jari hash password: cookie lama otomatis terkunci saat password diubah. */
function passwordFingerprint(): string {
  return createHash("sha256").update(getPasswordRecord().hash).digest("hex").slice(0, 12);
}

function sign(value: string): string {
  return createHmac("sha256", SECRET).update(value).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function encodeSession(role: Role, unlocked = false): string {
  const flag = unlocked && isPrivileged(role) ? "1" : "0";
  const payload = `${role}.${flag}.${passwordFingerprint()}`;
  return `${payload}.${sign(payload)}`;
}

export function decodeSession(value: string | undefined): Session | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const [role, flag, fingerprint, signature] = parts;
  if (!ROLES.includes(role as Role)) return null;
  if (flag !== "0" && flag !== "1") return null;
  if (!/^[0-9a-f]{12}$/.test(fingerprint)) return null;

  const payload = `${role}.${flag}.${fingerprint}`;
  if (!safeEqual(signature, sign(payload))) return null;
  if (fingerprint !== passwordFingerprint()) return null; // password berubah → harus login ulang

  return { role: role as Role, unlocked: flag === "1" && isPrivileged(role as Role) };
}

export async function getSession(): Promise<Session> {
  const store = await cookies();
  return decodeSession(store.get(COOKIE_NAME)?.value) ?? { role: "PUBLIC", unlocked: false };
}

/** Peran efektif: peran privileged yang belum di-unlock dianggap PUBLIK. */
export async function getSessionRole(): Promise<Role> {
  const session = await getSession();
  return session.unlocked ? session.role : "PUBLIC";
}

export async function requireRole(allowed: Role[]): Promise<Role> {
  const session = await getSession();
  if (isPrivileged(session.role) && !session.unlocked) {
    throw new BizError("Masukkan password untuk mengakses menu ini", "PASSWORD_REQUIRED", 401);
  }
  const effective = session.unlocked ? session.role : "PUBLIC";
  if (!allowed.includes(effective)) {
    throw new BizError(`Akses ditolak untuk peran ${effective}`, "FORBIDDEN", 403);
  }
  return effective;
}

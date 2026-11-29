import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getCustomerById, type WebCustomer } from "./customer";

export const CUSTOMER_COOKIE = "bp_customer";
const SECRET = process.env.SESSION_SECRET ?? "ubah-secret-ini-di-produksi";

function sign(value: string): string {
  return createHmac("sha256", SECRET).update(value).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function encodeCustomerSession(id: string): string {
  return `${id}.${sign(id)}`;
}

export function decodeCustomerSession(value: string | undefined): string | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 2 || !parts[0]) return null;
  const [id, signature] = parts;
  return safeEqual(signature, sign(id)) ? id : null;
}

export async function getCustomerSession(): Promise<WebCustomer | null> {
  const store = await cookies();
  const id = decodeCustomerSession(store.get(CUSTOMER_COOKIE)?.value);
  return id ? getCustomerById(id) : null;
}

export function customerCookieOptions(maxAge = 60 * 60 * 24 * 7) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
    maxAge,
  };
}

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { SEED_PASSWORD } from "./config";

/** Password bawaan berasal dari environment ADMIN_SEED_PASSWORD (lihat .env.example). */
export const DEFAULT_PASSWORD = SEED_PASSWORD;
export const PASSWORD_SETTING_KEY = "app.admin_password_hash";

/** Hash kata sandi dengan salt acak; format: scrypt$<salt>$<derive hex>. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/** Verifikasi konstan-waktu terhadap hash tersimpan. */
export function verifyPasswordHash(password: string, stored: string): boolean {
  try {
    const [algo, salt, hex] = stored.split("$");
    if (algo !== "scrypt" || !salt || !hex) return false;
    const expected = Buffer.from(hex, "hex");
    const actual = scryptSync(password, salt, expected.length);
    return expected.length > 0 && expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

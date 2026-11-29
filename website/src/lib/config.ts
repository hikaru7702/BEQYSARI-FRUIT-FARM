import { randomBytes } from "node:crypto";

/**
 * Konfigurasi rahasia aplikasi.
 *
 * Semua nilai WAJIB diambil dari environment (lihat `.env.example`).
 * Jika tidak diset, aplikasi membuat nilai acak sementara agar demo lokal
 * tetap bisa dijalankan — tidak ada string rahasia hardcoded di source.
 * Nilai acak ini berubah setiap kali proses restart, jadi untuk produksi
 * `SESSION_SECRET`, `OTP_SECRET`, dan `ADMIN_SEED_PASSWORD` harus diisi.
 */
function secret(name: string, fallbacks: string[] = []): string {
  for (const key of [name, ...fallbacks]) {
    const value = process.env[key]?.trim();
    if (value) return value;
  }
  return randomBytes(32).toString("hex");
}

export const SESSION_SECRET = secret("SESSION_SECRET");
export const OTP_SECRET = secret("OTP_SECRET", ["SESSION_SECRET"]);

/** Password awal saat database pertama kali dibuat. */
export const SEED_PASSWORD = process.env.ADMIN_SEED_PASSWORD?.trim()
  ? process.env.ADMIN_SEED_PASSWORD.trim()
  : randomBytes(12).toString("base64url");

if (!process.env.ADMIN_SEED_PASSWORD?.trim()) {
  console.warn(
    `[BEQYSARI] ADMIN_SEED_PASSWORD belum diisi. Password awal dibuat otomatis: ${SEED_PASSWORD}`,
  );
}

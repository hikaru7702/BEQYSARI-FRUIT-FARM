import { BizError } from "./services";
import { getDb, nowIso, audit } from "./db";
import {
  DEFAULT_PASSWORD, PASSWORD_SETTING_KEY, hashPassword, verifyPasswordHash,
} from "./crypto";

export interface PasswordRecord {
  hash: string;
  updatedAt: string;
  isDefault: boolean;
}

/**
 * Ambil kata sandi aplikasi. Jika belum ada (database lama / pertama kali),
 * dibuat otomatis dari ADMIN_SEED_PASSWORD di environment (lihat .env.example).
 */
export function getPasswordRecord(): PasswordRecord {
  const db = getDb();
  let row = db.prepare("SELECT value, updated_at FROM app_settings WHERE key = ?").get(PASSWORD_SETTING_KEY) as
    | { value: string; updated_at: string }
    | undefined;
  if (!row) {
    const t = nowIso();
    const hash = hashPassword(DEFAULT_PASSWORD);
    db.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES (?,?,?)")
      .run(PASSWORD_SETTING_KEY, hash, t);
    row = { value: hash, updated_at: t };
  }
  return {
    hash: row.value,
    updatedAt: row.updated_at,
    isDefault: verifyPasswordHash(DEFAULT_PASSWORD, row.value),
  };
}

export function verifyAdminPassword(password: string): boolean {
  return verifyPasswordHash(password, getPasswordRecord().hash);
}

/** Ubah kata sandi setelah memvalidasi yang lama. */
export function changeAdminPassword(currentPassword: string, newPassword: string, actorId: string) {
  if (!verifyAdminPassword(currentPassword)) {
    throw new BizError("Password lama tidak sesuai", "INVALID_PASSWORD", 401);
  }
  if (newPassword.length < 6) {
    throw new BizError("Password baru minimal 6 karakter", "WEAK_PASSWORD", 400);
  }
  if (newPassword === currentPassword) {
    throw new BizError("Password baru harus berbeda dari password lama", "SAME_PASSWORD", 400);
  }
  const db = getDb();
  const hash = hashPassword(newPassword);
  const updatedAt = nowIso();
  db.prepare("UPDATE app_settings SET value = ?, updated_at = ? WHERE key = ?")
    .run(hash, updatedAt, PASSWORD_SETTING_KEY);
  audit({ actorId, action: "PASSWORD_CHANGED", entityType: "app_settings", entityId: PASSWORD_SETTING_KEY });
  return { changedAt: updatedAt, isDefault: false };
}

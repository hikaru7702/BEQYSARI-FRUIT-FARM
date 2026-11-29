import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { isGmailEmail, upsertGoogleCustomer, type WebCustomer } from "./customer";
import { getDb, newId, nowIso } from "./db";
import { BizError } from "./services";

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const otpSecret = () => process.env.OTP_SECRET ?? process.env.SESSION_SECRET ?? "ubah-secret-ini-di-produksi";

type OtpRow = {
  id: string;
  email: string;
  code_hash: string;
  expires_at: string;
  attempts: number;
  consumed_at: string | null;
};

export interface OtpChallenge {
  email: string;
  expiresAt: string;
  delivery: "EMAIL" | "DEMO";
  /** Hanya diisi ketika SMTP belum dikonfigurasi, supaya alur tetap bisa diuji di localhost. */
  demoCode?: string;
}

function hashCode(email: string, code: string): string {
  return createHmac("sha256", otpSecret()).update(`${email}:${code}`).digest("hex");
}

function codeMatches(row: OtpRow, code: string): boolean {
  const expected = Buffer.from(row.code_hash, "hex");
  const actual = Buffer.from(hashCode(row.email, code), "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Kirim OTP lewat SMTP; kembali false bila kredensial SMTP belum diisi (mode demo). */
async function deliverOtp(email: string, name: string, code: string): Promise<boolean> {
  const user = process.env.SMTP_EMAIL;
  const pass = process.env.SMTP_APP_PASSWORD;
  if (!user || !pass) return false;

  const nodemailer = await import("nodemailer");
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT ?? 465),
    secure: (process.env.SMTP_SECURE ?? "true") !== "false",
    auth: { user, pass },
  });
  await transport.sendMail({
    from: process.env.SMTP_FROM ?? user,
    to: email,
    subject: "Kode verifikasi BEQYSARI FRUIT FARM",
    text: `Halo ${name},\n\nKode verifikasi Anda adalah ${code}. Kode berlaku selama 10 menit.\n\nJika Anda tidak meminta kode ini, abaikan email ini.`,
    html: `<p>Halo <strong>${escapeHtml(name)}</strong>,</p><p>Kode verifikasi Anda: <strong style="font-size:24px;letter-spacing:6px">${code}</strong></p><p>Kode berlaku selama 10 menit. Jika Anda tidak meminta kode ini, abaikan email ini.</p>`,
  });
  return true;
}

/** Buat OTP 6 digit, simpan hash-nya, dan kirim lewat SMTP atau kembalikan kode demo. */
export async function requestGmailOtp(input: {
  name: string;
  email: string;
  address: string;
}): Promise<OtpChallenge> {
  const email = input.email.trim().toLowerCase();
  if (!isGmailEmail(email)) throw new BizError("Gunakan email Gmail / Google", "INVALID_GMAIL", 400);
  if (input.name.trim().length < 2) throw new BizError("Nama lengkap wajib diisi", "INVALID_NAME", 400);
  if (input.address.trim().length < 5) throw new BizError("Alamat lengkap wajib diisi", "INVALID_ADDRESS", 400);

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const sent = await deliverOtp(email, input.name.trim(), code);
  const t = nowIso();
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  const db = getDb();
  db.transaction(() => {
    // Kode lama untuk email yang sama tidak boleh dipakai lagi.
    db.prepare("UPDATE customer_otps SET consumed_at = ? WHERE email = ? AND consumed_at IS NULL").run(t, email);
    db.prepare(
      `INSERT INTO customer_otps (id, email, code_hash, expires_at, attempts, consumed_at, created_at)
       VALUES (?,?,?,?,0,NULL,?)`,
    ).run(newId(), email, hashCode(email, code), expiresAt, t);
  })();

  return {
    email,
    expiresAt,
    delivery: sent ? "EMAIL" : "DEMO",
    ...(sent ? {} : { demoCode: code }),
  };
}

/** Cocokkan OTP; setelah valid, akun Gmail dibuat/diperbarui dan siap disimpan sebagai sesi. */
export function verifyGmailOtp(input: {
  name: string;
  email: string;
  address: string;
  code: string;
}): WebCustomer {
  const email = input.email.trim().toLowerCase();
  const code = input.code.trim();
  if (!isGmailEmail(email)) throw new BizError("Gunakan email Gmail / Google", "INVALID_GMAIL", 400);
  if (!/^\d{6}$/.test(code)) throw new BizError("Kode OTP harus 6 digit angka", "INVALID_OTP", 400);

  const db = getDb();
  const row = db.prepare(
    "SELECT * FROM customer_otps WHERE email = ? ORDER BY rowid DESC LIMIT 1",
  ).get(email) as OtpRow | undefined;
  if (!row) throw new BizError("Kode OTP belum diminta untuk email ini", "OTP_NOT_FOUND", 400);
  if (row.consumed_at) throw new BizError("Kode OTP sudah dipakai. Silakan minta kode baru.", "OTP_USED", 409);
  if (Date.parse(row.expires_at) <= Date.now()) {
    throw new BizError("Kode OTP sudah kedaluwarsa. Silakan minta kode baru.", "OTP_EXPIRED", 400);
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    throw new BizError("Terlalu banyak percobaan. Silakan minta kode baru.", "OTP_TOO_MANY_ATTEMPTS", 429);
  }
  if (!codeMatches(row, code)) {
    db.prepare("UPDATE customer_otps SET attempts = attempts + 1 WHERE id = ?").run(row.id);
    throw new BizError("Kode OTP salah", "INVALID_OTP", 400);
  }

  const consumed = db.prepare(
    "UPDATE customer_otps SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL",
  ).run(nowIso(), row.id);
  if (!consumed.changes) throw new BizError("Kode OTP sudah dipakai", "OTP_USED", 409);

  return upsertGoogleCustomer({ name: input.name, email, address: input.address });
}

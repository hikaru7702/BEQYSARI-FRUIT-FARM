import { hashPassword, verifyPasswordHash } from "./crypto";
import { audit, getDb, newId, nowIso } from "./db";
import { BizError } from "./services";

export interface WebCustomer {
  id: string;
  name: string;
  email: string;
  address: string;
  provider: "WEBSITE" | "GOOGLE";
  createdAt: string;
  updatedAt: string;
}

type CustomerRow = {
  id: string;
  name: string;
  email: string;
  password_hash: string | null;
  address: string;
  provider: "WEBSITE" | "GOOGLE";
  created_at: string;
  updated_at: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GMAIL_RE = /^[^@\s]+@(gmail|googlemail)\.com$/i;

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Dipakai bersama handler OTP agar aturan email Gmail hanya ada satu sumber. */
export function isGmailEmail(value: string): boolean {
  return GMAIL_RE.test(normalizeEmail(value));
}

function publicCustomer(row: CustomerRow): WebCustomer {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    address: row.address,
    provider: row.provider,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validateProfile(name: string, email: string, address: string) {
  if (name.trim().length < 2) throw new BizError("Nama lengkap wajib diisi", "INVALID_NAME", 400);
  if (!EMAIL_RE.test(email)) throw new BizError("Format email tidak valid", "INVALID_EMAIL", 400);
  if (address.trim().length < 5) throw new BizError("Alamat lengkap wajib diisi untuk pengiriman", "INVALID_ADDRESS", 400);
}

/** Samakan dengan tabel customers agar booking tetap memakai foreign key yang ada. */
function syncCustomerRecord(db: ReturnType<typeof getDb>, row: Pick<CustomerRow, "id" | "name" | "email" | "address">) {
  const existing = db.prepare("SELECT id FROM customers WHERE id = ?").get(row.id);
  if (existing) {
    db.prepare("UPDATE customers SET name = ?, address = ? WHERE id = ?").run(row.name, row.address, row.id);
  } else {
    db.prepare("INSERT INTO customers (id, user_id, name, phone, address, created_at) VALUES (?,NULL,?,?,?,?)")
      .run(row.id, row.name, row.email, row.address, nowIso());
  }
}

export function getCustomerById(id: string): WebCustomer | null {
  const row = getDb().prepare("SELECT * FROM web_customers WHERE id = ?").get(id) as CustomerRow | undefined;
  return row ? publicCustomer(row) : null;
}

export function registerWebsiteCustomer(input: {
  name: string;
  email: string;
  password: string;
  address: string;
}): WebCustomer {
  const email = normalizeEmail(input.email);
  validateProfile(input.name, email, input.address);
  if (input.password.length < 6) throw new BizError("Password minimal 6 karakter", "WEAK_PASSWORD", 400);

  const db = getDb();
  const duplicate = db.prepare("SELECT id FROM web_customers WHERE email = ?").get(email);
  if (duplicate) throw new BizError("Email sudah terdaftar. Silakan login.", "EMAIL_EXISTS", 409);

  const id = newId();
  const t = nowIso();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO web_customers (id, name, email, password_hash, address, provider, created_at, updated_at)
       VALUES (?,?,?,?,?,'WEBSITE',?,?)`,
    ).run(id, input.name.trim(), email, hashPassword(input.password), input.address.trim(), t, t);
    syncCustomerRecord(db, { id, name: input.name.trim(), email, address: input.address.trim() });
    audit({ actorId: "usr-publik", action: "WEB_CUSTOMER_REGISTERED", entityType: "WEB_CUSTOMER", entityId: id });
  })();
  return getCustomerById(id)!;
}

export function loginWebsiteCustomer(emailInput: string, password: string): WebCustomer {
  const email = normalizeEmail(emailInput);
  const row = getDb().prepare("SELECT * FROM web_customers WHERE email = ?").get(email) as CustomerRow | undefined;
  if (!row || !row.password_hash || !verifyPasswordHash(password, row.password_hash)) {
    throw new BizError("Email atau password salah", "INVALID_CREDENTIALS", 401);
  }
  const db = getDb();
  syncCustomerRecord(db, row);
  return publicCustomer(row);
}

export function upsertGoogleCustomer(input: { name: string; email: string; address: string }): WebCustomer {
  const email = normalizeEmail(input.email);
  if (!GMAIL_RE.test(email)) throw new BizError("Gunakan email Gmail / Google", "INVALID_GMAIL", 400);
  validateProfile(input.name, email, input.address);

  const db = getDb();
  const existing = db.prepare("SELECT * FROM web_customers WHERE email = ?").get(email) as CustomerRow | undefined;
  const id = existing?.id ?? newId();
  const t = nowIso();
  db.transaction(() => {
    if (existing) {
      db.prepare("UPDATE web_customers SET name = ?, address = ?, provider = 'GOOGLE', updated_at = ? WHERE id = ?")
        .run(input.name.trim(), input.address.trim(), t, id);
    } else {
      db.prepare(
        `INSERT INTO web_customers (id, name, email, password_hash, address, provider, created_at, updated_at)
         VALUES (?,?,?,NULL,?,'GOOGLE',?,?)`,
      ).run(id, input.name.trim(), email, input.address.trim(), t, t);
    }
    syncCustomerRecord(db, { id, name: input.name.trim(), email, address: input.address.trim() });
    audit({ actorId: "usr-publik", action: "WEB_CUSTOMER_GOOGLE", entityType: "WEB_CUSTOMER", entityId: id });
  })();
  return getCustomerById(id)!;
}

/** Form website: login bila email sudah ada, daftar otomatis bila belum. */
export function submitWebsiteCustomer(input: {
  name: string;
  email: string;
  password: string;
  address: string;
}): WebCustomer {
  const email = normalizeEmail(input.email);
  const existing = getDb().prepare("SELECT id FROM web_customers WHERE email = ?").get(email);
  return existing
    ? loginWebsiteCustomer(email, input.password)
    : registerWebsiteCustomer(input);
}

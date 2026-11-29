import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export const NOW_SQL = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
export const nowIso = () => new Date().toISOString();
export const newId = () => randomUUID();

type Db = Database.Database;

const globalForDb = globalThis as unknown as { __blueprintDb?: Db };

function createDb(): Db {
  const file = process.env.DATABASE_PATH
    ? path.resolve(process.env.DATABASE_PATH)
    : path.join(process.cwd(), "data", "blueprint.db");
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  migrate(db);
  seed(db);
  seedFruits(db);
  syncLegacyCatalog(db);
  return db;
}

export function getDb(): Db {
  if (!globalForDb.__blueprintDb) globalForDb.__blueprintDb = createDb();
  return globalForDb.__blueprintDb;
}

function migrate(db: Db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('PUBLIC','CASHIER','ADMIN','MANAGER','ACCOUNTANT')),
      name TEXT NOT NULL, phone TEXT UNIQUE, email TEXT UNIQUE, password_hash TEXT, otp_secret TEXT,
      two_fa_enabled INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), name TEXT NOT NULL, phone TEXT NOT NULL,
      address TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS web_customers (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      password_hash TEXT, address TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'WEBSITE' CHECK (provider IN ('WEBSITE','GOOGLE')),
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS customer_otps (
      id TEXT PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      consumed_at TEXT, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS customer_otps_email_idx ON customer_otps(email, created_at DESC);
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('TELUR','AYAM','BUAH-BUAHAN')), description TEXT, image_url TEXT,
      is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id), sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL, grade TEXT, unit TEXT NOT NULL CHECK (unit IN ('KG','TRAY','BUTIR','EKOR','PACK')),
      weight_kg REAL, base_price REAL NOT NULL CHECK (base_price >= 0), is_active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS price_lists (
      id TEXT PRIMARY KEY, variant_id TEXT NOT NULL REFERENCES product_variants(id),
      channel TEXT NOT NULL CHECK (channel IN ('PUBLIC','WHOLESALE','POS')), price REAL NOT NULL CHECK (price >= 0),
      effective_from TEXT NOT NULL, effective_to TEXT,
      UNIQUE (variant_id, channel, effective_from)
    );
    CREATE TABLE IF NOT EXISTS inventory_lots (
      id TEXT PRIMARY KEY, variant_id TEXT NOT NULL REFERENCES product_variants(id), lot_no TEXT NOT NULL,
      qty_on_hand REAL NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
      cost_per_unit REAL NOT NULL CHECK (cost_per_unit >= 0), received_at TEXT NOT NULL, expired_at TEXT,
      UNIQUE (variant_id, lot_no)
    );
    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY, lot_id TEXT NOT NULL REFERENCES inventory_lots(id),
      movement_type TEXT NOT NULL CHECK (movement_type IN ('IN_PURCHASE','OUT_SALE','OUT_SHRINK','ADJUST_IN','ADJUST_OUT','IN_RETURN')),
      qty REAL NOT NULL CHECK (qty > 0), reason_code TEXT NOT NULL, ref_type TEXT NOT NULL, ref_id TEXT NOT NULL,
      user_id TEXT REFERENCES users(id), created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cashier_shifts (
      id TEXT PRIMARY KEY, cashier_id TEXT NOT NULL REFERENCES users(id), opened_at TEXT NOT NULL,
      closed_at TEXT, opening_cash REAL NOT NULL CHECK (opening_cash >= 0), closing_cash REAL,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')), opened_by TEXT NOT NULL REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS sales_transactions (
      id TEXT PRIMARY KEY, client_txn_id TEXT NOT NULL UNIQUE,
      shift_id TEXT NOT NULL REFERENCES cashier_shifts(id), cashier_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'PENDING_SYNC' CHECK (status IN ('PENDING_SYNC','SYNCED','VOIDED','REFUNDED')),
      payment_method TEXT NOT NULL, subtotal REAL NOT NULL CHECK (subtotal >= 0),
      discount REAL NOT NULL DEFAULT 0 CHECK (discount >= 0), total REAL NOT NULL CHECK (total >= 0),
      created_at TEXT NOT NULL, synced_at TEXT, CHECK (total = subtotal - discount)
    );
    CREATE TABLE IF NOT EXISTS sales_lines (
      id TEXT PRIMARY KEY, txn_id TEXT NOT NULL REFERENCES sales_transactions(id),
      variant_id TEXT NOT NULL REFERENCES product_variants(id), lot_id TEXT NOT NULL REFERENCES inventory_lots(id),
      qty REAL NOT NULL CHECK (qty > 0), unit_price REAL NOT NULL CHECK (unit_price >= 0),
      line_total REAL NOT NULL CHECK (line_total >= 0)
    );
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY, ref_type TEXT NOT NULL CHECK (ref_type IN ('SALES','BOOKING')), ref_id TEXT NOT NULL,
      method TEXT NOT NULL, amount REAL NOT NULL CHECK (amount > 0),
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','FAILED','REFUNDED')),
      gateway TEXT, gateway_ref TEXT, proof_url TEXT, verified_by TEXT REFERENCES users(id),
      verified_at TEXT, created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS payments_gateway_ref_uq ON payments(gateway, gateway_ref) WHERE gateway_ref IS NOT NULL;
    CREATE TABLE IF NOT EXISTS booking_rules (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, dp_mode TEXT NOT NULL, dp_value REAL NOT NULL DEFAULT 0,
      payment_deadline_hours INTEGER NOT NULL CHECK (payment_deadline_hours > 0),
      auto_cancel_if_unpaid INTEGER NOT NULL DEFAULT 1, refund_policy TEXT NOT NULL DEFAULT 'NON_REFUNDABLE',
      is_active INTEGER NOT NULL DEFAULT 1, updated_by TEXT REFERENCES users(id), updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, customer_id TEXT NOT NULL REFERENCES customers(id),
      rule_id TEXT NOT NULL REFERENCES booking_rules(id),
      status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (status IN ('PENDING_PAYMENT','DP_PAID','PAID','CONFIRMED','FULFILLED','EXPIRED','CANCELLED')),
      total REAL NOT NULL CHECK (total >= 0), dp_amount REAL NOT NULL DEFAULT 0 CHECK (dp_amount >= 0),
      paid_amount REAL NOT NULL DEFAULT 0 CHECK (paid_amount >= 0), deadline TEXT NOT NULL, event_date TEXT,
      preferred_payment_method TEXT NOT NULL DEFAULT 'QRIS' CHECK (preferred_payment_method IN ('QRIS','CASH','DANA')),
      notes TEXT, confirmed_by TEXT REFERENCES users(id), fulfilled_at TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS booking_items (
      id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id),
      variant_id TEXT NOT NULL REFERENCES product_variants(id), qty REAL NOT NULL CHECK (qty > 0),
      unit_price REAL NOT NULL CHECK (unit_price >= 0), line_total REAL NOT NULL CHECK (line_total >= 0)
    );
    CREATE TABLE IF NOT EXISTS stock_reservations (
      id TEXT PRIMARY KEY, variant_id TEXT NOT NULL REFERENCES product_variants(id),
      booking_id TEXT NOT NULL REFERENCES bookings(id), qty REAL NOT NULL CHECK (qty > 0),
      expires_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','CONSUMED','RELEASED')),
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS qr_codes (
      id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK (kind IN ('PRODUCT','STALL','CAMPAIGN')), ref_id TEXT,
      expires_at TEXT, is_active INTEGER NOT NULL DEFAULT 1, scan_count INTEGER NOT NULL DEFAULT 0,
      created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS qr_scans (
      id TEXT PRIMARY KEY, qr_id TEXT NOT NULL REFERENCES qr_codes(id), scanned_by TEXT REFERENCES users(id),
      scanned_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS idempotency_keys (
      scope TEXT NOT NULL, key TEXT NOT NULL, request_hash TEXT NOT NULL,
      response_status INTEGER, response_body TEXT, created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
      PRIMARY KEY (scope, key)
    );
    CREATE TABLE IF NOT EXISTS accounts (
      code TEXT PRIMARY KEY, name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('ASSET','LIABILITY','EQUITY','REVENUE','CONTRA_REVENUE','EXPENSE')),
      parent_code TEXT REFERENCES accounts(code), is_active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS period_locks (
      period_code TEXT PRIMARY KEY, closed_at TEXT NOT NULL, closed_by TEXT NOT NULL REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY, entry_date TEXT NOT NULL, description TEXT NOT NULL, ref_type TEXT NOT NULL,
      ref_id TEXT NOT NULL, reversal_of TEXT REFERENCES journal_entries(id), period_code TEXT NOT NULL,
      created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS journal_entry_once_uq
      ON journal_entries(ref_type, ref_id) WHERE reversal_of IS NULL;
    CREATE TABLE IF NOT EXISTS journal_lines (
      id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES journal_entries(id),
      line_no INTEGER NOT NULL, account_code TEXT NOT NULL REFERENCES accounts(code),
      debit REAL NOT NULL DEFAULT 0 CHECK (debit >= 0), credit REAL NOT NULL DEFAULT 0 CHECK (credit >= 0),
      CHECK (debit > 0 OR credit > 0), UNIQUE (entry_id, line_no)
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, occurred_at TEXT NOT NULL, actor_id TEXT REFERENCES users(id),
      action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT, before_data TEXT, after_data TEXT,
      ip TEXT, user_agent TEXT
    );
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_by TEXT REFERENCES users(id), updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_variant_product ON product_variants(product_id);
    CREATE INDEX IF NOT EXISTS idx_lots_fifo ON inventory_lots(variant_id, received_at);
    CREATE INDEX IF NOT EXISTS idx_movements_ref ON stock_movements(ref_type, ref_id);
    CREATE INDEX IF NOT EXISTS idx_sales_lines_txn ON sales_lines(txn_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status, deadline);
    CREATE INDEX IF NOT EXISTS idx_reservations_expiry ON stock_reservations(status, expires_at);
    CREATE INDEX IF NOT EXISTS idx_reservations_variant ON stock_reservations(variant_id, status);
    CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines(account_code);
    CREATE INDEX IF NOT EXISTS idx_journal_entries_period ON journal_entries(period_code, entry_date);
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id, occurred_at DESC);

    DROP VIEW IF EXISTS v_stock_availability;
    CREATE VIEW v_stock_availability AS
    WITH on_hand AS (
      SELECT variant_id, SUM(qty_on_hand) AS qty FROM inventory_lots GROUP BY variant_id
    ), reserved AS (
      SELECT variant_id, SUM(qty) AS qty FROM stock_reservations
      WHERE status = 'ACTIVE' AND expires_at > ${NOW_SQL} GROUP BY variant_id
    )
    SELECT v.id AS variant_id,
      COALESCE(o.qty, 0) AS on_hand,
      COALESCE(r.qty, 0) AS reserved,
      ROUND(COALESCE(o.qty, 0) - COALESCE(r.qty, 0), 3) AS available,
      CASE WHEN COALESCE(o.qty, 0) - COALESCE(r.qty, 0) <= 0 THEN 'HABIS'
           WHEN COALESCE(o.qty, 0) - COALESCE(r.qty, 0) < 10 THEN 'TERBATAS'
           ELSE 'TERSEDIA' END AS public_status
    FROM product_variants v
    LEFT JOIN on_hand o ON o.variant_id = v.id
    LEFT JOIN reserved r ON r.variant_id = v.id;
  `);

  // Migrasi ringan untuk database yang sudah dibuat sebelum kolom metode bayar ada.
  const bookingColumns = db.prepare("PRAGMA table_info(bookings)").all() as Array<{ name: string }>;
  if (!bookingColumns.some((column) => column.name === "preferred_payment_method")) {
    db.exec("ALTER TABLE bookings ADD COLUMN preferred_payment_method TEXT NOT NULL DEFAULT 'QRIS'");
  }
  if (!bookingColumns.some((column) => column.name === "delivery_address")) {
    db.exec("ALTER TABLE bookings ADD COLUMN delivery_address TEXT");
  }
  db.prepare("UPDATE accounts SET name = ? WHERE code = '1020'").run("Bank / E-Wallet / Gateway");

  // Database lama masih punya CHECK (category IN ('TELUR','AYAM')). SQLite tidak bisa
  // mengubah CHECK langsung, jadi tabel products dibangun ulang sekali saja.
  const productsDdl = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'products'").get() as { sql: string } | undefined)?.sql ?? "";
  if (productsDdl && !productsDdl.includes("BUAH-BUAHAN")) {
    db.pragma("foreign_keys = OFF");
    try {
      const rebuild = db.transaction(() => {
        db.exec(`
          CREATE TABLE products_v2 (
            id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
            category TEXT NOT NULL CHECK (category IN ('TELUR','AYAM','BUAH-BUAHAN')),
            description TEXT, image_url TEXT,
            is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
          );
          INSERT INTO products_v2 (id, sku, name, category, description, image_url, is_active, created_at, updated_at)
            SELECT id, sku, name, category, description, image_url, is_active, created_at, updated_at FROM products;
          DROP TABLE products;
          ALTER TABLE products_v2 RENAME TO products;
        `);
      });
      rebuild();
    } finally {
      db.pragma("foreign_keys = ON");
    }
    if ((db.pragma("foreign_key_check") as unknown[]).length > 0) {
      throw new Error("Migrasi kategori produk gagal: foreign key tidak valid");
    }
  }
}

function seed(db: Db) {
  const count = (db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n;
  if (count > 0) return;

  const t = nowIso();
  const run = db.transaction(() => {
    const user = db.prepare(
      `INSERT INTO users (id, role, name, phone, email, two_fa_enabled, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    );
    user.run("usr-publik", "PUBLIC", "Pembeli Demo", "081200000001", "pembeli@demo.local", 0, t, t);
    user.run("usr-kasir", "CASHIER", "Kasir Demo", "081200000002", "kasir@demo.local", 0, t, t);
    user.run("usr-admin", "ADMIN", "Admin Demo", "081200000003", "admin@demo.local", 1, t, t);
    user.run("usr-manajer", "MANAGER", "Manajer Demo", "081200000004", "manajer@demo.local", 1, t, t);
    user.run("usr-akuntan", "ACCOUNTANT", "Akuntan Demo", "081200000005", "akuntan@demo.local", 1, t, t);

    db.prepare(`INSERT INTO customers (id, user_id, name, phone, address, created_at) VALUES (?,?,?,?,?,?)`)
      .run("cust-1", "usr-publik", "Pembeli Demo", "081200000001", "Jl. Pasar No. 1", t);

    const product = db.prepare(
      `INSERT INTO products (id, sku, name, category, description, image_url, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`,
    );
    product.run("prd-telur-a", "TLR-KUB", "Telur Ayam Kampung KUB", "TELUR", "Telur ayam kampung KUB segar, dijual per kg.", "", t, t);
    product.run("prd-telur-b", "TLR-ENTOK", "Telur Entok Manila Putih", "TELUR", "Telur entok Manila putih segar, dijual per butir.", "", t, t);
    product.run("prd-ayam-karkas", "DAG-KUB", "Daging Ayam Kampung KUB", "AYAM", "Daging ayam kampung KUB segar, dijual per kg.", "", t, t);
    product.run("prd-ayam-fillet", "DAG-ENTOK", "Daging Entok Manila Putih", "AYAM", "Daging entok Manila putih segar, dijual per kg.", "", t, t);

    const variant = db.prepare(
      `INSERT INTO product_variants (id, product_id, sku, name, grade, unit, weight_kg, base_price, is_active)
       VALUES (?,?,?,?,?,?,?,?,1)`,
    );
    variant.run("var-telur-a", "prd-telur-a", "TLR-KUB-KG", "Telur Ayam Kampung KUB / kg", "A", "KG", 1, 42000);
    variant.run("var-telur-b", "prd-telur-b", "TLR-ENTOK-BTR", "Telur Entok Manila Putih / butir", "A", "BUTIR", 0.1, 3500);
    variant.run("var-karkas", "prd-ayam-karkas", "DAG-KUB-KG", "Daging Ayam Kampung KUB / kg", "A", "KG", 1, 65000);
    variant.run("var-fillet", "prd-ayam-fillet", "DAG-ENTOK-KG", "Daging Entok Manila Putih / kg", "A", "KG", 1, 55000);

    const price = db.prepare(
      `INSERT INTO price_lists (id, variant_id, channel, price, effective_from) VALUES (?,?,?,?,?)`,
    );
    const prices: Array<[string, string, number]> = [
      ["var-telur-a", "PUBLIC", 42000], ["var-telur-a", "POS", 42000], ["var-telur-a", "WHOLESALE", 38000],
      ["var-telur-b", "PUBLIC", 3500], ["var-telur-b", "POS", 3500], ["var-telur-b", "WHOLESALE", 3000],
      ["var-karkas", "PUBLIC", 65000], ["var-karkas", "POS", 65000], ["var-karkas", "WHOLESALE", 58000],
      ["var-fillet", "PUBLIC", 55000], ["var-fillet", "POS", 55000], ["var-fillet", "WHOLESALE", 48000],
    ];
    prices.forEach(([variantId, channel, amount], i) =>
      price.run(`pl-${i + 1}`, variantId, channel, amount, t),
    );

    const lot = db.prepare(
      `INSERT INTO inventory_lots (id, variant_id, lot_no, qty_on_hand, cost_per_unit, received_at)
       VALUES (?,?,?,?,?,?)`,
    );
    lot.run("lot-telur-a-001", "var-telur-a", "TLR-KUB-001", 120, 18000, "2026-11-01T07:00:00.000Z");
    lot.run("lot-telur-a-002", "var-telur-a", "TLR-KUB-002", 60, 19000, "2026-11-10T07:00:00.000Z");
    // Nilai lot dipertahankan Rp9.600.000 agar jurnal pembuka tetap seimbang.
    lot.run("lot-telur-b-001", "var-telur-b", "TLR-ENTOK-001", 4800, 2000, "2026-11-02T07:00:00.000Z");
    lot.run("lot-karkas-001", "var-karkas", "DAG-KUB-001", 80, 31000, "2026-11-03T07:00:00.000Z");
    lot.run("lot-fillet-001", "var-fillet", "DAG-ENTOK-001", 45, 50000, "2026-11-05T07:00:00.000Z");

    const rule = db.prepare(
      `INSERT INTO booking_rules (id, name, dp_mode, dp_value, payment_deadline_hours, auto_cancel_if_unpaid, refund_policy, updated_at)
       VALUES (?,?,?,?,?,?,?,?)`,
    );
    rule.run("rule-fixed", "DP Tetap 100rb", "FIXED_AMOUNT", 100000, 24, 1, "NON_REFUNDABLE", t);
    rule.run("rule-percent", "DP 30%", "PERCENTAGE", 30, 24, 1, "NON_REFUNDABLE", t);
    rule.run("rule-full", "Wajib Lunas", "FULL_PAYMENT_REQUIRED", 0, 12, 1, "REFUNDABLE", t);

    const qr = db.prepare(
      `INSERT INTO qr_codes (id, code, kind, ref_id, is_active, created_by, created_at) VALUES (?,?,?,?,1,?,?)`,
    );
    qr.run("qr-telur-a", "TELUR-KUB", "PRODUCT", "prd-telur-a", "usr-admin", t);
    qr.run("qr-telur-b", "TELUR-ENTOK", "PRODUCT", "prd-telur-b", "usr-admin", t);
    qr.run("qr-karkas", "DAGING-KUB", "PRODUCT", "prd-ayam-karkas", "usr-admin", t);
    qr.run("qr-fillet", "DAGING-ENTOK", "PRODUCT", "prd-ayam-fillet", "usr-admin", t);

    const accountRows: Array<[string, string, string]> = [
      ["1010", "Kas", "ASSET"], ["1020", "Bank / Gateway", "ASSET"], ["1030", "Piutang Usaha", "ASSET"],
      ["1040", "Persediaan Telur", "ASSET"], ["1050", "Persediaan Daging", "ASSET"], ["1060", "Persediaan Bahan Baku", "ASSET"],
      ["2010", "Utang Usaha", "LIABILITY"], ["2020", "Uang Muka Pelanggan", "LIABILITY"], ["3010", "Modal", "EQUITY"],
      ["4010", "Penjualan Telur", "REVENUE"], ["4020", "Penjualan Daging", "REVENUE"], ["4030", "Potongan Penjualan", "CONTRA_REVENUE"],
      ["4040", "PPN Keluaran", "LIABILITY"], ["5010", "HPP Telur", "EXPENSE"], ["5020", "HPP Daging", "EXPENSE"],
      ["6010", "Beban Susut & Rusak", "EXPENSE"], ["6020", "Beban Opname Persediaan", "EXPENSE"],
      ["6030", "Beban Operasional", "EXPENSE"], ["7010", "Pendapatan Lain", "REVENUE"],
    ];
    const account = db.prepare(`INSERT INTO accounts (code, name, type, is_active) VALUES (?,?,?,1)`);
    accountRows.forEach(([code, name, type]) => account.run(code, name, type));

    // Saldo awal persediaan seed agar neraca seimbang sejak hari pertama.
    insertJournal(db, {
      entry_date: t.slice(0, 10),
      description: "Saldo awal persediaan (data contoh)",
      ref_type: "OPENING",
      ref_id: "seed-opening",
      lines: [
        { account_code: "1040", debit: 3300000, credit: 0 },
        { account_code: "1040", debit: 9600000, credit: 0 },
        { account_code: "1050", debit: 2480000, credit: 0 },
        { account_code: "1050", debit: 2250000, credit: 0 },
        { account_code: "3010", debit: 0, credit: 17630000 },
      ],
    }, "usr-admin");

    const setting = db.prepare(`INSERT INTO app_settings (key, value, updated_at) VALUES (?,?,?)`);
    setting.run("allow_negative_stock", "false", t);
    setting.run("rounding.mode", "CEIL_TO_RUPIAH", t);
    setting.run("stock.low_threshold_kg", "10", t);
  });
  run();
}

/**
 * Data kategori BUAH-BUAHAN. Dijalankan idempoten untuk database baru maupun lama
 * karena seed() berhenti lebih awal ketika users sudah terisi.
 */
function seedFruits(db: Db) {
  const t = nowIso();
  const receivedAt = "2026-11-12T07:00:00.000Z";
  const run = db.transaction(() => {
    const product = db.prepare(
      `INSERT OR IGNORE INTO products (id, sku, name, category, description, image_url, created_at, updated_at)
       VALUES (?,?,?,'BUAH-BUAHAN',?,'',?,?)`,
    );
    const fruitProducts: Array<[string, string, string, string]> = [
      ["prd-buah-jambu", "BUA-J", "Jambu Biji Merah", "Jambu biji merah segar pilihan, dipetik saat matang."],
      ["prd-buah-jeruk", "BUA-JR", "Jeruk Peras / Manis", "Jeruk manis segar, cocok untuk peras dan dikonsumsi langsung."],
      ["prd-buah-belimbing", "BUA-B", "Belimbing Segar", "Belimbing manis segar dengan tekstur renyah."],
      ["prd-buah-rambutan", "BUA-R", "Rambutan Rapiah", "Rambutan rapiah segar, kulit merah dan daging manis."],
    ];
    fruitProducts.forEach(([id, sku, name, description]) => product.run(id, sku, name, description, t, t));

    const variant = db.prepare(
      `INSERT OR IGNORE INTO product_variants (id, product_id, sku, name, grade, unit, weight_kg, base_price, is_active)
       VALUES (?,?,?,?,'A','KG',1,?,1)`,
    );
    const fruitVariants: Array<[string, string, string, string, number]> = [
      ["var-buah-jambu", "prd-buah-jambu", "BUA-J-KG", "Jambu Merah Segar / kg", 12000],
      ["var-buah-jeruk", "prd-buah-jeruk", "BUA-JR-KG", "Jeruk Segar / kg", 18000],
      ["var-buah-belimbing", "prd-buah-belimbing", "BUA-B-KG", "Belimbing Manis / kg", 15000],
      ["var-buah-rambutan", "prd-buah-rambutan", "BUA-R-KG", "Rambutan Rapiah / kg", 20000],
    ];
    fruitVariants.forEach(([id, productId, sku, name, price]) => variant.run(id, productId, sku, name, price));

    const price = db.prepare(
      `INSERT OR IGNORE INTO price_lists (id, variant_id, channel, price, effective_from) VALUES (?,?,?,?,?)`,
    );
    const fruitPrices: Array<[string, string, string, number]> = [
      ["pl-13", "var-buah-jambu", "PUBLIC", 12000], ["pl-14", "var-buah-jambu", "POS", 12000], ["pl-15", "var-buah-jambu", "WHOLESALE", 9500],
      ["pl-16", "var-buah-jeruk", "PUBLIC", 18000], ["pl-17", "var-buah-jeruk", "POS", 18000], ["pl-18", "var-buah-jeruk", "WHOLESALE", 15000],
      ["pl-19", "var-buah-belimbing", "PUBLIC", 15000], ["pl-20", "var-buah-belimbing", "POS", 15000], ["pl-21", "var-buah-belimbing", "WHOLESALE", 12000],
      ["pl-22", "var-buah-rambutan", "PUBLIC", 20000], ["pl-23", "var-buah-rambutan", "POS", 20000], ["pl-24", "var-buah-rambutan", "WHOLESALE", 17000],
    ];
    fruitPrices.forEach(([id, variantId, channel, amount]) => price.run(id, variantId, channel, amount, t));

    const lot = db.prepare(
      `INSERT OR IGNORE INTO inventory_lots (id, variant_id, lot_no, qty_on_hand, cost_per_unit, received_at)
       VALUES (?,?,?,?,?,?)`,
    );
    const fruitLots: Array<[string, string, string, number, number]> = [
      ["lot-buah-jambu-001", "var-buah-jambu", "BUA-J-001", 40, 7000],
      ["lot-buah-jeruk-001", "var-buah-jeruk", "BUA-JR-001", 50, 11000],
      ["lot-buah-belimbing-001", "var-buah-belimbing", "BUA-B-001", 35, 9000],
      ["lot-buah-rambutan-001", "var-buah-rambutan", "BUA-R-001", 30, 13000],
    ];
    fruitLots.forEach(([id, variantId, lotNo, qty, cost]) => lot.run(id, variantId, lotNo, qty, cost, receivedAt));

    const account = db.prepare(`INSERT OR IGNORE INTO accounts (code, name, type, is_active) VALUES (?,?,?,1)`);
    account.run("1070", "Persediaan Buah-buahan", "ASSET");
    account.run("4050", "Penjualan Buah-buahan", "REVENUE");
    account.run("5030", "HPP Buah-buahan", "EXPENSE");

    const openingExists = db.prepare(
      "SELECT 1 FROM journal_entries WHERE ref_type = 'OPENING' AND ref_id = 'seed-opening-buah'",
    ).get();
    const periodLocked = db.prepare("SELECT 1 FROM period_locks WHERE period_code = ?").get(t.slice(0, 7));
    if (!openingExists && !periodLocked) {
      insertJournal(db, {
        entry_date: t.slice(0, 10),
        description: "Saldo awal persediaan buah-buahan (data contoh)",
        ref_type: "OPENING",
        ref_id: "seed-opening-buah",
        lines: [
          { account_code: "1070", debit: 1535000, credit: 0 },
          { account_code: "3010", debit: 0, credit: 1535000 },
        ],
      }, "usr-admin");
    }
  });
  run();
}

/**
 * Samakan produk Telur/Daging lama dengan daftar produk baru tanpa mengganti ID.
 * ID dipertahankan supaya sales_lines, booking_items, stock_movements, dan QR scan
 * lama tetap terhubung; yang berubah hanya nama, SKU, satuan, harga, dan kode lot.
 * Dijalankan idempoten untuk database yang sudah berisi transaksi.
 */
function syncLegacyCatalog(db: Db) {
  const t = nowIso();
  const products: Array<[string, string, string, string]> = [
    ["prd-telur-a", "TLR-KUB", "Telur Ayam Kampung KUB", "Telur ayam kampung KUB segar, dijual per kg."],
    ["prd-telur-b", "TLR-ENTOK", "Telur Entok Manila Putih", "Telur entok Manila putih segar, dijual per butir."],
    ["prd-ayam-karkas", "DAG-KUB", "Daging Ayam Kampung KUB", "Daging ayam kampung KUB segar, dijual per kg."],
    ["prd-ayam-fillet", "DAG-ENTOK", "Daging Entok Manila Putih", "Daging entok Manila putih segar, dijual per kg."],
  ];
  const variants: Array<[string, string, string, string, number, number]> = [
    ["var-telur-a", "TLR-KUB-KG", "Telur Ayam Kampung KUB / kg", "KG", 1, 42000],
    ["var-telur-b", "TLR-ENTOK-BTR", "Telur Entok Manila Putih / butir", "BUTIR", 0.1, 3500],
    ["var-karkas", "DAG-KUB-KG", "Daging Ayam Kampung KUB / kg", "KG", 1, 65000],
    ["var-fillet", "DAG-ENTOK-KG", "Daging Entok Manila Putih / kg", "KG", 1, 55000],
  ];
  const prices: Array<[string, string, number]> = [
    ["var-telur-a", "PUBLIC", 42000], ["var-telur-a", "POS", 42000], ["var-telur-a", "WHOLESALE", 38000],
    ["var-telur-b", "PUBLIC", 3500], ["var-telur-b", "POS", 3500], ["var-telur-b", "WHOLESALE", 3000],
    ["var-karkas", "PUBLIC", 65000], ["var-karkas", "POS", 65000], ["var-karkas", "WHOLESALE", 58000],
    ["var-fillet", "PUBLIC", 55000], ["var-fillet", "POS", 55000], ["var-fillet", "WHOLESALE", 48000],
  ];
  const lots: Array<[string, string]> = [
    ["lot-telur-a-001", "TLR-KUB-001"], ["lot-telur-a-002", "TLR-KUB-002"],
    ["lot-telur-b-001", "TLR-ENTOK-001"], ["lot-karkas-001", "DAG-KUB-001"], ["lot-fillet-001", "DAG-ENTOK-001"],
  ];
  const qrs: Array<[string, string, string]> = [
    ["qr-telur-a", "TELUR-KUB", "prd-telur-a"], ["qr-telur-b", "TELUR-ENTOK", "prd-telur-b"],
    ["qr-karkas", "DAGING-KUB", "prd-ayam-karkas"], ["qr-fillet", "DAGING-ENTOK", "prd-ayam-fillet"],
  ];

  const run = db.transaction(() => {
    const productStmt = db.prepare(
      `UPDATE products SET sku = ?, name = ?, description = ?, updated_at = ?
       WHERE id = ? AND (sku <> ? OR name <> ? OR description <> ?)`,
    );
    for (const [id, sku, name, description] of products) {
      productStmt.run(sku, name, description, t, id, sku, name, description);
    }

    const variantStmt = db.prepare(
      `UPDATE product_variants SET sku = ?, name = ?, unit = ?, weight_kg = ?, base_price = ?
       WHERE id = ? AND (sku <> ? OR name <> ? OR unit <> ? OR base_price <> ?)`,
    );
    for (const [id, sku, name, unit, weight, price] of variants) {
      variantStmt.run(sku, name, unit, weight, price, id, sku, name, unit, price);
    }

    const findPrice = db.prepare(
      "SELECT id, price FROM price_lists WHERE variant_id = ? AND channel = ? ORDER BY effective_from DESC LIMIT 1",
    );
    const updatePrice = db.prepare("UPDATE price_lists SET price = ? WHERE id = ?");
    const insertPrice = db.prepare(
      "INSERT INTO price_lists (id, variant_id, channel, price, effective_from) VALUES (?,?,?,?,?)",
    );
    for (const [variantId, channel, amount] of prices) {
      const row = findPrice.get(variantId, channel) as { id: string; price: number } | undefined;
      if (row) {
        if (row.price !== amount) updatePrice.run(amount, row.id);
      } else {
        insertPrice.run(newId(), variantId, channel, amount, t);
      }
    }

    // Konversi lot telur entok dari tray lama ke butir sekali saja; total nilai
    // tetap Rp9.600.000 (4.800 butir × Rp2.000) seperti jurnal pembuka.
    db.prepare("UPDATE inventory_lots SET qty_on_hand = 4800, cost_per_unit = 2000 WHERE id = 'lot-telur-b-001' AND lot_no = 'TLR-B-001'").run();
    const lotStmt = db.prepare("UPDATE inventory_lots SET lot_no = ? WHERE id = ? AND lot_no <> ?");
    for (const [id, lotNo] of lots) lotStmt.run(lotNo, id, lotNo);

    const qrTaken = db.prepare("SELECT 1 FROM qr_codes WHERE code = ? AND id <> ?");
    const qrStmt = db.prepare("UPDATE qr_codes SET code = ? WHERE id = ? AND code <> ?");
    const qrInsert = db.prepare(
      "INSERT OR IGNORE INTO qr_codes (id, code, kind, ref_id, is_active, created_by, created_at) VALUES (?,?,'PRODUCT',?,1,NULL,?)",
    );
    for (const [id, code, refId] of qrs) {
      if (qrTaken.get(code, id)) continue;
      qrStmt.run(code, id, code);
      qrInsert.run(id, code, refId, t);
    }

    const accountStmt = db.prepare("UPDATE accounts SET name = ? WHERE code = ? AND name <> ?");
    for (const [code, name] of [
      ["1050", "Persediaan Daging"], ["4020", "Penjualan Daging"], ["5020", "HPP Daging"],
    ]) accountStmt.run(name, code, name);
  });
  run();
}

/** Catat audit (append-only secara konvensi aplikasi). */
export function audit(params: {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
}) {
  getDb()
    .prepare(
      `INSERT INTO audit_logs (occurred_at, actor_id, action, entity_type, entity_id, before_data, after_data)
       VALUES (?,?,?,?,?,?,?)`,
    )
    .run(
      nowIso(),
      params.actorId ?? null,
      params.action,
      params.entityType,
      params.entityId ?? null,
      params.before ? JSON.stringify(params.before) : null,
      params.after ? JSON.stringify(params.after) : null,
    );
}

/** Simpan satu jurnal beserta baris-barisnya; menolak periode tertutup. */
export function insertJournal(
  db: Db,
  entry: {
    id?: string;
    entry_date: string;
    description: string;
    ref_type: string;
    ref_id: string;
    lines: Array<{ account_code: string; debit: number; credit: number }>;
    reversal_of?: string | null;
  },
  actorId: string | null,
): string {
  const period = entry.entry_date.slice(0, 7);
  const locked = db.prepare("SELECT 1 FROM period_locks WHERE period_code = ?").get(period);
  if (locked) throw new Error(`PERIOD_CLOSED: periode ${period} sudah dikunci`);
  const debit = entry.lines.reduce((s, l) => s + l.debit, 0);
  const credit = entry.lines.reduce((s, l) => s + l.credit, 0);
  if (Math.abs(debit - credit) > 0.001) throw new Error(`Jurnal tidak balance: ${debit} vs ${credit}`);
  const id = entry.id ?? newId();
  db.prepare(
    `INSERT INTO journal_entries (id, entry_date, description, ref_type, ref_id, reversal_of, period_code, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  ).run(id, entry.entry_date, entry.description, entry.ref_type, entry.ref_id, entry.reversal_of ?? null, period, actorId, nowIso());
  const stmt = db.prepare(
    `INSERT INTO journal_lines (id, entry_id, line_no, account_code, debit, credit) VALUES (?,?,?,?,?,?)`,
  );
  entry.lines.forEach((l, i) => stmt.run(newId(), id, i + 1, l.account_code, l.debit, l.credit));
  return id;
}

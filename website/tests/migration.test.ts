import Database from "better-sqlite3";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// Simulasikan database produksi lama: tabel products dengan CHECK TELUR/AYAM saja.
const dir = mkdtempSync(path.join(tmpdir(), "bp-migration-test-"));
const file = path.join(dir, "legacy.db");
const raw = new Database(file);
raw.exec(`
  CREATE TABLE products (
    id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('TELUR','AYAM')),
    description TEXT, image_url TEXT,
    is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  INSERT INTO products (id, sku, name, category, description, image_url, created_at, updated_at)
    VALUES ('prd-legacy', 'LEG-1', 'Produk Lama', 'TELUR', '', '', '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z');
`);
raw.close();

process.env.DATABASE_PATH = file;
delete (globalThis as unknown as { __blueprintDb?: unknown }).__blueprintDb;
vi.resetModules();

const { getDb } = await import("../src/lib/db");
const { listCatalog } = await import("../src/lib/services");

describe("migrasi database lama ke kategori buah", () => {
  it("mengganti CHECK kategori tanpa kehilangan produk lama dan menambah empat buah", () => {
    const db = getDb();
    const ddl = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'products'").get() as { sql: string }).sql;
    expect(ddl).toContain("BUAH-BUAHAN");
    expect(db.prepare("SELECT name FROM products WHERE id = 'prd-legacy'").get()).toEqual({ name: "Produk Lama" });

    const fruits = listCatalog("PUBLIC").filter((i) => i.category === "BUAH-BUAHAN");
    expect(fruits).toHaveLength(4);
    expect(fruits.every((i) => i.status === "TERSEDIA")).toBe(true);
    expect(db.pragma("foreign_key_check") as unknown[]).toEqual([]);
  });
});

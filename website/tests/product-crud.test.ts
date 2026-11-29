import { beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "bp-product-crud-"));
process.env.DATABASE_PATH = path.join(dir, "products.db");

const { getDb } = await import("../src/lib/db");
const {
  createProduct, deleteProduct, listCatalog, listProducts, updateProduct,
} = await import("../src/lib/services");

beforeAll(() => {
  getDb(); // inisialisasi skema + seed
});

describe("CRUD produk", () => {
  it("membuat produk beserta varian dan harga katalog", () => {
    const { id, variantId } = createProduct({
      sku: "CRUD-TEST-1",
      name: "Produk Uji CRUD",
      category: "BUAH-BUAHAN",
      variantName: "Produk Uji CRUD / kg",
      unit: "KG",
      basePrice: 12345,
    });
    const row = listProducts().find((p) => p.id === id);
    expect(row?.variantId).toBe(variantId);
    expect(row?.basePrice).toBe(12345);
    expect(listCatalog("PUBLIC").some((c) => c.variantId === variantId && c.price === 12345)).toBe(true);
  });

  it("mengubah data produk, varian, dan harga katalog", () => {
    const before = listProducts().find((p) => p.sku === "CRUD-TEST-1")!;
    updateProduct({
      id: before.id,
      sku: "CRUD-TEST-2",
      name: "Produk Uji Diubah",
      category: "BUAH-BUAHAN",
      variantName: "Produk Uji Diubah / kg",
      unit: "KG",
      basePrice: 20000,
    });
    const after = listProducts().find((p) => p.id === before.id)!;
    expect(after.sku).toBe("CRUD-TEST-2");
    expect(after.variantSku).toBe("CRUD-TEST-1-VAR"); // SKU varian sengaja dipertahankan
    expect(after.variantName).toBe("Produk Uji Diubah / kg");
    expect(after.basePrice).toBe(20000);
    expect(listCatalog("PUBLIC").find((c) => c.variantId === after.variantId)?.price).toBe(20000);
  });

  it("menolak SKU yang sudah dipakai produk lain", () => {
    const target = listProducts().find((p) => p.sku === "CRUD-TEST-2")!;
    expect(() => updateProduct({
      id: target.id, sku: "TLR-KUB", name: target.name, category: "TELUR", basePrice: 1000,
    })).toThrow(/SKU sudah digunakan/);
  });

  it("menghapus produk secara lunak tanpa merusak riwayat", () => {
    const target = listProducts().find((p) => p.sku === "CRUD-TEST-2")!;
    deleteProduct(target.id);
    expect(listProducts().some((p) => p.id === target.id)).toBe(false);
    expect(listCatalog("PUBLIC").some((c) => c.variantId === target.variantId)).toBe(false);
    const row = getDb().prepare("SELECT is_active FROM products WHERE id = ?").get(target.id) as { is_active: number };
    expect(row.is_active).toBe(0);
  });
});

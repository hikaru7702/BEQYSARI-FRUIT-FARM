import { describe, expect, it, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "bp-replacement-test-"));
const file = path.join(dir, "replacement.db");
process.env.DATABASE_PATH = file;

// 1) Database baru: langsung memakai produk pengganti.
const firstDb = await import("../src/lib/db");
const { CATEGORY_CARD_LABEL, CATEGORY_FILTER_LABEL } = await import("../src/lib/categories");
const db1 = firstDb.getDb();
const freshNames = db1.prepare("SELECT name FROM products ORDER BY id").all() as Array<{ name: string }>;

// 2) Simulasikan database produksi lama yang sudah terisi transaksi, lalu
//    biarkan createDb() menjalankan migrasi in-place saat modul dimuat ulang.
db1.prepare("UPDATE products SET sku = 'TLR-A', name = 'Telur Ayam Segment A' WHERE id = 'prd-telur-a'").run();
db1.prepare("UPDATE products SET sku = 'AYM-K', name = 'Ayam Karkas Utuh' WHERE id = 'prd-ayam-karkas'").run();
db1.prepare("UPDATE product_variants SET sku = 'TLR-A-KG', name = 'Telur Grade A / kg', unit = 'KG', base_price = 22000 WHERE id = 'var-telur-a'").run();
db1.prepare("UPDATE product_variants SET sku = 'TLR-B-TRAY', name = 'Telur Grade B / tray', unit = 'TRAY', base_price = 58000 WHERE id = 'var-telur-b'").run();
db1.prepare("UPDATE price_lists SET price = 21500 WHERE variant_id = 'var-telur-a' AND channel = 'POS'").run();
db1.prepare("UPDATE inventory_lots SET lot_no = 'TLR-A-001' WHERE id = 'lot-telur-a-001'").run();
db1.prepare("UPDATE inventory_lots SET lot_no = 'TLR-B-001', qty_on_hand = 200, cost_per_unit = 48000 WHERE id = 'lot-telur-b-001'").run();
db1.prepare("UPDATE qr_codes SET code = 'TELUR-A' WHERE id = 'qr-telur-a'").run();
db1.prepare("DELETE FROM qr_codes WHERE id = 'qr-telur-b'").run();
db1.close();
delete (globalThis as unknown as { __blueprintDb?: unknown }).__blueprintDb;
vi.resetModules();

const migratedDb = await import("../src/lib/db");
const { listCatalog, createBooking, listCustomerHistory, reportBalanceSheet } = await import("../src/lib/services");
const { registerWebsiteCustomer } = await import("../src/lib/customer");
const db2 = migratedDb.getDb();

describe("penggantian produk Telur & Daging", () => {
  it("menamai produk baru pada database baru dan label kategori Daging", () => {
    expect(freshNames.map((p) => p.name)).toContain("Telur Ayam Kampung KUB");
    expect(freshNames.map((p) => p.name)).toContain("Telur Entok Manila Putih");
    expect(freshNames.map((p) => p.name)).toContain("Daging Ayam Kampung KUB");
    expect(freshNames.map((p) => p.name)).toContain("Daging Entok Manila Putih");
    expect(freshNames.map((p) => p.name)).not.toContain("Telur Ayam Segment A");
    expect(freshNames.map((p) => p.name)).not.toContain("Ayam Karkas Utuh");
    expect(CATEGORY_FILTER_LABEL.AYAM).toBe("Daging");
    expect(CATEGORY_CARD_LABEL.AYAM).toBe("Daging");
  });

  it("memindahkan database lama ke nama, satuan, dan harga baru tanpa mengganti ID", () => {
    const publicItems = listCatalog("PUBLIC");
    const grosirItems = listCatalog("WHOLESALE");
    const posItems = listCatalog("POS");
    const expected: Record<string, { unit: string; eceran: number; grosir: number }> = {
      "Telur Ayam Kampung KUB / kg": { unit: "KG", eceran: 42000, grosir: 38000 },
      "Telur Entok Manila Putih / butir": { unit: "BUTIR", eceran: 3500, grosir: 3000 },
      "Daging Ayam Kampung KUB / kg": { unit: "KG", eceran: 65000, grosir: 58000 },
      "Daging Entok Manila Putih / kg": { unit: "KG", eceran: 55000, grosir: 48000 },
    };
    for (const [variantName, spec] of Object.entries(expected)) {
      const eceran = publicItems.find((i) => i.variantName === variantName);
      const grosir = grosirItems.find((i) => i.variantName === variantName);
      const pos = posItems.find((i) => i.variantName === variantName);
      expect(eceran?.unit).toBe(spec.unit);
      expect(eceran?.price).toBe(spec.eceran);
      expect(grosir?.price).toBe(spec.grosir);
      expect(pos?.price).toBe(spec.eceran);
    }
    expect(publicItems.some((i) => /Segment|Karkas Utuh|Fillet Ayam/.test(i.productName))).toBe(false);
    expect(publicItems.filter((i) => i.category === "BUAH-BUAHAN")).toHaveLength(4);
    expect(publicItems).toHaveLength(8);

    const lot = db2.prepare("SELECT lot_no, qty_on_hand, cost_per_unit FROM inventory_lots WHERE id = 'lot-telur-b-001'").get() as {
      lot_no: string; qty_on_hand: number; cost_per_unit: number;
    };
    expect(lot).toEqual({ lot_no: "TLR-ENTOK-001", qty_on_hand: 4800, cost_per_unit: 2000 });
    const codes = (db2.prepare("SELECT code FROM qr_codes ORDER BY id").all() as Array<{ code: string }>).map((r) => r.code);
    expect(codes).toContain("TELUR-KUB");
    expect(codes).toContain("TELUR-ENTOK");
    expect(codes).toContain("DAGING-KUB");
    expect(codes).toContain("DAGING-ENTOK");
    expect(codes).not.toContain("TELUR-A");
    expect(Math.abs(reportBalanceSheet().selisih)).toBeLessThan(1);
  });

  it("menampilkan produk baru pada riwayat transaksi yang sudah ada", () => {
    const pemilik = registerWebsiteCustomer({
      name: "Pemilik Baru", email: "pemilik-baru@example.com", password: "rahasia123", address: "Jl. Baru No. 1",
    });
    const booking = createBooking({
      customerName: pemilik.name, phone: "08123456780", variantId: "var-karkas", qty: 1,
      ruleId: "rule-percent", paymentMethod: "QRIS", customerId: pemilik.id,
      deliveryAddress: "Jl. Baru No. 1", actorId: "usr-publik",
    });
    const history = listCustomerHistory(pemilik.id);
    expect(history[0].id).toBe(booking.id);
    expect(history[0].items[0].productName).toBe("Daging Ayam Kampung KUB");
    expect(history[0].items[0].variantName).toBe("Daging Ayam Kampung KUB / kg");
    expect(history[0].items[0].unit).toBe("KG");
  });
});

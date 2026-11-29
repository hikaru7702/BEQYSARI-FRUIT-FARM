import { beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "bp-fruit-test-"));
process.env.DATABASE_PATH = path.join(dir, "fruit.db");

const { getDb } = await import("../src/lib/db");
const { accountsFor, buildHppEntry, buildRevenueEntry, buildSalesEntry, COA } = await import("../src/lib/journal");
const { createSalesTransaction, getOpenShift, listCatalog, listJournal, openShift, reportBalanceSheet } = await import("../src/lib/services");

beforeAll(() => {
  getDb();
});

describe("kategori BUAH-BUAHAN", () => {
  it("memetakan akun jurnal buah sendiri, bukan akun ayam", () => {
    expect(accountsFor("BUAH-BUAHAN")).toEqual({
      revenue: COA.PENJUALAN_BUAH,
      hpp: COA.HPP_BUAH,
      inventory: COA.PERSEDIAAN_BUAH,
    });
    expect(accountsFor("BUAH-BUAHAN").revenue).toBe("4050");
    expect(buildSalesEntry({ method: "QRIS", category: "BUAH-BUAHAN", total: 12000, discount: 0, refId: "fruit-1", date: "2026-11-28" }).lines[1])
      .toEqual({ account_code: "4050", debit: 0, credit: 12000 });
    expect(buildHppEntry({ category: "BUAH-BUAHAN", hpp: 7000, refId: "fruit-1", date: "2026-11-28" }).lines[0].account_code).toBe("5030");
    expect(buildRevenueEntry({ category: "BUAH-BUAHAN", total: 100000, paidAmount: 100000, bookingId: "bk-fruit", date: "2026-11-28" }).lines.at(-1)?.account_code).toBe("4050");
  });

  it("menyediakan empat produk buah dengan harga eceran, grosir, dan status TERSEDIA", () => {
    const publicItems = listCatalog("PUBLIC").filter((i) => i.category === "BUAH-BUAHAN");
    expect(publicItems).toHaveLength(4);
    expect(publicItems.map((i) => i.productName)).toEqual([
      "Belimbing Segar", "Jambu Biji Merah", "Jeruk Peras / Manis", "Rambutan Rapiah",
    ]);
    const expected: Record<string, [number, number]> = {
      "Jambu Merah Segar / kg": [12000, 9500],
      "Jeruk Segar / kg": [18000, 15000],
      "Belimbing Manis / kg": [15000, 12000],
      "Rambutan Rapiah / kg": [20000, 17000],
    };
    for (const item of publicItems) {
      const [eceran, grosir] = expected[item.variantName];
      expect(item.price).toBe(eceran);
      expect(item.unit).toBe("KG");
      expect(item.status).toBe("TERSEDIA");
    }
    const grosirItems = listCatalog("WHOLESALE").filter((i) => i.category === "BUAH-BUAHAN");
    for (const item of grosirItems) expect(item.price).toBe(expected[item.variantName][1]);
    const posItems = listCatalog("POS").filter((i) => i.category === "BUAH-BUAHAN");
    expect(posItems).toHaveLength(4);
    expect(posItems.every((i) => i.price >= 12000)).toBe(true);
  });

  it("menjual buah lewat POS dan menulis jurnal ke akun buah yang seimbang", () => {
    const shift = (getOpenShift("usr-kasir") ?? openShift("usr-kasir", 200000)) as { id: string };
    const txn = createSalesTransaction({
      clientTxnId: `TX-BUAH-${Date.now()}`,
      shiftId: shift.id,
      cashierId: "usr-kasir",
      items: [{ variantId: "var-buah-jambu", qty: 2 }],
      discount: 0,
      paymentMethod: "QRIS",
    }) as { txnId: string; total: number };
    expect(txn.total).toBe(24000);

    const journals = listJournal(200) as Array<{ ref_id: string; lines: Array<{ account_code: string }> }>;
    const accounts = journals
      .filter((j) => j.ref_id.includes(txn.txnId))
      .flatMap((j) => j.lines.map((l) => l.account_code));
    expect(accounts).toContain("4050");
    expect(accounts).toContain("5030");
    expect(accounts).toContain("1070");
    expect(Math.abs(reportBalanceSheet().selisih)).toBeLessThan(1);
  });
});

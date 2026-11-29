import { describe, expect, it } from "vitest";
import {
  allocateFifo, availableQty, calcDp, calcLineTotal, isPaymentMethod,
  PAYMENT_METHODS, paymentLabel, publicStockStatus,
} from "../src/lib/pricing";

describe("pricing & FIFO", () => {
  it("menghitung berat × harga dengan pembulatan ke atas ke rupiah", () => {
    expect(calcLineTotal(2.5, 22000)).toBe(55000);
    expect(calcLineTotal(0.001, 22000)).toBe(22);
  });

  it("menghitung tiga mode DP", () => {
    expect(calcDp(1000000, "FIXED_AMOUNT", 100000)).toBe(100000);
    expect(calcDp(1000000, "PERCENTAGE", 30)).toBe(300000);
    expect(calcDp(1000000, "FULL_PAYMENT_REQUIRED", 0)).toBe(1000000);
  });

  it("menghitung stok tersedia dan status publik", () => {
    expect(availableQty(120, 5)).toBe(115);
    expect(publicStockStatus(0)).toBe("HABIS");
    expect(publicStockStatus(9)).toBe("TERBATAS");
    expect(publicStockStatus(20)).toBe("TERSEDIA");
  });

  it("mengalokasikan FIFO dari lot terlama", () => {
    const lots = [
      { id: "B", qtyOnHand: 5, costPerUnit: 25000, receivedAt: "2026-11-10" },
      { id: "A", qtyOnHand: 3, costPerUnit: 20000, receivedAt: "2026-11-01" },
    ];
    const result = allocateFifo(lots, 4);
    expect(result.map((r) => [r.lotId, r.qty])).toEqual([["A", 3], ["B", 1]]);
    expect(result.reduce((s, r) => s + r.hpp, 0)).toBe(85000);
  });

  it("menolak alokasi melebihi stok", () => {
    expect(() => allocateFifo([{ id: "A", qtyOnHand: 1, costPerUnit: 1000, receivedAt: "2026-11-01" }], 2))
      .toThrow(/Stok tidak cukup/);
  });

  it("menyediakan tepat tiga metode pembayaran: QRIS, CASH/COD, DANA", () => {
    expect(PAYMENT_METHODS.map((m) => m.code)).toEqual(["QRIS", "CASH", "DANA"]);
    expect(paymentLabel("CASH")).toBe("CASH / COD");
    expect(isPaymentMethod("DANA")).toBe(true);
    expect(isPaymentMethod("TRANSFER")).toBe(false);
  });
});

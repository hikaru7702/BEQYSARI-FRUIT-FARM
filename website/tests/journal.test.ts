import { describe, expect, it } from "vitest";
import {
  assertBalanced, buildDpEntry, buildHppEntry, buildRevenueEntry, buildSalesEntry, cashAccount, reverseEntry,
} from "../src/lib/journal";

describe("accounting engine", () => {
  it("menolak jurnal yang tidak balance", () => {
    expect(() => assertBalanced([{ account_code: "1010", debit: 100, credit: 90 }])).toThrow(/tidak balance/);
  });

  it("membangun jurnal penjualan + HPP yang balance", () => {
    const sales = buildSalesEntry({ method: "CASH", category: "TELUR", total: 55000, discount: 0, refId: "tx-1", date: "2026-11-28" });
    const hpp = buildHppEntry({ category: "TELUR", hpp: 50000, refId: "tx-1", date: "2026-11-28" });
    expect(sales.lines).toEqual([
      { account_code: "1010", debit: 55000, credit: 0 },
      { account_code: "4010", debit: 0, credit: 55000 },
    ]);
    expect(hpp.lines[0].account_code).toBe("5010");
    expect(hpp.lines[1].credit).toBe(50000);
  });

  it("mencatat diskon sebagai kontra pendapatan", () => {
    const entry = buildSalesEntry({ method: "QRIS", category: "AYAM", total: 100000, discount: 7500, refId: "tx-2", date: "2026-11-28" });
    expect(entry.lines).toEqual([
      { account_code: "1020", debit: 92500, credit: 0 },
      { account_code: "4030", debit: 7500, credit: 0 },
      { account_code: "4020", debit: 0, credit: 100000 },
    ]);
  });

  it("memetakan CASH/COD ke kas dan QRIS/DANA ke bank", () => {
    expect(cashAccount("CASH")).toBe("1010");
    expect(cashAccount("QRIS")).toBe("1020");
    expect(cashAccount("DANA")).toBe("1020");
    const dana = buildSalesEntry({ method: "DANA", category: "TELUR", total: 100000, discount: 0, refId: "tx-dana", date: "2026-11-28" });
    expect(dana.lines[0]).toEqual({ account_code: "1020", debit: 100000, credit: 0 });
  });

  it("DP menjadi liabilitas, lalu pendapatan saat penyerahan", () => {
    const dp = buildDpEntry({ method: "DANA", amount: 300000, bookingId: "bk-1", date: "2026-11-28" });
    const revenue = buildRevenueEntry({ category: "TELUR", total: 1000000, paidAmount: 300000, bookingId: "bk-1", date: "2026-11-28" });
    expect(dp.lines[1]).toEqual({ account_code: "2020", debit: 0, credit: 300000 });
    expect(revenue.lines[0]).toEqual({ account_code: "2020", debit: 300000, credit: 0 });
    expect(revenue.lines[1]).toEqual({ account_code: "1030", debit: 700000, credit: 0 });
  });

  it("reversal membalik debit/kredit", () => {
    const original = { ...buildSalesEntry({ method: "CASH", category: "TELUR", total: 55000, discount: 0, refId: "tx-3", date: "2026-11-28" }), id: "je-1" };
    const rev = reverseEntry(original, "2026-11-29", "tx-3");
    expect(rev.reversal_of).toBe("je-1");
    expect(rev.lines[0]).toEqual({ account_code: "1010", debit: 0, credit: 55000 });
  });
});

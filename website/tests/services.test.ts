import { beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "bp-test-"));
process.env.DATABASE_PATH = path.join(dir, "test.db");

const { getDb } = await import("../src/lib/db");
const {
  confirmBooking, createBooking, createSalesTransaction, fulfillBooking, getOpenShift,
  listJournal, openShift, reportBalanceSheet, verifyBookingPayment,
} = await import("../src/lib/services");

beforeAll(() => {
  getDb(); // inisialisasi skema + seed
});

describe("integrasi transaksi (test case I-03, I-04, I-06)", () => {
  it("mengurangi stok sekali dan balance meski request di-replay", () => {
    const shift = (getOpenShift("usr-kasir") ?? openShift("usr-kasir", 200000)) as { id: string };
    const clientTxnId = `TX-TEST-${Date.now()}`;
    const payload = {
      clientTxnId,
      shiftId: shift.id,
      cashierId: "usr-kasir",
      items: [{ variantId: "var-telur-a", qty: 2.5 }],
      discount: 0,
      paymentMethod: "CASH" as const,
      idempotencyKey: clientTxnId,
    };
    const first = createSalesTransaction(payload) as { txnId: string; total: number };
    const second = createSalesTransaction(payload) as { txnId: string; replayed: boolean };
    expect(first.total).toBe(105000); // 2,5 × 42.000 (Telur Ayam Kampung KUB, channel POS)
    expect(second.replayed).toBe(true);
    expect(second.txnId).toBe(first.txnId);

    const db = getDb();
    const txnCount = db.prepare("SELECT COUNT(*) AS n FROM sales_transactions WHERE client_txn_id = ?").get(clientTxnId) as { n: number };
    expect(txnCount.n).toBe(1);
    const lot = db.prepare("SELECT qty_on_hand FROM inventory_lots WHERE id = 'lot-telur-a-001'").get() as { qty_on_hand: number };
    expect(lot.qty_on_hand).toBe(117.5);
    const balanced = db.prepare(`
      SELECT entry_id, SUM(debit) - SUM(credit) AS selisih FROM journal_lines
      WHERE entry_id IN (SELECT id FROM journal_entries WHERE ref_id LIKE ?)
      GROUP BY entry_id
    `).all(`${first.txnId}%`) as Array<{ selisih: number }>;
    expect(balanced.length).toBeGreaterThan(0);
    expect(balanced.every((b) => b.selisih === 0)).toBe(true);
  });

  it("mencatat pembayaran QRIS dan DANA pada transaksi kasir", () => {
    const shift = (getOpenShift("usr-kasir") ?? openShift("usr-kasir", 200000)) as { id: string };
    for (const method of ["QRIS", "DANA"] as const) {
      const result = createSalesTransaction({
        clientTxnId: `TX-${method}-${Date.now()}`,
        shiftId: shift.id,
        cashierId: "usr-kasir",
        items: [{ variantId: "var-telur-a", qty: 1 }],
        discount: 0,
        paymentMethod: method,
      }) as { txnId: string; paymentMethod: string };
      expect(result.paymentMethod).toBe(method);
      const payment = getDb().prepare(
        "SELECT method, gateway FROM payments WHERE ref_type = 'SALES' AND ref_id = ?",
      ).get(result.txnId) as { method: string; gateway: string };
      expect(payment.method).toBe(method);
      expect(payment.gateway).toBe("POS");
    }
  });

  it("menolak transaksi ketika stok tidak cukup", () => {
    const shift = getOpenShift("usr-kasir")! as { id: string };
    expect(() => createSalesTransaction({
      clientTxnId: `TX-GAGAL-${Date.now()}`,
      shiftId: shift.id,
      cashierId: "usr-kasir",
      items: [{ variantId: "var-fillet", qty: 999 }],
      discount: 0,
      paymentMethod: "CASH",
    })).toThrow(/tidak cukup/);
  });

  it("menyimpan metode pembayaran pilihan pada booking", () => {
    const booking = createBooking({
      customerName: "Pelanggan DANA", phone: "08123456788", variantId: "var-karkas",
      qty: 2, ruleId: "rule-percent", paymentMethod: "DANA",
    });
    expect(booking.paymentMethod).toBe("DANA");
    const row = getDb().prepare("SELECT preferred_payment_method FROM bookings WHERE id = ?").get(booking.id) as { preferred_payment_method: string };
    expect(row.preferred_payment_method).toBe("DANA");
  });

  it("menjalankan alur booking DP → verifikasi → konfirmasi → penyerahan", () => {
    const booking = createBooking({
      customerName: "Pelanggan Uji", phone: "08123456789", variantId: "var-karkas",
      qty: 5, ruleId: "rule-percent",
    });
    expect(booking.dpAmount).toBe(97500); // 5 × 65.000 × 30%

    const verified = verifyBookingPayment({ bookingId: booking.id, amount: booking.dpAmount, method: "QRIS", gatewayRef: `TEST-${booking.id}` });
    expect(verified.status).toBe("DP_PAID");
    const replay = verifyBookingPayment({ bookingId: booking.id, amount: booking.dpAmount, method: "QRIS", gatewayRef: `TEST-${booking.id}` });
    expect(replay.replayed).toBe(true);

    confirmBooking(booking.id, "usr-admin");
    fulfillBooking(booking.id, "usr-admin");
    const row = getDb().prepare("SELECT status FROM bookings WHERE id = ?").get(booking.id) as { status: string };
    expect(row.status).toBe("FULFILLED");
    const res = getDb().prepare("SELECT status FROM stock_reservations WHERE booking_id = ?").get(booking.id) as { status: string };
    expect(res.status).toBe("CONSUMED");

    const ns = reportBalanceSheet();
    expect(Math.abs(ns.selisih)).toBeLessThan(1);
    expect(listJournal(100).length).toBeGreaterThan(0);
  });

  it("tidak menyimpan jurnal yang tidak balance", () => {
    const db = getDb();
    const bad = db.prepare("SELECT SUM(debit) - SUM(credit) AS d FROM journal_lines").get() as { d: number };
    expect(bad.d).toBe(0);
  });
});

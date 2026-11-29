/**
 * Fungsi murni untuk aturan harga, DP, dan alokasi HPP FIFO.
 * Menghindari floating point dengan bekerja dalam satuan sen (cents).
 */

export type DpMode = "FIXED_AMOUNT" | "PERCENTAGE" | "FULL_PAYMENT_REQUIRED";

/** Tiga metode pembayaran yang didukung aplikasi. */
export const PAYMENT_METHOD_CODES = ["QRIS", "CASH", "DANA"] as const;
export type PaymentMethod = (typeof PAYMENT_METHOD_CODES)[number];

export interface PaymentMethodInfo {
  code: PaymentMethod;
  label: string;
  hint: string;
  icon: string;
}

export const PAYMENT_METHODS: readonly PaymentMethodInfo[] = [
  { code: "QRIS", label: "QRIS", hint: "Scan QRIS dari aplikasi pembayaran apa pun", icon: "📲" },
  { code: "CASH", label: "CASH / COD", hint: "Tunai di kasir atau bayar di tempat", icon: "💵" },
  { code: "DANA", label: "DANA", hint: "Transfer ke dompet digital DANA", icon: "💙" },
];

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === "string" && (PAYMENT_METHOD_CODES as readonly string[]).includes(value);
}

export function paymentInfo(method: PaymentMethod): PaymentMethodInfo {
  return PAYMENT_METHODS.find((m) => m.code === method) ?? PAYMENT_METHODS[0];
}

export function paymentLabel(method: PaymentMethod): string {
  return paymentInfo(method).label;
}

const EPS = 1e-9;

/** Bulatkan ke atas sampai ke sen terdekat (rupiah 2 desimal). */
export function ceilToRupiah(value: number): number {
  const cents = Math.ceil(value * 100 - EPS);
  return cents === 0 ? 0 : cents / 100;
}

/** Total baris = ceil(qty kg × harga per kg) ke rupiah terdekat. */
export function calcLineTotal(qty: number, unitPrice: number): number {
  if (!Number.isFinite(qty) || qty <= 0) throw new Error("qty harus > 0");
  if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error("unit_price tidak valid");
  const priceCents = Math.round(unitPrice * 100);
  return Math.ceil(qty * priceCents - EPS) / 100;
}

export function calcDiscount(total: number, discount: number): number {
  if (discount < 0 || discount > total) throw new Error("diskon di luar rentang");
  return ceilToRupiah(total - discount);
}

export function calcDp(total: number, mode: DpMode, value: number): number {
  if (total < 0) throw new Error("total tidak valid");
  switch (mode) {
    case "FIXED_AMOUNT":
      return Math.min(total, ceilToRupiah(value));
    case "PERCENTAGE": {
      if (value <= 0 || value > 100) throw new Error("persentase DP harus 0 < x <= 100");
      return Math.min(total, ceilToRupiah((total * value) / 100));
    }
    case "FULL_PAYMENT_REQUIRED":
      return ceilToRupiah(total);
    default:
      throw new Error("mode DP tidak dikenal");
  }
}

export const roundQty = (qty: number): number => Math.round(qty * 1000) / 1000;

export function availableQty(onHand: number, reserved: number): number {
  return roundQty(Math.max(0, onHand - reserved));
}

export function publicStockStatus(available: number, threshold = 10): "HABIS" | "TERBATAS" | "TERSEDIA" {
  if (available <= 0) return "HABIS";
  if (available < threshold) return "TERBATAS";
  return "TERSEDIA";
}

export interface FifoLot {
  id: string;
  qtyOnHand: number;
  costPerUnit: number;
  receivedAt: string;
}

export interface FifoAllocation {
  lotId: string;
  qty: number;
  costPerUnit: number;
  hpp: number;
}

/**
 * Alokasi FIFO: lot terlama dipakai lebih dulu. Tidak memodifikasi input.
 */
export function allocateFifo(lots: FifoLot[], qty: number): FifoAllocation[] {
  const needed = roundQty(qty);
  if (needed <= 0) throw new Error("qty harus > 0");
  const sorted = [...lots].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const result: FifoAllocation[] = [];
  let remaining = needed;
  for (const lot of sorted) {
    if (remaining <= EPS) break;
    if (lot.qtyOnHand <= EPS) continue;
    const take = roundQty(Math.min(remaining, lot.qtyOnHand));
    if (take <= EPS) continue;
    const hpp = calcLineTotal(take, lot.costPerUnit);
    result.push({ lotId: lot.id, qty: take, costPerUnit: lot.costPerUnit, hpp });
    remaining = roundQty(remaining - take);
  }
  if (remaining > EPS) throw new Error(`Stok tidak cukup (kurang ${remaining} kg)`);
  return result;
}

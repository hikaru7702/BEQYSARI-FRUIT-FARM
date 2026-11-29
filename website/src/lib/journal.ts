/**
 * Pembangun jurnal double-entry sesuai pemetaan J1–J14 di Bab 6 dokumen lanjutan.
 * Fungsi di sini murni: tidak mengakses database.
 */

import { ceilToRupiah, type PaymentMethod } from "./pricing";

export const COA = {
  KAS: "1010",
  BANK: "1020",
  PIUTANG: "1030",
  PERSEDIAAN_TELUR: "1040",
  PERSEDIAAN_AYAM: "1050",
  PERSEDIAAN_BAHAN: "1060",
  PERSEDIAAN_BUAH: "1070",
  UTANG: "2010",
  UANG_MUKA: "2020",
  MODAL: "3010",
  PENJUALAN_TELUR: "4010",
  PENJUALAN_AYAM: "4020",
  PENJUALAN_BUAH: "4050",
  POTONGAN: "4030",
  PPN: "4040",
  HPP_TELUR: "5010",
  HPP_AYAM: "5020",
  HPP_BUAH: "5030",
  BEBAN_SUSUT: "6010",
  BEBAN_OPNAME: "6020",
  BEBAN_OPERASIONAL: "6030",
  PENDAPATAN_LAIN: "7010",
} as const;

export type Category = "TELUR" | "AYAM" | "BUAH-BUAHAN";

export interface JournalLineInput {
  account_code: string;
  debit: number;
  credit: number;
}

export interface JournalEntryInput {
  entry_date: string;
  description: string;
  ref_type: string;
  ref_id: string;
  lines: JournalLineInput[];
  reversal_of?: string | null;
}

const COA_HPP = {
  TELUR: COA.HPP_TELUR,
  AYAM: COA.HPP_AYAM,
  "BUAH-BUAHAN": COA.HPP_BUAH,
} as const;

export function accountsFor(category: Category) {
  switch (category) {
    case "TELUR":
      return { revenue: COA.PENJUALAN_TELUR, hpp: COA_HPP.TELUR, inventory: COA.PERSEDIAAN_TELUR };
    case "AYAM":
      return { revenue: COA.PENJUALAN_AYAM, hpp: COA_HPP.AYAM, inventory: COA.PERSEDIAAN_AYAM };
    case "BUAH-BUAHAN":
      return { revenue: COA.PENJUALAN_BUAH, hpp: COA_HPP["BUAH-BUAHAN"], inventory: COA.PERSEDIAAN_BUAH };
    default:
      throw new Error(`Kategori tidak dikenal: ${String(category)}`);
  }
}

/** CASH/COD masuk kas; QRIS dan DANA masuk akun bank/gateway. */
export function cashAccount(method: PaymentMethod): string {
  switch (method) {
    case "CASH":
      return COA.KAS;
    case "QRIS":
    case "DANA":
      return COA.BANK;
    default:
      throw new Error(`Metode pembayaran tidak dikenal: ${String(method)}`);
  }
}

export function assertBalanced(lines: JournalLineInput[]): void {
  const debit = lines.reduce((s, l) => s + l.debit, 0);
  const credit = lines.reduce((s, l) => s + l.credit, 0);
  if (Math.abs(ceilToRupiah(debit) - ceilToRupiah(credit)) > 0.001) {
    throw new Error(`Jurnal tidak balance: debit ${debit} vs kredit ${credit}`);
  }
}

export function line(account_code: string, debit = 0, credit = 0): JournalLineInput {
  return { account_code, debit: ceilToRupiah(debit), credit: ceilToRupiah(credit) };
}

/** J1/J2 — penjualan POS (diskon sebagai kontra pendapatan). */
export function buildSalesEntry(params: {
  method: PaymentMethod;
  category: Category;
  total: number;
  discount: number;
  refId: string;
  date: string;
  description?: string;
}): JournalEntryInput {
  const { revenue } = accountsFor(params.category);
  const net = ceilToRupiah(params.total - params.discount);
  // Kas yang diterima = neto; diskon menjadi kontra pendapatan di sisi debit.
  const lines: JournalLineInput[] = [line(cashAccount(params.method), net)];
  if (params.discount > 0) lines.push(line(COA.POTONGAN, params.discount));
  lines.push(line(revenue, 0, params.total));
  assertBalanced(lines);
  return {
    entry_date: params.date,
    description: params.description ?? "Penjualan tunai/kasir",
    ref_type: "SALES_TXN",
    ref_id: params.refId,
    lines,
  };
}

/** J3 — HPP penjualan (FIFO). */
export function buildHppEntry(params: {
  category: Category;
  hpp: number;
  refId: string;
  date: string;
  refType?: string;
}): JournalEntryInput {
  const { hpp: hppAccount, inventory } = accountsFor(params.category);
  const lines = [line(hppAccount, params.hpp), line(inventory, 0, params.hpp)];
  assertBalanced(lines);
  return {
    entry_date: params.date,
    description: "Pemakaian persediaan (HPP FIFO)",
    ref_type: params.refType ?? "SALES_TXN",
    ref_id: params.refId,
    lines,
  };
}

/** J8/J9 — DP atau pelunasan booking diterima menjadi liabilitas. */
export function buildDpEntry(params: {
  method: PaymentMethod;
  amount: number;
  bookingId: string;
  date: string;
}): JournalEntryInput {
  const lines = [line(cashAccount(params.method), params.amount), line(COA.UANG_MUKA, 0, params.amount)];
  assertBalanced(lines);
  return {
    entry_date: params.date,
    description: "Penerimaan DP / pelunasan booking",
    ref_type: "BOOKING",
    ref_id: params.bookingId,
    lines,
  };
}

/** J10 — booking di serah: liabilitas menjadi pendapatan; sisa belum dibayar jadi piutang. */
export function buildRevenueEntry(params: {
  category: Category;
  total: number;
  paidAmount: number;
  bookingId: string;
  date: string;
}): JournalEntryInput {
  const { revenue } = accountsFor(params.category);
  const paid = Math.min(params.paidAmount, params.total);
  const receivable = ceilToRupiah(params.total - paid);
  const lines = [line(COA.UANG_MUKA, paid)];
  if (receivable > 0) lines.push(line(COA.PIUTANG, receivable));
  lines.push(line(revenue, 0, params.total));
  assertBalanced(lines);
  return {
    entry_date: params.date,
    description: "Penyerahan booking — pendapatan diakui",
    ref_type: "BOOKING",
    ref_id: params.bookingId,
    lines,
  };
}

/** J4 — penerimaan stok. */
export function buildReceiveEntry(params: {
  category: Category;
  amount: number;
  refId: string;
  date: string;
  paidCash: boolean;
}): JournalEntryInput {
  const { inventory } = accountsFor(params.category);
  const lines = [
    line(inventory, params.amount),
    line(params.paidCash ? COA.KAS : COA.UTANG, 0, params.amount),
  ];
  assertBalanced(lines);
  return {
    entry_date: params.date,
    description: "Penerimaan stok / bahan baku",
    ref_type: "PURCHASE",
    ref_id: params.refId,
    lines,
  };
}

/** J5/J6/J7 — susut, opname kurang, opname lebih. */
export function buildShrinkEntry(params: {
  category: Category;
  amount: number;
  refId: string;
  date: string;
  adjustment?: boolean;
}): JournalEntryInput {
  const { inventory } = accountsFor(params.category);
  const debitAccount = params.adjustment ? COA.BEBAN_OPNAME : COA.BEBAN_SUSUT;
  const lines = [line(debitAccount, params.amount), line(inventory, 0, params.amount)];
  assertBalanced(lines);
  return {
    entry_date: params.date,
    description: params.adjustment ? "Penyesuaian opname" : "Susut/pecah/mati",
    ref_type: params.adjustment ? "ADJUSTMENT" : "SHRINK",
    ref_id: params.refId,
    lines,
  };
}

export function buildSurplusEntry(params: {
  category: Category;
  amount: number;
  refId: string;
  date: string;
}): JournalEntryInput {
  const { inventory } = accountsFor(params.category);
  const lines = [line(inventory, params.amount), line(COA.BEBAN_OPNAME, 0, params.amount)];
  assertBalanced(lines);
  return {
    entry_date: params.date,
    description: "Penyesuaian opname (selisih lebih)",
    ref_type: "ADJUSTMENT",
    ref_id: params.refId,
    lines,
  };
}

/** J14 — reversal (koreksi tidak pernah menghapus jurnal lama). */
export function reverseEntry(
  entry: JournalEntryInput & { id: string },
  date: string,
  refId: string,
): JournalEntryInput {
  const lines = entry.lines.map((l) => line(l.account_code, l.credit, l.debit));
  assertBalanced(lines);
  return {
    entry_date: date,
    description: `Reversal: ${entry.description}`,
    ref_type: "REVERSAL",
    ref_id: refId,
    reversal_of: entry.id,
    lines,
  };
}

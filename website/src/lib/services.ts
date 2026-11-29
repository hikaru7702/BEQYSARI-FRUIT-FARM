import { createHash } from "node:crypto";
import type { Role } from "./roles";
import { audit, getDb, insertJournal, newId, NOW_SQL, nowIso } from "./db";
import {
  buildDpEntry,
  buildHppEntry,
  buildReceiveEntry,
  buildRevenueEntry,
  buildSalesEntry,
  buildShrinkEntry,
  buildSurplusEntry,
  COA,
  type Category,
  type JournalEntryInput,
} from "./journal";
import {
  allocateFifo,
  availableQty,
  calcDp,
  calcLineTotal,
  isPaymentMethod,
  PAYMENT_METHODS,
  publicStockStatus,
  roundQty,
  type DpMode,
  type PaymentMethod,
} from "./pricing";

export type { Role } from "./roles";
export type Channel = "PUBLIC" | "WHOLESALE" | "POS";

export class BizError extends Error {
  constructor(
    message: string,
    public code = "BAD_REQUEST",
    public status = 400,
  ) {
    super(message);
  }
}

export interface CatalogItem {
  variantId: string;
  productId: string;
  sku: string;
  productName: string;
  variantName: string;
  category: Category;
  grade: string | null;
  unit: string;
  price: number;
  onHand: number;
  reserved: number;
  available: number;
  status: "HABIS" | "TERBATAS" | "TERSEDIA";
  updatedAt: string;
}

const catalogSelect = `
  SELECT v.id AS variantId, p.id AS productId, v.sku, p.name AS productName, v.name AS variantName,
         p.category, v.grade, v.unit, pl.price,
         COALESCE(s.on_hand, 0) AS onHand, COALESCE(s.reserved, 0) AS reserved,
         COALESCE(s.available, 0) AS available,
         CASE WHEN COALESCE(s.available, 0) <= 0 THEN 'HABIS'
              WHEN COALESCE(s.available, 0) < 10 THEN 'TERBATAS' ELSE 'TERSEDIA' END AS status
  FROM product_variants v
  JOIN products p ON p.id = v.product_id AND p.is_active = 1
  JOIN price_lists pl ON pl.variant_id = v.id AND pl.channel = @channel
       AND pl.effective_from <= ${NOW_SQL} AND (pl.effective_to IS NULL OR pl.effective_to > ${NOW_SQL})
  LEFT JOIN v_stock_availability s ON s.variant_id = v.id
  WHERE v.is_active = 1
`;

export function listCatalog(channel: Channel = "PUBLIC"): CatalogItem[] {
  const rows = getDb()
    .prepare(`${catalogSelect} ORDER BY p.category, p.name`)
    .all({ channel }) as Array<Omit<CatalogItem, "updatedAt">>;
  const updatedAt = nowIso();
  return rows.map((r) => ({ ...r, updatedAt }));
}

export function getVariant(variantId: string, channel: Channel = "PUBLIC"): CatalogItem {
  const row = getDb()
    .prepare(`${catalogSelect} AND v.id = @variantId`)
    .get({ channel, variantId }) as Omit<CatalogItem, "updatedAt"> | undefined;
  if (!row) throw new BizError("Produk tidak ditemukan", "NOT_FOUND", 404);
  return { ...row, updatedAt: nowIso() };
}

export function recordQrScan(code: string) {
  const db = getDb();
  const qr = db.prepare("SELECT * FROM qr_codes WHERE code = ? AND is_active = 1").get(code) as
    | { id: string; kind: string; ref_id: string; expires_at: string | null }
    | undefined;
  if (!qr || (qr.expires_at && qr.expires_at <= nowIso())) {
    throw new BizError("Kode QR tidak valid atau kedaluwarsa", "QR_INVALID", 404);
  }
  db.transaction(() => {
    db.prepare("UPDATE qr_codes SET scan_count = scan_count + 1 WHERE id = ?").run(qr.id);
    db.prepare("INSERT INTO qr_scans (id, qr_id, scanned_at) VALUES (?,?,?)").run(newId(), qr.id, nowIso());
  })();
  const products = listCatalog("PUBLIC");
  const product = products.find((p) => p.productId === qr.ref_id);
  return { qr, product: product ?? null };
}

export interface CreateBookingInput {
  customerName: string;
  phone: string;
  variantId: string;
  qty: number;
  eventDate?: string;
  notes?: string;
  ruleId: string;
  channel?: Channel;
  paymentMethod?: PaymentMethod;
  customerId?: string;
  deliveryAddress?: string;
  actorId?: string;
}

export function createBooking(input: CreateBookingInput) {
  const db = getDb();
  return db.transaction(() => {
    const paymentMethod = input.paymentMethod ?? "QRIS";
    if (!isPaymentMethod(paymentMethod)) {
      throw new BizError("Metode pembayaran tidak dikenal", "INVALID_PAYMENT_METHOD", 400);
    }
    const variant = getVariant(input.variantId, input.channel ?? "PUBLIC");
    const rule = db.prepare("SELECT * FROM booking_rules WHERE id = ? AND is_active = 1").get(input.ruleId) as
      | { id: string; dp_mode: DpMode; dp_value: number; payment_deadline_hours: number; refund_policy: string }
      | undefined;
    if (!rule) throw new BizError("Aturan booking tidak ditemukan", "RULE_NOT_FOUND", 404);
    if (input.qty <= 0 || input.qty > variant.available) {
      throw new BizError(`Stok tersedia hanya ${variant.available} ${variant.unit}`, "INSUFFICIENT_STOCK", 409);
    }
    const total = calcLineTotal(input.qty, variant.price);
    const dp = calcDp(total, rule.dp_mode, rule.dp_value);
    const id = newId();
    const code = `BK-${Date.now().toString(36).toUpperCase()}`;
    const deadline = new Date(Date.now() + rule.payment_deadline_hours * 3600_000).toISOString();
    db.prepare(
      `INSERT INTO bookings (id, code, customer_id, rule_id, status, total, dp_amount, deadline, event_date, preferred_payment_method, notes, delivery_address, created_at, updated_at)
       VALUES (?,?,?,?,'PENDING_PAYMENT',?,?,?,?,?,?,?,?,?)`,
    ).run(
      id, code, input.customerId ?? "cust-1", rule.id, total, dp, deadline, input.eventDate ?? null,
      paymentMethod, input.notes ?? null, input.deliveryAddress ?? null, nowIso(), nowIso(),
    );
    db.prepare(
      `INSERT INTO booking_items (id, booking_id, variant_id, qty, unit_price, line_total) VALUES (?,?,?,?,?,?)`,
    ).run(newId(), id, variant.variantId, roundQty(input.qty), variant.price, total);
    db.prepare(
      `INSERT INTO stock_reservations (id, variant_id, booking_id, qty, expires_at, status, created_at)
       VALUES (?,?,?,?,?,'ACTIVE',?)`,
    ).run(newId(), variant.variantId, id, roundQty(input.qty), deadline, nowIso());
    audit({ actorId: input.actorId ?? "usr-publik", action: "BOOKING_CREATED", entityType: "BOOKING", entityId: id, after: { code, total, dp, qty: input.qty, paymentMethod } });
    return { id, code, total, dpAmount: dp, deadline, status: "PENDING_PAYMENT", ruleMode: rule.dp_mode, paymentMethod };
  })();
}

export function verifyBookingPayment(input: {
  bookingId: string;
  amount: number;
  method: PaymentMethod;
  gatewayRef?: string;
  actorId?: string;
}) {
  if (!isPaymentMethod(input.method)) {
    throw new BizError("Metode pembayaran tidak dikenal", "INVALID_PAYMENT_METHOD", 400);
  }
  const db = getDb();
  return db.transaction(() => {
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(input.bookingId) as
      | { id: string; status: string; total: number; dp_amount: number; paid_amount: number; rule_id: string }
      | undefined;
    if (!booking) throw new BizError("Booking tidak ditemukan", "NOT_FOUND", 404);
    if (!["PENDING_PAYMENT", "DP_PAID"].includes(booking.status)) {
      throw new BizError(`Status booking ${booking.status} tidak bisa diverifikasi`, "INVALID_STATE", 409);
    }
    const rule = db.prepare("SELECT refund_policy FROM booking_rules WHERE id = ?").get(booking.rule_id) as { refund_policy: string };
    const existing = input.gatewayRef
      ? db.prepare("SELECT id FROM payments WHERE gateway = ? AND gateway_ref = ?").get("MIDTRANS", input.gatewayRef)
      : undefined;
    if (existing) {
      return { bookingId: booking.id, status: booking.status, replayed: true };
    }
    const paymentId = newId();
    db.prepare(
      `INSERT INTO payments (id, ref_type, ref_id, method, amount, status, gateway, gateway_ref, verified_by, verified_at, created_at)
       VALUES (?,'BOOKING',?,?,?,'PAID',?,?,?,?,?)`,
    ).run(
      paymentId,
      booking.id,
      input.method,
      input.amount,
      input.gatewayRef ? "MIDTRANS" : "MANUAL",
      input.gatewayRef ?? null,
      input.actorId ?? null,
      nowIso(),
      nowIso(),
    );
    const increment = Math.min(booking.total - booking.paid_amount, input.amount);
    const paid = booking.paid_amount + increment;
    const status = paid >= booking.total ? "PAID" : "DP_PAID";
    db.prepare("UPDATE bookings SET paid_amount = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(paid, status, nowIso(), booking.id);
    const today = nowIso().slice(0, 10);
    const dpPosted = db.prepare(
      "SELECT 1 FROM journal_entries WHERE ref_type = 'BOOKING_DP' AND ref_id LIKE ? AND reversal_of IS NULL",
    ).get(`${booking.id}-%`);
    let remaining = increment;
    if (!dpPosted && booking.dp_amount > 0) {
      const dpPart = Math.min(remaining, booking.dp_amount);
      if (dpPart > 0) {
        const dpEntry = buildDpEntry({ method: input.method, amount: dpPart, bookingId: `${booking.id}-dp-${paymentId}`, date: today });
        insertJournal(db, { ...dpEntry, ref_type: "BOOKING_DP" }, input.actorId ?? null);
        remaining -= dpPart;
      }
    }
    if (remaining > 0) {
      const rest = buildDpEntry({ method: input.method, amount: remaining, bookingId: `${booking.id}-pay-${paymentId}`, date: today });
      insertJournal(db, { ...rest, ref_type: "BOOKING_PAYMENT" }, input.actorId ?? null);
    }
    audit({ actorId: input.actorId ?? null, action: "PAYMENT_VERIFIED", entityType: "BOOKING", entityId: booking.id, after: { amount: input.amount, status, refundPolicy: rule.refund_policy } });
    return { bookingId: booking.id, status, replayed: false };
  })();
}

export function confirmBooking(bookingId: string, actorId: string) {
  const db = getDb();
  return db.transaction(() => {
    const booking = db.prepare("SELECT status FROM bookings WHERE id = ?").get(bookingId) as { status: string } | undefined;
    if (!booking) throw new BizError("Booking tidak ditemukan", "NOT_FOUND", 404);
    if (!["DP_PAID", "PAID"].includes(booking.status)) throw new BizError("DP belum terverifikasi", "INVALID_STATE", 409);
    db.prepare("UPDATE bookings SET status = 'CONFIRMED', confirmed_by = ?, updated_at = ? WHERE id = ?")
      .run(actorId, nowIso(), bookingId);
    audit({ actorId, action: "BOOKING_CONFIRMED", entityType: "BOOKING", entityId: bookingId });
    return { bookingId, status: "CONFIRMED" };
  })();
}

export function fulfillBooking(bookingId: string, actorId: string) {
  const db = getDb();
  return db.transaction(() => {
    const booking = db.prepare("SELECT * FROM bookings WHERE id = ?").get(bookingId) as
      | { id: string; status: string; total: number; paid_amount: number }
      | undefined;
    if (!booking) throw new BizError("Booking tidak ditemukan", "NOT_FOUND", 404);
    if (booking.status !== "CONFIRMED") throw new BizError("Booking belum dikonfirmasi", "INVALID_STATE", 409);
    const items = db.prepare("SELECT * FROM booking_items WHERE booking_id = ?").all(bookingId) as Array<{
      variant_id: string; qty: number;
    }>;
    const today = nowIso().slice(0, 10);
    let hppTotal = 0;
    let category: Category = "TELUR";
    for (const item of items) {
      const v = db.prepare("SELECT p.category FROM product_variants pv JOIN products p ON p.id = pv.product_id WHERE pv.id = ?")
        .get(item.variant_id) as { category: Category };
      category = v.category;
      const lots = db.prepare("SELECT id, qty_on_hand, cost_per_unit, received_at FROM inventory_lots WHERE variant_id = ? AND qty_on_hand > 0")
        .all(item.variant_id) as Array<{ id: string; qty_on_hand: number; cost_per_unit: number; received_at: string }>;
      const allocations = allocateFifo(
        lots.map((l) => ({ id: l.id, qtyOnHand: l.qty_on_hand, costPerUnit: l.cost_per_unit, receivedAt: l.received_at })),
        item.qty,
      );
      for (const a of allocations) {
        db.prepare("UPDATE inventory_lots SET qty_on_hand = ROUND(qty_on_hand - ?, 3) WHERE id = ?").run(a.qty, a.lotId);
        db.prepare(
          `INSERT INTO stock_movements (id, lot_id, movement_type, qty, reason_code, ref_type, ref_id, user_id, created_at)
           VALUES (?,?,'OUT_SALE',?,'FULFILLMENT','BOOKING',?,?,?)`,
        ).run(newId(), a.lotId, a.qty, bookingId, actorId, nowIso());
        hppTotal += a.hpp;
      }
    }
    db.prepare("UPDATE stock_reservations SET status = 'CONSUMED' WHERE booking_id = ?").run(bookingId);
    db.prepare("UPDATE bookings SET status = 'FULFILLED', fulfilled_at = ?, updated_at = ? WHERE id = ?")
      .run(nowIso(), nowIso(), bookingId);
    const revenue = buildRevenueEntry({ category, total: booking.total, paidAmount: booking.paid_amount, bookingId, date: today });
    insertJournal(db, { ...revenue, ref_type: "BOOKING_FULFILL" }, actorId);
    const hpp = buildHppEntry({ category, hpp: hppTotal, refId: bookingId, date: today, refType: "BOOKING_FULFILL_HPP" });
    insertJournal(db, { ...hpp, ref_type: "BOOKING_FULFILL_HPP" }, actorId);
    audit({ actorId, action: "BOOKING_FULFILLED", entityType: "BOOKING", entityId: bookingId, after: { total: booking.total, hpp: hppTotal } });
    return { bookingId, status: "FULFILLED" };
  })();
}

export function expireBookings() {
  const db = getDb();
  return db.transaction(() => {
    const rows = db.prepare(
      `SELECT b.*, r.refund_policy FROM bookings b JOIN booking_rules r ON r.id = b.rule_id
       WHERE b.status IN ('PENDING_PAYMENT','DP_PAID') AND b.deadline < ${NOW_SQL}`,
    ).all() as Array<{ id: string; paid_amount: number; refund_policy: string; deadline: string }>;
    const today = nowIso().slice(0, 10);
    for (const b of rows) {
      db.prepare("UPDATE stock_reservations SET status = 'RELEASED' WHERE booking_id = ? AND status = 'ACTIVE'").run(b.id);
      db.prepare("UPDATE bookings SET status = 'EXPIRED', updated_at = ? WHERE id = ?").run(nowIso(), b.id);
      if (b.paid_amount > 0) {
        const lines =
          b.refund_policy === "REFUNDABLE"
            ? [
                { account_code: COA.UANG_MUKA, debit: b.paid_amount, credit: 0 },
                { account_code: COA.KAS, debit: 0, credit: b.paid_amount },
              ]
            : [
                { account_code: COA.UANG_MUKA, debit: b.paid_amount, credit: 0 },
                { account_code: COA.PENDAPATAN_LAIN, debit: 0, credit: b.paid_amount },
              ];
        insertJournal(db, {
          entry_date: today,
          description: b.refund_policy === "REFUNDABLE" ? "Refund DP booking expired" : "DP hangus booking expired",
          ref_type: "BOOKING_EXPIRE",
          ref_id: b.id,
          lines,
        }, null);
      }
      audit({ action: "BOOKING_EXPIRED", entityType: "BOOKING", entityId: b.id, after: { paid_amount: b.paid_amount } });
    }
    return rows.length;
  })();
}

export function listQrCodes() {
  return getDb().prepare("SELECT * FROM qr_codes ORDER BY created_at DESC").all();
}

export function listBookingRules() {
  return getDb().prepare("SELECT * FROM booking_rules WHERE is_active = 1 ORDER BY name").all();
}

export function listBookings() {
  return getDb()
    .prepare(
      `SELECT b.*, c.name AS customer_name, c.phone, v.name AS variant_name, bi.qty
       FROM bookings b JOIN customers c ON c.id = b.customer_id
       JOIN booking_items bi ON bi.booking_id = b.id
       JOIN product_variants v ON v.id = bi.variant_id
       ORDER BY b.created_at DESC`,
    )
    .all();
}

export interface CustomerHistoryItem {
  id: string;
  code: string;
  status: string;
  total: number;
  dpAmount: number;
  paidAmount: number;
  deadline: string;
  eventDate: string | null;
  paymentMethod: PaymentMethod;
  deliveryAddress: string | null;
  createdAt: string;
  items: Array<{
    productName: string;
    variantName: string;
    category: Category;
    qty: number;
    unit: string;
    lineTotal: number;
  }>;
}

/** Riwayat booking/pesanan milik satu akun pelanggan website. */
export function listCustomerHistory(customerId: string): CustomerHistoryItem[] {
  const db = getDb();
  const rows = db.prepare(
    `SELECT id, code, status, total, dp_amount, paid_amount, deadline, event_date,
            preferred_payment_method, delivery_address, created_at
     FROM bookings WHERE customer_id = ? ORDER BY created_at DESC`,
  ).all(customerId) as Array<{
    id: string; code: string; status: string; total: number; dp_amount: number;
    paid_amount: number; deadline: string; event_date: string | null;
    preferred_payment_method: PaymentMethod; delivery_address: string | null; created_at: string;
  }>;
  const itemStmt = db.prepare(
    `SELECT bi.qty, bi.line_total, p.name AS productName, v.name AS variantName, v.unit, p.category
     FROM booking_items bi
     JOIN product_variants v ON v.id = bi.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE bi.booking_id = ? ORDER BY p.name, v.name`,
  );
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    status: row.status,
    total: row.total,
    dpAmount: row.dp_amount,
    paidAmount: row.paid_amount,
    deadline: row.deadline,
    eventDate: row.event_date,
    paymentMethod: row.preferred_payment_method,
    deliveryAddress: row.delivery_address,
    createdAt: row.created_at,
    items: (itemStmt.all(row.id) as Array<{
      qty: number; line_total: number; productName: string; variantName: string; unit: string; category: Category;
    }>).map((item) => ({
      productName: item.productName,
      variantName: item.variantName,
      category: item.category,
      qty: item.qty,
      unit: item.unit,
      lineTotal: item.line_total,
    })),
  }));
}

export function openShift(cashierId: string, openingCash: number) {
  if (openingCash < 0) throw new BizError("Modal awal tidak valid");
  const id = newId();
  getDb().prepare(
    `INSERT INTO cashier_shifts (id, cashier_id, opened_at, opening_cash, status, opened_by)
     VALUES (?,?,?,?,'OPEN',?)`,
  ).run(id, cashierId, nowIso(), openingCash, cashierId);
  audit({ actorId: cashierId, action: "SHIFT_OPENED", entityType: "SHIFT", entityId: id, after: { openingCash } });
  return { id, openingCash };
}

export function getOpenShift(cashierId = "usr-kasir") {
  return getDb().prepare("SELECT * FROM cashier_shifts WHERE cashier_id = ? AND status = 'OPEN' ORDER BY opened_at DESC LIMIT 1")
    .get(cashierId) as Record<string, unknown> | undefined;
}

export function closeShift(shiftId: string, closingCash: number, actorId: string) {
  const db = getDb();
  return db.transaction(() => {
    const shift = db.prepare("SELECT * FROM cashier_shifts WHERE id = ?").get(shiftId) as { status: string } | undefined;
    if (!shift || shift.status !== "OPEN") throw new BizError("Shift tidak aktif", "INVALID_STATE", 409);
    db.prepare("UPDATE cashier_shifts SET status = 'CLOSED', closed_at = ?, closing_cash = ? WHERE id = ?")
      .run(nowIso(), closingCash, shiftId);
    audit({ actorId, action: "SHIFT_CLOSED", entityType: "SHIFT", entityId: shiftId, after: { closingCash } });
    return { shiftId, status: "CLOSED" };
  })();
}

export interface PosItemInput {
  variantId: string;
  qty: number;
}

export interface PosInput {
  clientTxnId: string;
  shiftId: string;
  cashierId: string;
  items: PosItemInput[];
  discount: number;
  paymentMethod: PaymentMethod;
  idempotencyKey?: string;
  requestHash?: string;
  offline?: boolean;
}

export function createSalesTransaction(input: PosInput) {
  if (!isPaymentMethod(input.paymentMethod)) {
    throw new BizError("Metode pembayaran tidak dikenal", "INVALID_PAYMENT_METHOD", 400);
  }
  const db = getDb();
  return db.transaction(() => {
    const key = input.idempotencyKey ?? input.clientTxnId;
    const existing = db.prepare("SELECT * FROM idempotency_keys WHERE scope = 'POS' AND key = ?").get(key) as
      | { request_hash: string; response_status: number; response_body: string }
      | undefined;
    if (existing) {
      if (input.requestHash && existing.request_hash !== input.requestHash) {
        throw new BizError("Idempotency key sudah dipakai untuk request berbeda", "IDEMPOTENCY_CONFLICT", 409);
      }
      return { ...(JSON.parse(existing.response_body) as Record<string, unknown>), replayed: true };
    }
    if (!input.clientTxnId?.trim()) throw new BizError("client_txn_id wajib diisi");
    const shift = db.prepare("SELECT status FROM cashier_shifts WHERE id = ?").get(input.shiftId) as { status: string } | undefined;
    if (!shift || shift.status !== "OPEN") throw new BizError("Shift kasir belum dibuka atau sudah ditutup", "INVALID_STATE", 409);
    if (!input.items.length) throw new BizError("Keranjang kosong");

    const lines: Array<{ variantId: string; lotId: string; qty: number; unitPrice: number; lineTotal: number }> = [];
    const journalByCategory = new Map<Category, number>();
    const salesByCategory = new Map<Category, number>();
    let subtotal = 0;
    for (const item of input.items) {
      const variant = getVariant(item.variantId, "POS");
      if (variant.available < item.qty) {
        throw new BizError(`Stok ${variant.variantName} tidak cukup (tersedia ${variant.available})`, "INSUFFICIENT_STOCK", 409);
      }
      const lots = db.prepare(
        "SELECT id, qty_on_hand, cost_per_unit, received_at FROM inventory_lots WHERE variant_id = ? AND qty_on_hand > 0",
      ).all(item.variantId) as Array<{ id: string; qty_on_hand: number; cost_per_unit: number; received_at: string }>;
      const alloc = allocateFifo(
        lots.map((l) => ({ id: l.id, qtyOnHand: l.qty_on_hand, costPerUnit: l.cost_per_unit, receivedAt: l.received_at })),
        item.qty,
      );
      const lineTotal = calcLineTotal(item.qty, variant.price);
      subtotal = Math.round((subtotal + lineTotal) * 100) / 100;
      salesByCategory.set(variant.category, (salesByCategory.get(variant.category) ?? 0) + lineTotal);
      lines.push({ variantId: variant.variantId, lotId: alloc[0].lotId, qty: roundQty(item.qty), unitPrice: variant.price, lineTotal });
      for (const a of alloc) {
        db.prepare("UPDATE inventory_lots SET qty_on_hand = ROUND(qty_on_hand - ?, 3) WHERE id = ?").run(a.qty, a.lotId);
        db.prepare(
          `INSERT INTO stock_movements (id, lot_id, movement_type, qty, reason_code, ref_type, ref_id, user_id, created_at)
           VALUES (?,?,'OUT_SALE',?,'SALE','SALES_TXN',?,?,?)`,
        ).run(newId(), a.lotId, a.qty, input.clientTxnId, input.cashierId, nowIso());
        journalByCategory.set(variant.category, (journalByCategory.get(variant.category) ?? 0) + a.hpp);
      }
    }
    const discount = Math.max(0, input.discount);
    const total = Math.round((subtotal - discount) * 100) / 100;
    if (total < 0) throw new BizError("Diskon melebihi subtotal");
    const txnId = newId();
    const status = input.offline ? "PENDING_SYNC" : "SYNCED";
    db.prepare(
      `INSERT INTO sales_transactions (id, client_txn_id, shift_id, cashier_id, status, payment_method, subtotal, discount, total, created_at, synced_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(txnId, input.clientTxnId, input.shiftId, input.cashierId, status, input.paymentMethod, subtotal, discount, total, nowIso(), input.offline ? null : nowIso());
    const lineStmt = db.prepare(
      `INSERT INTO sales_lines (id, txn_id, variant_id, lot_id, qty, unit_price, line_total) VALUES (?,?,?,?,?,?,?)`,
    );
    for (const l of lines) lineStmt.run(newId(), txnId, l.variantId, l.lotId, l.qty, l.unitPrice, l.lineTotal);

    if (input.paymentMethod !== "CASH") {
      db.prepare(
        `INSERT INTO payments (id, ref_type, ref_id, method, amount, status, gateway, gateway_ref, created_at)
         VALUES (?,'SALES',?,?,?,'PAID',?,?,?)`,
      ).run(newId(), txnId, input.paymentMethod, total, "POS", `POS-${input.clientTxnId}`, nowIso());
    }

    const today = nowIso().slice(0, 10);
    for (const [category, hpp] of journalByCategory) {
      const entryRef = `${txnId}-${category}`;
      const categorySales = salesByCategory.get(category) ?? 0;
      const categoryDiscount = Math.round(discount * (subtotal > 0 ? categorySales / subtotal : 1) * 100) / 100;
      const sales = buildSalesEntry({
        method: input.paymentMethod,
        category,
        total: categorySales,
        discount: categoryDiscount,
        refId: entryRef,
        date: today,
      });
      insertJournal(db, { ...sales, ref_type: "SALES_TXN" }, input.cashierId);
      const hppEntry = buildHppEntry({ category, hpp, refId: entryRef, date: today });
      insertJournal(db, { ...hppEntry, ref_type: "SALES_HPP" }, input.cashierId);
    }

    const response = {
      txnId,
      clientTxnId: input.clientTxnId,
      status,
      subtotal,
      discount,
      total,
      paymentMethod: input.paymentMethod,
      items: lines.map((l) => ({ variantId: l.variantId, qty: l.qty, unitPrice: l.unitPrice, lineTotal: l.lineTotal })),
      createdAt: nowIso(),
    };
    const hash = input.requestHash ?? createHash("sha256")
      .update(JSON.stringify({ items: input.items, shiftId: input.shiftId, discount: input.discount, paymentMethod: input.paymentMethod }))
      .digest("hex");
    db.prepare(
      `INSERT INTO idempotency_keys (scope, key, request_hash, response_status, response_body, created_at, expires_at)
       VALUES ('POS',?,?,?,?,?,datetime('now','+7 days'))`,
    ).run(key, hash, 201, JSON.stringify(response), nowIso());
    audit({ actorId: input.cashierId, action: "POS_TRANSACTION", entityType: "SALES_TXN", entityId: txnId, after: response });
    return { ...response, replayed: false };
  })();
}

export function voidTransaction(txnId: string, actorId: string) {
  const db = getDb();
  return db.transaction(() => {
    const txn = db.prepare("SELECT * FROM sales_transactions WHERE id = ?").get(txnId) as
      | { id: string; status: string; total: number }
      | undefined;
    if (!txn) throw new BizError("Transaksi tidak ditemukan", "NOT_FOUND", 404);
    if (txn.status === "VOIDED") throw new BizError("Transaksi sudah di-void", "INVALID_STATE", 409);
    const entries = db.prepare(
      `SELECT * FROM journal_entries
       WHERE reversal_of IS NULL AND ref_type IN ('SALES_TXN','SALES_HPP')
         AND (ref_id = ? OR ref_id LIKE ?)`,
    ).all(txnId, `${txnId}-%`) as Array<{
      id: string; entry_date: string; description: string; ref_type: string; ref_id: string;
    }>;
    for (const e of entries) {
      const lines = db.prepare("SELECT account_code, debit, credit FROM journal_lines WHERE entry_id = ? ORDER BY line_no")
        .all(e.id) as Array<{ account_code: string; debit: number; credit: number }>;
      const reversal: JournalEntryInput = {
        entry_date: nowIso().slice(0, 10),
        description: `Reversal: ${e.description}`,
        ref_type: "REVERSAL",
        ref_id: txnId,
        reversal_of: e.id,
        lines: lines.map((l) => ({ account_code: l.account_code, debit: l.credit, credit: l.debit })),
      };
      insertJournal(db, reversal, actorId);
    }
    const saleLines = db.prepare("SELECT lot_id, qty FROM sales_lines WHERE txn_id = ?").all(txnId) as Array<{ lot_id: string; qty: number }>;
    for (const l of saleLines) {
      db.prepare("UPDATE inventory_lots SET qty_on_hand = ROUND(qty_on_hand + ?, 3) WHERE id = ?").run(l.qty, l.lot_id);
      db.prepare(
        `INSERT INTO stock_movements (id, lot_id, movement_type, qty, reason_code, ref_type, ref_id, user_id, created_at)
         VALUES (?,?,'IN_RETURN',?,'VOID','SALES_TXN',?,?,?)`,
      ).run(newId(), l.lot_id, l.qty, txnId, actorId, nowIso());
    }
    db.prepare("UPDATE sales_transactions SET status = 'VOIDED' WHERE id = ?").run(txnId);
    audit({ actorId, action: "POS_VOID", entityType: "SALES_TXN", entityId: txnId, after: { total: txn.total, reversalCount: entries.length } });
    return { txnId, status: "VOIDED" };
  })();
}

export interface StockInput {
  variantId: string;
  type: "IN_PURCHASE" | "OUT_SHRINK" | "ADJUST_IN" | "ADJUST_OUT";
  qty: number;
  costPerUnit?: number;
  reasonCode: string;
  refId?: string;
  actorId?: string;
  paidCash?: boolean;
}

export function createStockMovement(input: StockInput) {
  const db = getDb();
  return db.transaction(() => {
    const variant = db.prepare(
      "SELECT p.category, p.name AS productName, v.name AS variantName FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?",
    ).get(input.variantId) as { category: Category; productName: string; variantName: string } | undefined;
    if (!variant) throw new BizError("Varian tidak ditemukan", "NOT_FOUND", 404);
    if (input.qty <= 0) throw new BizError("Qty harus > 0");
    const refId = input.refId ?? newId();
    const today = nowIso().slice(0, 10);

    if (input.type === "IN_PURCHASE" || input.type === "ADJUST_IN") {
      const cost = input.costPerUnit;
      if (!cost || cost <= 0) throw new BizError("cost_per_unit wajib > 0 untuk stok masuk");
      const lotNo = `${input.type === "IN_PURCHASE" ? "IN" : "ADJ"}-${Date.now().toString(36).toUpperCase()}`;
      const lotId = newId();
      db.prepare(
        `INSERT INTO inventory_lots (id, variant_id, lot_no, qty_on_hand, cost_per_unit, received_at) VALUES (?,?,?,?,?,?)`,
      ).run(lotId, input.variantId, lotNo, roundQty(input.qty), cost, nowIso());
      db.prepare(
        `INSERT INTO stock_movements (id, lot_id, movement_type, qty, reason_code, ref_type, ref_id, user_id, created_at)
         VALUES (?,?,?,?,?,'PURCHASE',?,?,?)`,
      ).run(newId(), lotId, input.type, roundQty(input.qty), input.reasonCode, refId, input.actorId ?? null, nowIso());
      const amount = calcLineTotal(input.qty, cost);
      const entry =
        input.type === "IN_PURCHASE"
          ? buildReceiveEntry({ category: variant.category, amount, refId, date: today, paidCash: input.paidCash ?? false })
          : buildSurplusEntry({ category: variant.category, amount, refId, date: today });
      insertJournal(db, { ...entry, ref_type: input.type === "IN_PURCHASE" ? "PURCHASE" : "ADJUSTMENT" }, input.actorId ?? null);
      audit({ actorId: input.actorId ?? null, action: "STOCK_IN", entityType: "STOCK", entityId: refId, after: { qty: input.qty, cost } });
      return { refId, lotId, amount };
    }

    const lots = db.prepare("SELECT id, qty_on_hand, cost_per_unit, received_at FROM inventory_lots WHERE variant_id = ? AND qty_on_hand > 0")
      .all(input.variantId) as Array<{ id: string; qty_on_hand: number; cost_per_unit: number; received_at: string }>;
    const alloc = allocateFifo(
      lots.map((l) => ({ id: l.id, qtyOnHand: l.qty_on_hand, costPerUnit: l.cost_per_unit, receivedAt: l.received_at })),
      input.qty,
    );
    let amount = 0;
    for (const a of alloc) {
      db.prepare("UPDATE inventory_lots SET qty_on_hand = ROUND(qty_on_hand - ?, 3) WHERE id = ?").run(a.qty, a.lotId);
      db.prepare(
        `INSERT INTO stock_movements (id, lot_id, movement_type, qty, reason_code, ref_type, ref_id, user_id, created_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
      ).run(newId(), a.lotId, input.type, a.qty, input.reasonCode, input.type === "OUT_SHRINK" ? "SHRINK" : "ADJUSTMENT", refId, input.actorId ?? null, nowIso());
      amount += a.hpp;
    }
    const entry = buildShrinkEntry({
      category: variant.category,
      amount,
      refId,
      date: today,
      adjustment: input.type === "ADJUST_OUT",
    });
    insertJournal(db, entry, input.actorId ?? null);
    audit({ actorId: input.actorId ?? null, action: "STOCK_OUT", entityType: "STOCK", entityId: refId, after: { qty: input.qty, amount } });
    return { refId, amount };
  })();
}

type Db = ReturnType<typeof getDb>;

/** Selaraskan harga katalog dengan harga dasar varian, dengan rasio grosir yang tetap. */
function syncVariantPrices(db: Db, variantId: string, basePrice: number) {
  const existing = db.prepare(
    "SELECT id, channel, price FROM price_lists WHERE variant_id = ? AND effective_to IS NULL",
  ).all(variantId) as Array<{ id: string; channel: Channel; price: number }>;
  const publicPrice = existing.find((p) => p.channel === "PUBLIC")?.price ?? basePrice;
  const wholesalePrice = existing.find((p) => p.channel === "WHOLESALE")?.price ?? basePrice;
  const ratio = publicPrice > 0 ? wholesalePrice / publicPrice : 1;
  const t = nowIso();
  for (const channel of ["PUBLIC", "POS", "WHOLESALE"] as const) {
    const price = channel === "WHOLESALE" ? Math.round(basePrice * ratio) : basePrice;
    const row = existing.find((p) => p.channel === channel);
    if (row) {
      db.prepare("UPDATE price_lists SET price = ? WHERE id = ?").run(price, row.id);
    } else {
      db.prepare(
        `INSERT INTO price_lists (id, variant_id, channel, price, effective_from) VALUES (?,?,?,?,?)`,
      ).run(newId(), variantId, channel, price, t);
    }
  }
}

export interface ProductRow {
  id: string;
  sku: string;
  name: string;
  category: Category;
  description: string | null;
  variantId: string | null;
  variantSku: string | null;
  variantName: string | null;
  unit: string | null;
  basePrice: number | null;
}

export function listProducts(): ProductRow[] {
  return getDb().prepare(`
    SELECT p.*, v.id AS variantId, v.sku AS variantSku, v.name AS variantName,
           v.unit, v.base_price AS basePrice
    FROM products p
    LEFT JOIN product_variants v ON v.product_id = p.id AND v.is_active = 1
      AND v.id = (SELECT MIN(v2.id) FROM product_variants v2 WHERE v2.product_id = p.id AND v2.is_active = 1)
    WHERE p.is_active = 1
    ORDER BY p.category, p.name
  `).all() as ProductRow[];
}

export function createProduct(input: {
  sku: string;
  name: string;
  category: Category;
  description?: string;
  variantName: string;
  unit: string;
  basePrice: number;
  actorId?: string;
}) {
  const db = getDb();
  return db.transaction(() => {
    const id = newId();
    const variantId = newId();
    const t = nowIso();
    db.prepare(
      `INSERT INTO products (id, sku, name, category, description, created_at, updated_at) VALUES (?,?,?,?,?,?,?)`,
    ).run(id, input.sku, input.name, input.category, input.description ?? null, t, t);
    db.prepare(
      `INSERT INTO product_variants (id, product_id, sku, name, unit, base_price, is_active) VALUES (?,?,?,?,?,?,1)`,
    ).run(variantId, id, `${input.sku}-VAR`, input.variantName, input.unit, input.basePrice);
    syncVariantPrices(db, variantId, input.basePrice);
    audit({ actorId: input.actorId ?? null, action: "PRODUCT_CREATED", entityType: "PRODUCT", entityId: id, after: input });
    return { id, variantId };
  })();
}

/** Ubah data produk beserta varian dan harga katalognya. */
export function updateProduct(input: {
  id: string;
  sku: string;
  name: string;
  category: Category;
  description?: string;
  variantName?: string;
  unit?: string;
  basePrice?: number;
  actorId?: string;
}) {
  const db = getDb();
  return db.transaction(() => {
    const product = db.prepare("SELECT id, description FROM products WHERE id = ? AND is_active = 1").get(input.id) as
      | { id: string; description: string | null }
      | undefined;
    if (!product) throw new BizError("Produk tidak ditemukan", "NOT_FOUND", 404);

    const duplicate = db.prepare("SELECT id FROM products WHERE sku = ? AND id <> ?").get(input.sku, input.id);
    if (duplicate) throw new BizError("SKU sudah digunakan produk lain", "DUPLICATE_SKU", 409);

    const variant = db.prepare(
      "SELECT id, name, unit, base_price FROM product_variants WHERE product_id = ? AND is_active = 1 ORDER BY id LIMIT 1",
    ).get(input.id) as { id: string; name: string; unit: string; base_price: number } | undefined;
    const basePrice = input.basePrice ?? variant?.base_price ?? 0;

    db.prepare(
      `UPDATE products SET sku = ?, name = ?, category = ?, description = ?, updated_at = ? WHERE id = ?`,
    ).run(
      input.sku, input.name, input.category,
      input.description ?? product.description, nowIso(), input.id,
    );

    if (variant) {
      db.prepare(
        `UPDATE product_variants SET name = ?, unit = ?, base_price = ? WHERE id = ?`,
      ).run(input.variantName ?? variant.name, input.unit ?? variant.unit, basePrice, variant.id);
      syncVariantPrices(db, variant.id, basePrice);
    }

    audit({ actorId: input.actorId ?? null, action: "PRODUCT_UPDATED", entityType: "PRODUCT", entityId: input.id, after: input });
    return { id: input.id };
  })();
}

/** Hapus produk secara lunak: riwayat transaksi & jurnal tetap utuh. */
export function deleteProduct(id: string, actorId?: string) {
  const db = getDb();
  return db.transaction(() => {
    const product = db.prepare("SELECT id FROM products WHERE id = ? AND is_active = 1").get(id) as { id: string } | undefined;
    if (!product) throw new BizError("Produk tidak ditemukan", "NOT_FOUND", 404);
    db.prepare("UPDATE products SET is_active = 0, updated_at = ? WHERE id = ?").run(nowIso(), id);
    db.prepare("UPDATE product_variants SET is_active = 0 WHERE product_id = ?").run(id);
    audit({ actorId: actorId ?? null, action: "PRODUCT_DELETED", entityType: "PRODUCT", entityId: id });
    return { id };
  })();
}

export function createQr(input: { code: string; kind: string; refId: string; actorId?: string }) {
  getDb().prepare(
    `INSERT INTO qr_codes (id, code, kind, ref_id, is_active, created_by, created_at) VALUES (?,?,?,?,1,?,?)`,
  ).run(newId(), input.code, input.kind, input.refId, input.actorId ?? null, nowIso());
  audit({ actorId: input.actorId ?? null, action: "QR_CREATED", entityType: "QR", entityId: input.code });
  return { code: input.code };
}

export function listJournal(limit = 100) {
  const db = getDb();
  const entries = db.prepare("SELECT * FROM journal_entries ORDER BY entry_date DESC, created_at DESC LIMIT ?").all(limit) as Array<Record<string, unknown>>;
  const stmt = db.prepare("SELECT account_code, debit, credit FROM journal_lines WHERE entry_id = ? ORDER BY line_no");
  return entries.map((e) => ({ ...e, lines: stmt.all(e.id) }));
}

export function reportTrialBalance() {
  return getDb().prepare(
    `SELECT a.code, a.name, a.type,
       ROUND(COALESCE(SUM(l.debit),0),2) AS debit, ROUND(COALESCE(SUM(l.credit),0),2) AS credit,
       ROUND(COALESCE(SUM(l.debit),0) - COALESCE(SUM(l.credit),0),2) AS saldo
     FROM accounts a LEFT JOIN journal_lines l ON l.account_code = a.code
     GROUP BY a.code, a.name, a.type ORDER BY a.code`,
  ).all();
}

export function reportProfitLoss() {
  const rows = reportTrialBalance() as Array<{ type: string; saldo: number; name: string; code: string }>;
  const revenue = rows.filter((r) => r.type === "REVENUE" || r.type === "CONTRA_REVENUE");
  const expense = rows.filter((r) => r.type === "EXPENSE");
  // Akun pendapatan bertipe kredit => saldo negatif; kontra pendapatan debit => positif.
  const pendapatan = -revenue.reduce((s, r) => s + r.saldo, 0);
  const beban = expense.reduce((s, r) => s + r.saldo, 0);
  return { pendapatan, beban, laba: pendapatan - beban, revenue, expense };
}

export function reportBalanceSheet() {
  const rows = reportTrialBalance() as Array<{ type: string; saldo: number }>;
  const total = (type: string) => rows.filter((r) => r.type === type).reduce((s, r) => s + r.saldo, 0);
  const aset = total("ASSET");
  const liabilitas = -total("LIABILITY"); // kredit = saldo negatif → dibalik jadi positif
  const ekuitas = -total("EQUITY");
  return { aset, liabilitas, ekuitas, selisih: aset - liabilitas - ekuitas - reportProfitLoss().laba };
}

export function dashboard() {
  const db = getDb();
  const scalar = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  const byMethod = db.prepare(
    `SELECT payment_method AS method, COUNT(*) AS count, COALESCE(SUM(total), 0) AS total
     FROM sales_transactions WHERE status != 'VOIDED' GROUP BY payment_method`,
  ).all() as Array<{ method: string; count: number; total: number }>;
  const totals = new Map(byMethod.map((row) => [row.method, row]));
  return {
    products: scalar("SELECT COUNT(*) AS n FROM products WHERE is_active = 1"),
    lowStock: scalar("SELECT COUNT(*) AS n FROM v_stock_availability WHERE available > 0 AND available < 10"),
    activeBookings: scalar("SELECT COUNT(*) AS n FROM bookings WHERE status IN ('PENDING_PAYMENT','DP_PAID','PAID','CONFIRMED')"),
    todaySales: (db.prepare("SELECT COALESCE(SUM(total),0) AS n FROM sales_transactions WHERE date(created_at) = date('now') AND status != 'VOIDED'").get() as { n: number }).n,
    journalEntries: scalar("SELECT COUNT(*) AS n FROM journal_entries"),
    salesByPaymentMethod: PAYMENT_METHODS.map((m) => {
      const row = totals.get(m.code);
      return { method: m.code, label: m.label, icon: m.icon, count: row?.count ?? 0, total: row?.total ?? 0 };
    }),
  };
}

export function hashRequest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

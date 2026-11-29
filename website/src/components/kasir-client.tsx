"use client";

import { useCallback, useEffect, useState } from "react";
import { calcLineTotal, PAYMENT_METHODS, paymentLabel, type PaymentMethod } from "@/lib/pricing";
import { dequeueTxn, enqueueTxn, listQueue } from "@/lib/outbox";
import type { Role } from "@/lib/services";
import type { Category } from "@/lib/journal";
import { CATEGORIES, CATEGORY_FILTER_LABEL } from "@/lib/categories";
import { ProductArt } from "@/components/product-art";

interface Shift { id: string; opening_cash: number; opened_at: string }
interface Product {
  variantId: string; productName: string; variantName: string; category: Category; unit: string;
  price: number; status: string; available: number;
}
interface CartLine extends Product { qty: number }
interface Receipt {
  txnId: string; clientTxnId: string; status: string; subtotal: number; discount: number;
  total: number; paymentMethod?: PaymentMethod; createdAt: string; items: Array<{ qty: number; unitPrice: number; lineTotal: number }>;
  replayed?: boolean; local?: boolean;
}

const rupiah = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export function KasirClient({ role }: { role: Role }) {
  const allowed = role === "CASHIER" || role === "MANAGER";
  const [products, setProducts] = useState<Product[]>([]);
  const [category, setCategory] = useState<Category | "SEMUA">("SEMUA");
  const [shift, setShift] = useState<Shift | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [method, setMethod] = useState<PaymentMethod>("QRIS");
  const [discount, setDiscount] = useState(0);
  const [opening, setOpening] = useState(200000);
  const [closing, setClosing] = useState(0);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const load = useCallback(async () => {
    const [cat, sh, queue] = await Promise.all([
      fetch("/api/catalog?channel=POS").then((r) => r.json()),
      fetch("/api/pos/shifts").then((r) => r.json()),
      listQueue().catch(() => []),
    ]);
    setProducts(cat.items ?? []);
    setShift(sh.shift ?? null);
    setPending(queue.length);
  }, []);

  useEffect(() => {
    setOnline(navigator.onLine);
    void load();
    const registerSync = () => {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.ready
          .then((reg) => (reg as ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } }).sync?.register("pos-sync"))
          .catch(() => undefined);
      }
    };
    const on = () => { setOnline(true); registerSync(); void load(); };
    const off = () => setOnline(false);
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "POS_SYNCED") void load();
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [load]);

  const subtotal = cart.reduce((s, l) => s + calcLineTotal(l.qty, l.price), 0);
  const total = Math.max(0, subtotal - discount);

  function add(product: Product) {
    if (product.status === "HABIS") return;
    setError("");
    setCart((prev) => {
      const found = prev.find((l) => l.variantId === product.variantId);
      if (found) return prev.map((l) => l.variantId === product.variantId ? { ...l, qty: Math.min(l.qty + 1, product.available) } : l);
      return [...prev, { ...product, qty: 1 }];
    });
  }

  function changeQty(variantId: string, qty: number) {
    setCart((prev) => prev.map((l) => l.variantId === variantId ? { ...l, qty: Math.max(0, Math.min(qty, l.available)) } : l).filter((l) => l.qty > 0));
  }

  async function postTxn(payload: Record<string, unknown>, key: string) {
    const res = await fetch("/api/pos/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Transaksi gagal");
    return data as Receipt;
  }

  async function checkout() {
    if (!shift) { setError("Buka shift terlebih dahulu"); return; }
    if (!cart.length) { setError("Keranjang masih kosong"); return; }
    setBusy(true);
    setError("");
    const clientTxnId = `TX-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
      clientTxnId,
      shiftId: shift.id,
      items: cart.map((l) => ({ variantId: l.variantId, qty: l.qty })),
      discount,
      paymentMethod: method,
    };
    try {
      if (!online) {
        await enqueueTxn({ clientTxnId, payload, createdAt: new Date().toISOString() });
        setReceipt({ ...payload, txnId: "PENDING", subtotal, total, createdAt: new Date().toISOString(), items: [], status: "PENDING_SYNC", local: true });
        setPending((p) => p + 1);
        if ("serviceWorker" in navigator) {
          navigator.serviceWorker.ready
            .then((reg) => (reg as ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } }).sync?.register("pos-sync"))
            .catch(() => undefined);
        }
      } else {
        const data = await postTxn(payload, clientTxnId);
        setReceipt(data);
      }
      setCart([]);
      setDiscount(0);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transaksi gagal");
    } finally {
      setBusy(false);
    }
  }

  async function syncQueue() {
    setBusy(true);
    setError("");
    try {
      const queue = await listQueue();
      for (const item of queue) {
        await postTxn(item.payload, item.clientTxnId);
        await dequeueTxn(item.clientTxnId);
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? `Sinkron gagal: ${e.message}` : "Sinkron gagal");
    } finally {
      setBusy(false);
    }
  }

  async function openShift() {
    setBusy(true);
    const res = await fetch("/api/pos/shifts", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ openingCash: opening }),
    });
    if (res.ok) { const d = await res.json(); setShift(d.shift); }
    setBusy(false);
    await load();
  }

  async function closeShiftNow() {
    if (!shift) return;
    setBusy(true);
    const res = await fetch(`/api/pos/shifts/${shift.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ closingCash: closing }),
    });
    if (res.ok) setShift(null);
    setBusy(false);
    await load();
  }

  if (!allowed) {
    return (
      <div className="card mx-auto max-w-xl p-8 text-center">
        <p className="text-3xl">🔒</p>
        <h1 className="mt-3 text-xl font-bold text-leaf-900">Halaman Kasir</h1>
        <p className="mt-2 text-sm text-black/55">Pilih <strong>Kasir</strong> atau <strong>Manajer</strong> di kanan atas, lalu masukkan password untuk mengakses POS.</p>
      </div>
    );
  }

  const visibleProducts = category === "SEMUA" ? products : products.filter((p) => p.category === category);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-leaf-900">Kasir POS</h1>
          <p className="text-sm text-black/55">Transaksi per berat/kuantitas · stok dikurangi server · struk 58 mm</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`badge ${online ? "bg-leaf-100 text-leaf-700" : "bg-red-50 text-red-600"}`}>
            {online ? "● Online" : "● Offline"}
          </span>
          {pending > 0 && <button className="btn-ghost" onClick={syncQueue} disabled={busy}>Sinkron {pending} antrean</button>}
        </div>
      </div>

      {!online && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Internet putus. Transaksi tetap bisa diproses dan disimpan di antrean (PENDING_SYNC). Stok baru berkurang setelah sinkron.
        </div>
      )}

      {!shift ? (
        <div className="card mx-auto max-w-md p-6">
          <h2 className="text-lg font-bold text-leaf-900">Buka Shift</h2>
          <p className="mt-1 text-xs text-black/50">Modal awal kas diperlukan sebelum transaksi.</p>
          <label className="label mt-4">Modal awal (Rp)</label>
          <input className="input" type="number" min="0" step="1000" value={opening} onChange={(e) => setOpening(Number(e.target.value))} />
          <button className="btn-primary mt-4 w-full" onClick={openShift} disabled={busy}>Buka Shift</button>
        </div>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
            <section>
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-black/45">Pilih Produk</h2>
              <div className="mb-3 flex flex-wrap gap-2">
                {(["SEMUA", ...CATEGORIES] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setCategory(k)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${category === k ? "bg-leaf-600 text-white" : "border border-black/10 bg-white hover:bg-leaf-50"}`}
                  >
                    {k === "SEMUA" ? "Semua" : CATEGORY_FILTER_LABEL[k]}
                  </button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {visibleProducts.map((p) => (
                  <button key={p.variantId} onClick={() => add(p)} disabled={p.status === "HABIS"}
                    className="card p-4 text-left transition hover:border-leaf-500 hover:shadow disabled:opacity-50">
                    <div className="flex items-start justify-between gap-2">
                      <ProductArt variantId={p.variantId} className="h-14 w-14 shrink-0" />
                      <span className={`badge ${p.status === "HABIS" ? "bg-black/5 text-black/50" : "bg-leaf-100 text-leaf-700"}`}>{p.status}</span>
                    </div>
                    <p className="mt-2 text-sm font-bold text-leaf-900">{p.variantName}</p>
                    <p className="text-sm font-semibold text-leaf-600">{rupiah(p.price)} / {p.unit}</p>
                    <p className="mt-1 text-[11px] text-black/45">Tersedia {p.available} {p.unit}</p>
                  </button>
                ))}
                {visibleProducts.length === 0 && (
                  <p className="col-span-full card p-6 text-center text-sm text-black/45">Tidak ada produk pada kategori ini.</p>
                )}
              </div>
            </section>

            <aside className="card h-fit p-5">
              <h2 className="text-lg font-bold text-leaf-900">Keranjang</h2>
              <div className="mt-4 space-y-3">
                {cart.length === 0 && <p className="py-8 text-center text-sm text-black/40">Belum ada item.</p>}
                {cart.map((l) => (
                  <div key={l.variantId} className="flex items-center gap-2 border-b border-black/5 pb-3">
                    <div className="flex-1">
                      <p className="text-sm font-semibold">{l.variantName}</p>
                      <p className="text-xs text-black/45">{rupiah(l.price)} / {l.unit}</p>
                    </div>
                    <input className="input w-20 text-right" type="number" step="0.001" min="0.001" max={l.available}
                      value={l.qty} onChange={(e) => changeQty(l.variantId, Number(e.target.value))} />
                    <span className="w-20 text-right text-sm font-bold">{rupiah(calcLineTotal(l.qty, l.price))}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid gap-3">
                <div>
                  <label className="label">Metode pembayaran</label>
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Metode pembayaran">
                    {PAYMENT_METHODS.map((m) => (
                      <button
                        key={m.code}
                        type="button"
                        role="radio"
                        aria-checked={method === m.code}
                        onClick={() => setMethod(m.code)}
                        className={`rounded-xl border p-2 text-center transition ${
                          method === m.code
                            ? "border-leaf-600 bg-leaf-50 ring-1 ring-leaf-500"
                            : "border-black/10 hover:border-leaf-400"
                        }`}
                      >
                        <span className="block text-lg leading-none">{m.icon}</span>
                        <span className="mt-1 block text-[10px] font-bold leading-tight text-leaf-900">{m.label}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-black/45">
                    {PAYMENT_METHODS.find((m) => m.code === method)?.hint}
                  </p>
                </div>
                <div><label className="label">Diskon (Rp)</label><input className="input" type="number" min="0" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} /></div>
              </div>
              <div className="mt-4 space-y-1 rounded-xl bg-leaf-50 p-4 text-sm">
                <div className="flex justify-between"><span className="text-black/60">Subtotal</span><span>{rupiah(subtotal)}</span></div>
                <div className="flex justify-between"><span className="text-black/60">Diskon</span><span>-{rupiah(discount)}</span></div>
                <div className="flex justify-between border-t border-leaf-200 pt-2 text-base font-extrabold text-leaf-700"><span>Total</span><span>{rupiah(total)}</span></div>
              </div>
              {error && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
              <button className="btn-primary mt-4 w-full" onClick={checkout} disabled={busy || !cart.length}>
                {busy ? "Memproses…" : online ? "Bayar & Cetak Struk" : "Simpan ke Antrean Offline"}
              </button>
            </aside>
          </div>

          <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
            <span className="font-semibold">Shift aktif</span>
            <span className="text-black/55">Modal {rupiah(shift.opening_cash)} · dibuka {new Date(shift.opened_at).toLocaleTimeString("id-ID")}</span>
            <div className="ml-auto flex gap-2">
              <input className="input w-40" type="number" min="0" placeholder="Kas akhir" value={closing} onChange={(e) => setClosing(Number(e.target.value))} />
              <button className="btn-ghost" onClick={closeShiftNow} disabled={busy}>Tutup Shift</button>
            </div>
          </div>
        </>
      )}

      {receipt && (
        <div className="card mx-auto max-w-md p-6">
          <div className="flex justify-between">
            <h2 className="text-lg font-bold text-leaf-900">Struk Transaksi</h2>
            <button className="text-sm font-semibold text-leaf-600 hover:underline" onClick={() => window.print()}>🖨 Cetak</button>
          </div>
          <div id="struk" className="mt-4 font-mono text-xs">
            <p className="text-center font-bold">BEQYSARI FRUIT FARM</p>
            <p className="text-center">Jl. Pasar No. 1 · 0812-0000-0002</p>
            <hr className="my-2 border-dashed" />
            <p>ID: {receipt.clientTxnId}</p>
            <p>Status: {receipt.status}{receipt.local ? " (offline)" : ""}</p>
            <p>Waktu: {new Date(receipt.createdAt).toLocaleString("id-ID")}</p>
            <p>Metode: {receipt.paymentMethod ? paymentLabel(receipt.paymentMethod) : "-"}</p>
            <hr className="my-2 border-dashed" />
            {receipt.items.map((it, i) => (
              <p key={i}>{it.qty} kg × {rupiah(it.unitPrice)} = {rupiah(it.lineTotal)}</p>
            ))}
            <hr className="my-2 border-dashed" />
            <p className="text-sm font-bold">TOTAL {rupiah(receipt.total)}</p>
            <p className="mt-2 text-center">Terima kasih 🙏</p>
          </div>
          {receipt.local && <p className="mt-3 text-xs text-egg-600">Struk sementara. Sinkronkan saat online agar stok & jurnal dibuat.</p>}
          <button className="btn-ghost mt-4 w-full" onClick={() => setReceipt(null)}>Tutup</button>
        </div>
      )}
    </div>
  );
}

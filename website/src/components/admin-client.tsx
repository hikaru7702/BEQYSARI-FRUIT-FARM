"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PAYMENT_METHODS, paymentLabel, type PaymentMethod } from "@/lib/pricing";
import type { Role } from "@/lib/services";
import type { Category } from "@/lib/journal";
import { CATEGORIES, CATEGORY_CARD_LABEL, CATEGORY_FILTER_LABEL } from "@/lib/categories";

export interface AdminData {
  products: Array<{
    id: string; sku: string; name: string; category: string; description?: string | null;
    variantId?: string; variantSku?: string; variantName?: string; unit?: string; basePrice?: number;
  }>;
  catalog: Array<{ variantId: string; variantName: string; category: Category; unit: string; available: number; reserved: number; onHand: number; status: string; price: number }>;
  bookings: Array<Record<string, unknown>>;
  rules: Array<Record<string, unknown>>;
  qrs: Array<{ id: string; code: string; kind: string; ref_id: string; scan_count: number; is_active: number; qrUrl: string }>;
}

type Tab = "produk" | "qr" | "stok" | "booking" | "aturan";
const TABS: Array<[Tab, string]> = [
  ["produk", "Produk"], ["qr", "QR Code"], ["stok", "Stok & Mutasi"], ["booking", "Booking"], ["aturan", "Aturan DP"],
];

const rupiah = (n: unknown) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(n));

export function AdminClient({ role, data }: { role: Role; data: AdminData }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("produk");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(url: string, body: unknown, method = "POST") {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Gagal");
      setMessage("✅ Berhasil disimpan");
      router.refresh();
      return json;
    } catch (e) {
      setMessage(`❌ ${e instanceof Error ? e.message : "Gagal"}`);
      return null;
    } finally {
      setBusy(false);
    }
  }

  if (role !== "ADMIN" && role !== "MANAGER") {
    return (
      <div className="card mx-auto max-w-xl p-8 text-center">
        <p className="text-3xl">🔒</p>
        <h1 className="mt-3 text-xl font-bold text-leaf-900">Panel Admin</h1>
        <p className="mt-2 text-sm text-black/55">Pilih <strong>Admin</strong> atau <strong>Manajer</strong> di kanan atas, lalu masukkan password untuk mengelola data.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-leaf-900">Panel Admin</h1>
        <p className="text-sm text-black/55">Kelola katalog, QR, mutasi stok, dan alur booking.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map(([id, label]) => (
          <button key={id} onClick={() => { setTab(id); setMessage(""); }}
            className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === id ? "bg-leaf-600 text-white" : "border border-black/10 bg-white hover:bg-leaf-50"}`}>
            {label}
          </button>
        ))}
      </div>
      {message && <div className="rounded-xl bg-leaf-50 p-3 text-sm text-leaf-700">{message}</div>}

      {tab === "produk" && <ProdukForm busy={busy} call={call} products={data.products} />}
      {tab === "qr" && <QrForm busy={busy} call={call} qrs={data.qrs} />}
      {tab === "stok" && <StokForm busy={busy} call={call} catalog={data.catalog} />}
      {tab === "booking" && <BookingPanel busy={busy} call={call} bookings={data.bookings} />}
      {tab === "aturan" && (
        <div className="card overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-black/[0.03] text-xs uppercase text-black/45">
              <tr><th className="p-3">Nama aturan</th><th>Mode DP</th><th>Nilai</th><th>Deadline</th><th>Refund</th></tr>
            </thead>
            <tbody>
              {data.rules.map((r, i) => (
                <tr key={String(r.id)} className="border-t border-black/5">
                  <td className="p-3 font-semibold">{String(r.name)}</td>
                  <td>{String(r.dp_mode)}</td>
                  <td>{String(r.dp_mode) === "PERCENTAGE" ? `${String(r.dp_value)}%` : rupiah(r.dp_value)}</td>
                  <td>{String(r.payment_deadline_hours)} jam</td>
                  <td>{String(r.refund_policy)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-black/5 p-4">
            <button className="btn-ghost" disabled={busy} onClick={() => call("/api/bookings/expire", {})}>
              Jalankan job EXPIRED sekarang
            </button>
            <p className="mt-2 text-xs text-black/45">Melepas reservasi booking yang melewati deadline dan membuat jurnal refund/hangus.</p>
          </div>
        </div>
      )}
    </div>
  );
}

type Call = (url: string, body: unknown, method?: string) => Promise<unknown>;

function ProdukForm({ busy, call, products }: { busy: boolean; call: Call; products: AdminData["products"] }) {
  type Product = AdminData["products"][number];
  const emptyForm = { sku: "", name: "", category: "TELUR", description: "", variantName: "", unit: "KG", basePrice: 20000 };
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const set = (k: string, v: string | number) => setForm((f) => ({ ...f, [k]: v }));

  function reset() {
    setEditingId(null);
    setForm(emptyForm);
  }

  function startEdit(p: Product) {
    setEditingId(p.id);
    setForm({
      sku: p.sku, name: p.name, category: p.category, description: p.description ?? "",
      variantName: p.variantName ?? p.name, unit: p.unit ?? "KG", basePrice: Number(p.basePrice ?? 20000),
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const payload = editingId ? { ...form, id: editingId } : form;
    const result = await call("/api/products", payload, editingId ? "PUT" : "POST");
    if (result) reset();
  }

  async function remove(p: Product) {
    if (!window.confirm(`Hapus produk "${p.name}"? Riwayat transaksi tetap disimpan.`)) return;
    const result = await call("/api/products", { id: p.id }, "DELETE");
    if (result && editingId === p.id) reset();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
      <form className="card space-y-3 p-5" onSubmit={submit}>
        <h2 className="font-bold text-leaf-900">{editingId ? "Edit Produk" : "Tambah Produk"}</h2>
        <div><label className="label">SKU</label><input className="input" required value={form.sku} onChange={(e) => set("sku", e.target.value)} /></div>
        <div><label className="label">Nama produk</label><input className="input" required value={form.name} onChange={(e) => set("name", e.target.value)} /></div>
        <div><label className="label">Kategori</label><select className="input" value={form.category} onChange={(e) => set("category", e.target.value)}>{CATEGORIES.map((k) => <option key={k} value={k}>{CATEGORY_FILTER_LABEL[k]}</option>)}</select></div>
        <div><label className="label">Nama varian</label><input className="input" required placeholder="Telur Ayam Kampung KUB / kg" value={form.variantName} onChange={(e) => set("variantName", e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Satuan</label><select className="input" value={form.unit} onChange={(e) => set("unit", e.target.value)}><option>KG</option><option>TRAY</option><option>BUTIR</option><option>EKOR</option><option>PACK</option></select></div>
          <div><label className="label">Harga dasar</label><input className="input" type="number" min="1" value={form.basePrice} onChange={(e) => set("basePrice", Number(e.target.value))} /></div>
        </div>
        <div><label className="label">Deskripsi (opsional)</label><textarea className="input" rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} /></div>
        <div className="flex gap-2">
          <button className="btn-primary flex-1" disabled={busy}>{editingId ? "Simpan Perubahan" : "Simpan Produk"}</button>
          {editingId && <button type="button" className="btn-ghost" onClick={reset}>Batal</button>}
        </div>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-black/[0.03] text-xs uppercase text-black/45"><tr><th className="p-3">SKU</th><th>Nama</th><th>Kategori</th><th>Varian</th><th>Harga</th><th>Aksi</th></tr></thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="border-t border-black/5">
                <td className="p-3 font-mono text-xs">{p.sku}</td>
                <td>{p.name}</td>
                <td>{CATEGORY_CARD_LABEL[p.category as Category] ?? p.category}</td>
                <td>{p.variantName ?? "-"}</td>
                <td>{rupiah(p.basePrice ?? 0)}</td>
                <td>
                  <div className="flex gap-2">
                    <button type="button" className="btn-ghost" disabled={busy} onClick={() => startEdit(p)}>Edit</button>
                    <button type="button" className="btn-ghost text-red-600" disabled={busy} onClick={() => remove(p)}>Hapus</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function QrForm({ busy, call, qrs }: { busy: boolean; call: Call; qrs: AdminData["qrs"] }) {
  const [form, setForm] = useState({ code: "", kind: "PRODUCT", refId: "prd-telur-a" });
  return (
    <div className="space-y-6">
      <form className="card flex flex-wrap items-end gap-3 p-5" onSubmit={(e) => { e.preventDefault(); call("/api/qr", form); }}>
        <div className="min-w-40 flex-1"><label className="label">Kode QR</label><input className="input" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="PROMO-HAJATAN" /></div>
        <div><label className="label">Jenis</label><select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}><option>PRODUCT</option><option>STALL</option><option>CAMPAIGN</option></select></div>
        <div><label className="label">Ref ID produk</label><input className="input" required value={form.refId} onChange={(e) => setForm({ ...form, refId: e.target.value })} /></div>
        <button className="btn-primary" disabled={busy}>Generate QR</button>
      </form>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {qrs.map((q) => (
          <div key={q.id} className="card p-4 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={q.qrUrl} alt={`QR ${q.code}`} className="mx-auto h-32 w-32" />
            <p className="mt-2 font-mono text-sm font-bold">{q.code}</p>
            <p className="text-xs text-black/45">{q.kind} · {q.scan_count} scan</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function StokForm({ busy, call, catalog }: { busy: boolean; call: Call; catalog: AdminData["catalog"] }) {
  const [form, setForm] = useState({ variantId: catalog[0]?.variantId ?? "", type: "IN_PURCHASE", qty: 10, costPerUnit: 20000, reasonCode: "RECEIVE" });
  return (
    <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
      <form className="card space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); call("/api/stock", form); }}>
        <h2 className="font-bold text-leaf-900">Mutasi Stok</h2>
        <div><label className="label">Varian</label><select className="input" value={form.variantId} onChange={(e) => setForm({ ...form, variantId: e.target.value })}>{catalog.map((c) => <option key={c.variantId} value={c.variantId}>{c.variantName} · {CATEGORY_FILTER_LABEL[c.category]}</option>)}</select></div>
        <div><label className="label">Jenis mutasi</label><select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
          <option value="IN_PURCHASE">Penerimaan (FIFO lot baru)</option>
          <option value="OUT_SHRINK">Susut / pecah / mati</option>
          <option value="ADJUST_IN">Opname lebih</option>
          <option value="ADJUST_OUT">Opname kurang</option>
        </select></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Qty</label><input className="input" type="number" step="0.001" min="0.001" value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} /></div>
          <div><label className="label">HPP / satuan</label><input className="input" type="number" min="1" value={form.costPerUnit} onChange={(e) => setForm({ ...form, costPerUnit: Number(e.target.value) })} /></div>
        </div>
        <div><label className="label">Reason code</label><input className="input" required value={form.reasonCode} onChange={(e) => setForm({ ...form, reasonCode: e.target.value })} /></div>
        <button className="btn-primary w-full" disabled={busy}>Simpan Mutasi + Jurnal</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-black/[0.03] text-xs uppercase text-black/45"><tr><th className="p-3">Varian</th><th>Kategori</th><th>Fisik</th><th>Reserved</th><th>Tersedia</th><th>Status</th></tr></thead>
          <tbody>{catalog.map((c) => <tr key={c.variantId} className="border-t border-black/5"><td className="p-3 font-semibold">{c.variantName}</td><td>{CATEGORY_CARD_LABEL[c.category] ?? c.category}</td><td>{c.onHand}</td><td>{c.reserved}</td><td className="font-bold">{c.available}</td><td>{c.status}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

function BookingPanel({ busy, call, bookings }: { busy: boolean; call: Call; bookings: AdminData["bookings"] }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-black/[0.03] text-xs uppercase text-black/45">
          <tr><th className="p-3">Kode</th><th>Pelanggan</th><th>Produk</th><th>Qty</th><th>Total</th><th>DP</th><th>Bayar</th><th>Status</th><th>Aksi</th></tr>
        </thead>
        <tbody>
          {bookings.map((b) => <BookingRow key={String(b.id)} b={b} busy={busy} call={call} />)}
          {bookings.length === 0 && <tr><td colSpan={9} className="p-6 text-center text-black/40">Belum ada booking.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function BookingRow({ b, busy, call }: { b: Record<string, unknown>; busy: boolean; call: Call }) {
  const [amount, setAmount] = useState(Number(b.dp_amount ?? 0));
  const preferred = String(b.preferred_payment_method ?? "QRIS") as PaymentMethod;
  const [method, setMethod] = useState<PaymentMethod>(preferred);
  const status = String(b.status);
  return (
    <tr className="border-t border-black/5">
      <td className="p-3 font-mono text-xs">{String(b.code)}</td>
      <td>{String(b.customer_name)}<br /><span className="text-xs text-black/40">{String(b.phone)}</span></td>
      <td>{String(b.variant_name)}</td>
      <td>{String(b.qty)}</td>
      <td>{rupiah(b.total)}</td>
      <td>{rupiah(b.dp_amount)}</td>
      <td className="text-xs font-semibold">{paymentLabel(preferred)}</td>
      <td><span className="badge bg-leaf-100 text-leaf-700">{status}</span></td>
      <td>
        <div className="flex flex-wrap items-center gap-2">
          {status === "PENDING_PAYMENT" && (
            <>
              <input className="input w-24" type="number" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
              <select className="input w-28" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                {PAYMENT_METHODS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
              </select>
              <button className="btn-primary px-3 py-1.5 text-xs" disabled={busy} onClick={() => call(`/api/bookings/${String(b.id)}`, { action: "verify", amount, method }, "PATCH")}>Verifikasi</button>
            </>
          )}
          {status === "DP_PAID" || status === "PAID" ? (
            <button className="btn-ghost px-3 py-1.5 text-xs" disabled={busy} onClick={() => call(`/api/bookings/${String(b.id)}`, { action: "confirm" }, "PATCH")}>Konfirmasi</button>
          ) : null}
          {status === "CONFIRMED" && (
            <button className="btn-primary px-3 py-1.5 text-xs" disabled={busy} onClick={() => call(`/api/bookings/${String(b.id)}`, { action: "fulfill" }, "PATCH")}>Serah Barang</button>
          )}
        </div>
      </td>
    </tr>
  );
}

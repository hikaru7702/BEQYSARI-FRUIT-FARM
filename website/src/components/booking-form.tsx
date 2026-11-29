"use client";

import { useEffect, useState } from "react";
import { calcDp, calcLineTotal, PAYMENT_METHODS, paymentLabel, type DpMode, type PaymentMethod } from "@/lib/pricing";
import { useCustomer } from "./customer-provider";

interface Rule {
  id: string;
  name: string;
  dp_mode: DpMode;
  dp_value: number;
  payment_deadline_hours: number;
  refund_policy: string;
}

interface Props {
  variantId: string;
  variantName: string;
  unit: string;
  price: number;
  available: number;
  rules: Rule[];
}

const rupiah = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export function BookingForm({ variantId, variantName, unit, price, available, rules }: Props) {
  const [qty, setQty] = useState(1);
  const [ruleId, setRuleId] = useState(rules[0]?.id ?? "");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [notes, setNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("QRIS");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const { customer, openLogin } = useCustomer();

  useEffect(() => {
    if (!customer) return;
    setCustomerName((prev) => prev || customer.name);
    setAddress((prev) => prev || customer.address);
  }, [customer]);

  const rule = rules.find((r) => r.id === ruleId);
  const total = qty > 0 ? calcLineTotal(qty, price) : 0;
  const dp = rule ? calcDp(total, rule.dp_mode, rule.dp_value) : 0;

  async function submitBooking(deliveryAddress = address, name = customerName) {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: name,
          phone,
          variantId,
          qty,
          eventDate: eventDate || undefined,
          notes,
          ruleId,
          paymentMethod,
          deliveryAddress,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal membuat booking");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat booking");
    } finally {
      setBusy(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!customer) {
      openLogin((logged) => {
        setCustomerName((prev) => prev || logged.name);
        setAddress(logged.address);
        void submitBooking(logged.address, logged.name);
      });
      return;
    }
    void submitBooking();
  }

  if (result) {
    return (
      <div className="rounded-2xl border border-leaf-200 bg-leaf-50 p-6">
        <p className="text-2xl">✅</p>
        <h2 className="mt-2 text-lg font-bold text-leaf-900">Booking berhasil dibuat</h2>
        <p className="mt-1 text-sm text-black/60">Kode booking Anda:</p>
        <p className="mt-2 font-mono text-xl font-extrabold text-leaf-700">{String(result.code)}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-black/50">Total</dt><dd className="font-bold">{rupiah(Number(result.total))}</dd></div>
          <div><dt className="text-black/50">DP dibayar</dt><dd className="font-bold text-egg-600">{rupiah(Number(result.dpAmount))}</dd></div>
          <div><dt className="text-black/50">Metode bayar</dt><dd className="font-bold">{result.paymentMethod ? paymentLabel(result.paymentMethod as PaymentMethod) : "-"}</dd></div>
          <div className="col-span-2"><dt className="text-black/50">Batas bayar</dt><dd>{new Date(String(result.deadline)).toLocaleString("id-ID")}</dd></div>
        </dl>
        <p className="mt-4 text-xs leading-relaxed text-black/55">
          Stok sudah <strong>di-reserve sementara</strong> hingga batas waktu. Setelah DP diverifikasi admin, status berubah menjadi DP_PAID.
        </p>
        <button className="btn-ghost mt-4" onClick={() => setResult(null)}>Buat booking lagi</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-6">
      <div>
        <h2 className="text-lg font-bold text-leaf-900">Form Booking</h2>
        <p className="text-xs text-black/50">{variantName} · stok tersedia {available} {unit}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Nama pemesan</label><input className="input" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Nama lengkap" /></div>
        <div><label className="label">No. HP / WhatsApp</label><input className="input" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="08xxxxxxxxxx" /></div>
      </div>
      <div>
        <label className="label">Alamat lengkap</label>
        <input className="input" required value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Untuk keperluan pengiriman" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Jumlah ({unit})</label>
          <input className="input" type="number" min="0.001" max={available} step="0.001" value={qty} onChange={(e) => setQty(Number(e.target.value))} />
        </div>
        <div>
          <label className="label">Tanggal acara / pengambilan</label>
          <input className="input" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />
        </div>
      </div>
      <div>
        <label className="label">Aturan pembayaran</label>
        <select className="input" value={ruleId} onChange={(e) => setRuleId(e.target.value)}>
          {rules.map((r) => <option key={r.id} value={r.id}>{r.name} · deadline {r.payment_deadline_hours} jam</option>)}
        </select>
      </div>
      <div>
        <label className="label">Metode pembayaran DP</label>
        <select className="input" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
          {PAYMENT_METHODS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
        </select>
        <p className="mt-1 text-[11px] text-black/45">{PAYMENT_METHODS.find((m) => m.code === paymentMethod)?.hint}</p>
      </div>
      <div>
        <label className="label">Catatan (opsional)</label>
        <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Mis. butuh dikirim ke lokasi hajatan" />
      </div>
      <div className="rounded-xl bg-leaf-50 p-4">
        <div className="flex justify-between text-sm"><span className="text-black/60">Subtotal</span><span className="font-semibold">{rupiah(total)}</span></div>
        <div className="mt-1 flex justify-between text-sm"><span className="text-black/60">DP harus dibayar</span><span className="font-bold text-egg-600">{rupiah(dp)}</span></div>
        <p className="mt-2 text-[11px] text-black/45">Kebijakan refund: {rule?.refund_policy ?? "-"}</p>
      </div>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button
        className="btn-primary w-full"
        disabled={busy || qty <= 0 || qty > available}
        onClick={(e) => {
          if (customer) return;
          e.preventDefault();
          openLogin((logged) => {
            setCustomerName((prev) => prev || logged.name);
            setAddress(logged.address);
            void submitBooking(logged.address, logged.name);
          });
        }}
      >
        {busy ? "Memproses…" : `Buat Booking & Reserve ${qty} ${unit}`}
      </button>
    </form>
  );
}

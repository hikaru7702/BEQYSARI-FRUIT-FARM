"use client";

import { useCallback, useEffect, useState } from "react";
import { paymentLabel, type PaymentMethod } from "@/lib/pricing";
import type { CustomerHistoryItem } from "@/lib/services";
import { CATEGORY_FILTER_LABEL } from "@/lib/categories";
import { useCustomer } from "./customer-provider";

const STATUS_LABEL: Record<string, string> = {
  PENDING_PAYMENT: "Menunggu Pembayaran",
  DP_PAID: "DP Dibayar",
  PAID: "Lunas",
  CONFIRMED: "Dikonfirmasi",
  FULFILLED: "Selesai",
  EXPIRED: "Kedaluwarsa",
  CANCELLED: "Dibatalkan",
};

const STATUS_STYLE: Record<string, string> = {
  PENDING_PAYMENT: "bg-egg-100 text-egg-600",
  DP_PAID: "bg-leaf-100 text-leaf-700",
  PAID: "bg-leaf-100 text-leaf-700",
  CONFIRMED: "bg-leaf-100 text-leaf-700",
  FULFILLED: "bg-leaf-600 text-white",
  EXPIRED: "bg-black/5 text-black/50",
  CANCELLED: "bg-red-50 text-red-700",
};

const rupiah = (value: number) => `Rp${value.toLocaleString("id-ID")}`;

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

export function CustomerHistory() {
  const { customer, ready, openLogin } = useCustomer();
  const [history, setHistory] = useState<CustomerHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/customer/history", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal memuat riwayat");
      setHistory(data.history ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat riwayat");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!customer) {
      setHistory([]);
      setError("");
      return;
    }
    void load();
  }, [customer, ready, revision, load]);

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-leaf-600">Area Pelanggan</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-leaf-900">Riwayat Transaksi &amp; Booking</h1>
          <p className="mt-1 text-sm text-black/55">
            {customer
              ? `Menampilkan pesanan milik ${customer.name} (${customer.email}).`
              : "Riwayat tersedia setelah Anda login dengan akun BEQYSARI FRUIT FARM."}
          </p>
        </div>
        {customer && (
          <button
            type="button"
            onClick={() => setRevision((n) => n + 1)}
            disabled={loading}
            className="rounded-xl border border-leaf-100 bg-leaf-50 px-4 py-2 text-sm font-semibold text-leaf-700 hover:bg-leaf-100 disabled:opacity-60"
          >
            {loading ? "Memuat…" : "Muat ulang"}
          </button>
        )}
      </div>

      {!ready || loading ? (
        <div className="card p-8 text-center text-sm text-black/50">Memuat riwayat…</div>
      ) : !customer ? (
        <div className="card p-8 text-center sm:p-12">
          <p className="text-4xl" aria-hidden="true">📋</p>
          <h2 className="mt-3 text-lg font-bold text-leaf-900">Belum ada riwayat</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-black/55">
            Belum ada riwayat. Silakan login terlebih dahulu untuk melihat riwayat transaksi.
          </p>
          <button type="button" onClick={() => openLogin()} className="btn-primary mt-5 px-6">
            Buka Panel Login
          </button>
        </div>
      ) : error ? (
        <div className="card p-6">
          <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>
          <button type="button" onClick={() => setRevision((n) => n + 1)} className="btn-primary mt-4">Coba lagi</button>
        </div>
      ) : history.length === 0 ? (
        <div className="card p-8 text-center sm:p-12">
          <p className="text-4xl" aria-hidden="true">🌱</p>
          <h2 className="mt-3 text-lg font-bold text-leaf-900">Belum ada riwayat transaksi pada akun ini.</h2>
          <p className="mt-2 text-sm text-black/55">
            Pesan telur, daging ayam, atau buah dari katalog—riwayatnya akan muncul di sini.
          </p>
          <a href="/katalog" className="btn-primary mt-5 inline-block px-6">Jelajahi Katalog</a>
        </div>
      ) : (
        <div className="space-y-4">
          {history.map((booking) => (
            <article key={booking.id} className="card overflow-hidden p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/5 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold text-leaf-900">{booking.code}</h2>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${STATUS_STYLE[booking.status] ?? "bg-black/5 text-black/60"}`}>
                      {STATUS_LABEL[booking.status] ?? booking.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-black/50">Dipesan: {formatDate(booking.createdAt)}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-black/50">Total pesanan</p>
                  <p className="text-lg font-extrabold text-leaf-700">{rupiah(booking.total)}</p>
                </div>
              </div>

              <ul className="divide-y divide-black/5 py-3">
                {booking.items.map((item, index) => (
                  <li key={`${booking.id}-${index}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-black/80">
                        {item.productName} <span className="font-normal text-black/45">· {item.variantName}</span>
                      </p>
                      <p className="text-xs text-black/50">
                        {CATEGORY_FILTER_LABEL[item.category] ?? item.category} · {item.qty} {item.unit}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold text-leaf-700">{rupiah(item.lineTotal)}</span>
                  </li>
                ))}
              </ul>

              <div className="grid gap-3 border-t border-black/5 pt-4 text-xs text-black/60 sm:grid-cols-2">
                <p><strong className="font-semibold text-black/75">DP:</strong> {rupiah(booking.dpAmount)} · <strong className="font-semibold text-black/75">Dibayar:</strong> {rupiah(booking.paidAmount)}</p>
                <p><strong className="font-semibold text-black/75">Metode:</strong> {paymentLabel(booking.paymentMethod as PaymentMethod)}</p>
                <p><strong className="font-semibold text-black/75">Batas bayar:</strong> {formatDate(booking.deadline)}</p>
                {booking.eventDate && <p><strong className="font-semibold text-black/75">Tanggal acara:</strong> {formatDate(booking.eventDate)}</p>}
                {booking.deliveryAddress && <p className="sm:col-span-2"><strong className="font-semibold text-black/75">Alamat pengiriman:</strong> {booking.deliveryAddress}</p>}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

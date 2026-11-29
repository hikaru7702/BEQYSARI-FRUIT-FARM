import Link from "next/link";
import { PasswordGate } from "@/components/password-gate";
import { getSessionRole } from "@/lib/auth";
import { dashboard, listJournal, reportBalanceSheet, reportProfitLoss, reportTrialBalance } from "@/lib/services";

export const dynamic = "force-dynamic";

const rupiah = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export default async function LaporanPage() {
  const role = await getSessionRole();
  if (!["MANAGER", "ACCOUNTANT", "ADMIN"].includes(role)) {
    return (
      <PasswordGate
        roles={["MANAGER", "ACCOUNTANT", "ADMIN"]}
        title="Laporan Keuangan"
        description="Masukkan password untuk melihat laba rugi, neraca, dan jurnal."
      />
    );
  }

  const stats = dashboard();
  const pl = reportProfitLoss();
  const ns = reportBalanceSheet();
  const tb = reportTrialBalance() as Array<{ code: string; name: string; type: string; debit: number; credit: number; saldo: number }>;
  const journal = listJournal(30) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-leaf-900">Laporan & Dashboard</h1>
          <p className="text-sm text-black/55">Semua angka keuangan bersumber dari jurnal double-entry (immutable).</p>
        </div>
        <Link href="/api/reports" className="btn-ghost">Respons JSON ↗</Link>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Penjualan hari ini", rupiah(stats.todaySales)],
          ["Booking aktif", String(stats.activeBookings)],
          ["Jurnal tercatat", String(stats.journalEntries)],
          ["Stok menipis", String(stats.lowStock)],
        ].map(([label, value]) => (
          <div key={label} className="card p-5"><p className="text-xs uppercase tracking-wide text-black/45">{label}</p><p className="mt-2 text-xl font-extrabold text-leaf-900">{value}</p></div>
        ))}
      </section>

      <section className="card p-6">
        <h2 className="text-lg font-bold text-leaf-900">Penjualan per Metode Pembayaran</h2>
        <p className="mt-1 text-xs text-black/50">Akumulasi transaksi kasir yang tidak dibatalkan.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {stats.salesByPaymentMethod.map((m) => (
            <div key={m.method} className="rounded-xl border border-leaf-100 bg-leaf-50/60 p-4">
              <p className="text-xs font-semibold text-black/50">{m.icon} {m.label}</p>
              <p className="mt-2 text-lg font-extrabold text-leaf-800">{rupiah(m.total)}</p>
              <p className="text-[11px] text-black/45">{m.count} transaksi</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-6">
          <h2 className="text-lg font-bold text-leaf-900">Laba Rugi</h2>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between"><dt>Pendapatan (neto)</dt><dd>{rupiah(pl.pendapatan)}</dd></div>
            <div className="flex justify-between"><dt>Beban / HPP</dt><dd>{rupiah(pl.beban)}</dd></div>
            <div className="flex justify-between border-t border-black/10 pt-2 text-base font-extrabold"><dt>Laba</dt><dd className="text-leaf-700">{rupiah(pl.laba)}</dd></div>
          </dl>
        </div>
        <div className="card p-6">
          <h2 className="text-lg font-bold text-leaf-900">Neraca</h2>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between"><dt>Aset</dt><dd>{rupiah(ns.aset)}</dd></div>
            <div className="flex justify-between"><dt>Liabilitas</dt><dd>{rupiah(ns.liabilitas)}</dd></div>
            <div className="flex justify-between"><dt>Ekuitas + laba berjalan</dt><dd>{rupiah(ns.ekuitas + pl.laba)}</dd></div>
            <div className="flex justify-between border-t border-black/10 pt-2 text-sm font-bold"><dt>Selisih (harus 0)</dt><dd className={Math.abs(ns.selisih) < 1 ? "text-leaf-700" : "text-red-600"}>{rupiah(ns.selisih)}</dd></div>
          </dl>
        </div>
      </section>

      <section className="card overflow-x-auto">
        <h2 className="p-5 text-lg font-bold text-leaf-900">Neraca Saldo</h2>
        <table className="w-full text-left text-sm">
          <thead className="bg-black/[0.03] text-xs uppercase text-black/45"><tr><th className="p-3">Kode</th><th>Akun</th><th>Tipe</th><th className="text-right">Debit</th><th className="text-right">Kredit</th><th className="text-right">Saldo</th></tr></thead>
          <tbody>
            {tb.map((r) => (
              <tr key={r.code} className="border-t border-black/5">
                <td className="p-3 font-mono text-xs">{r.code}</td><td>{r.name}</td><td className="text-xs text-black/45">{r.type}</td>
                <td className="text-right">{rupiah(r.debit)}</td><td className="text-right">{rupiah(r.credit)}</td>
                <td className="text-right font-semibold">{rupiah(r.saldo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card overflow-x-auto">
        <h2 className="p-5 text-lg font-bold text-leaf-900">Jurnal Umum (30 terakhir)</h2>
        <table className="w-full text-left text-xs">
          <thead className="bg-black/[0.03] uppercase text-black/45"><tr><th className="p-3">Tanggal</th><th>Keterangan</th><th>Ref</th><th>Akun</th><th className="text-right">Debit</th><th className="text-right">Kredit</th></tr></thead>
          <tbody>
            {journal.map((e) => {
              const lines = (e.lines ?? []) as Array<{ account_code: string; debit: number; credit: number }>;
              return lines.map((l, i) => (
                <tr key={`${String(e.id)}-${i}`} className="border-t border-black/5">
                  <td className="p-3">{String(e.entry_date).slice(0, 10)}</td>
                  <td>{i === 0 ? String(e.description) : ""}</td>
                  <td className="font-mono">{String(e.ref_type)}</td>
                  <td className="font-mono">{l.account_code}</td>
                  <td className="text-right">{l.debit ? rupiah(l.debit) : "-"}</td>
                  <td className="text-right">{l.credit ? rupiah(l.credit) : "-"}</td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

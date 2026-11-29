import Link from "next/link";
import { dashboard } from "@/lib/services";

const rupiah = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

export default function HomePage() {
  const stats = dashboard();
  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-leaf-900 px-6 py-12 text-white sm:px-12">
        <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-egg-400/20 blur-3xl" />
        <div className="relative max-w-2xl">
          <span className="badge bg-egg-400/20 text-egg-100">PWA · Satu data untuk semua kanal</span>
          <h1 className="mt-4 text-3xl font-extrabold leading-tight sm:text-5xl">
            <span className="text-egg-400">Sambil rebahan pun bisa belanja.</span> Telur, daging ayam, dan aneka buah langsung ke tanganmu
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-white/75 sm:text-base">
            Katalog publik dengan stok real-time, akses mudah untuk pelanggan, kasir yang tetap bisa transaksi saat sinyal putus,
            serta laporan keuangan otomatis dari jurnal.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/katalog" className="btn bg-egg-400 text-leaf-900 hover:bg-egg-500">Lihat Katalog →</Link>
            <Link href="/kasir" className="btn border border-white/25 bg-white/10 text-white hover:bg-white/20">Buka Kasir</Link>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Produk aktif", value: String(stats.products), note: "Siap dipesan" },
          { label: "Stok menipis", value: String(stats.lowStock), note: "Perlu restock" },
          { label: "Booking aktif", value: String(stats.activeBookings), note: "Menunggu proses" },
          { label: "Penjualan hari ini", value: rupiah(stats.todaySales), note: "Dari transaksi tervalidasi" },
        ].map((s) => (
          <div key={s.label} className="card p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-black/45">{s.label}</p>
            <p className="mt-2 text-2xl font-extrabold text-leaf-900">{s.value}</p>
            <p className="mt-1 text-xs text-black/50">{s.note}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          { icon: "🧺", title: "Untuk Pembeli", desc: "Lihat harga & ketersediaan, scan QR, lalu buat booking dengan DP sesuai aturan.", href: "/katalog" },
          { icon: "🧾", title: "Untuk Kasir", desc: "Buka shift, transaksi per kg, cetak struk, dan sinkron otomatis saat kembali online.", href: "/kasir" },
          { icon: "📊", title: "Untuk Pemilik", desc: "Pantau stok kritis, booking, serta laporan laba rugi dan neraca dari jurnal.", href: "/laporan" },
        ].map((c) => (
          <Link key={c.title} href={c.href} className="card group p-6 transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="text-3xl">{c.icon}</div>
            <h2 className="mt-3 text-lg font-bold text-leaf-900">{c.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-black/60">{c.desc}</p>
            <span className="mt-4 inline-block text-sm font-semibold text-leaf-600 group-hover:underline">Buka halaman →</span>
          </Link>
        ))}
      </section>
    </div>
  );
}

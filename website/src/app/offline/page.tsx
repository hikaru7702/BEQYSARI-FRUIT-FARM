import Link from "next/link";

export default function OfflinePage() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <p className="text-5xl">📡</p>
      <h1 className="mt-4 text-2xl font-extrabold text-leaf-900">Sedang offline</h1>
      <p className="mt-2 text-sm leading-relaxed text-black/55">
        Halaman ini belum tersimpan di cache. Katalog dan aplikasi tetap bisa dibuka; transaksi kasir akan masuk antrean dan dikirim saat koneksi kembali.
      </p>
      <Link href="/katalog" className="btn-primary mt-6">Buka Katalog</Link>
    </div>
  );
}

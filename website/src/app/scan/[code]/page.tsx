import Link from "next/link";
import { ManualScan } from "@/components/manual-scan";
import { recordQrScan } from "@/lib/services";

export const dynamic = "force-dynamic";

export default async function ScanPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let result: ReturnType<typeof recordQrScan> | null = null;
  let error = "";
  try {
    result = recordQrScan(code);
  } catch (e) {
    error = e instanceof Error ? e.message : "Kode tidak valid";
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-leaf-600">Scan QR / Barcode</p>
        <h1 className="mt-1 text-3xl font-extrabold text-leaf-900">Kode: {code}</h1>
      </div>

      {result?.product ? (
        <div className="card p-6">
          <p className="text-sm text-black/55">Produk ditemukan. Halaman katalog sudah difilter untuk kode ini.</p>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-leaf-50 p-5">
            <div>
              <p className="text-lg font-bold text-leaf-900">{result.product.productName}</p>
              <p className="text-sm text-black/55">{result.product.variantName} · status {result.product.status}</p>
            </div>
            <Link href={`/produk/${result.product.variantId}`} className="btn-primary">Pesan Sekarang →</Link>
          </div>
          <p className="mt-4 text-xs text-black/45">Jenis QR: {result.qr.kind} · total scan tersimpan di database.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl border border-egg-400 bg-egg-50 p-5 text-sm text-egg-600">
            {error || "Produk untuk kode ini belum tersedia."} Gunakan input manual sebagai fallback.
          </div>
          <ManualScan />
          <Link href="/katalog" className="inline-block text-sm font-semibold text-leaf-600 hover:underline">Lihat semua produk →</Link>
        </div>
      )}
    </div>
  );
}

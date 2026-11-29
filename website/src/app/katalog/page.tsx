import Link from "next/link";
import { listCatalog, type Channel } from "@/lib/services";
import { CATEGORY_CARD_LABEL, CATEGORY_FILTER_LABEL, CATEGORIES, isCategory } from "@/lib/categories";
import { ProductArt } from "@/components/product-art";

export const dynamic = "force-dynamic";

const rupiah = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);

const BADGE: Record<string, string> = {
  TERSEDIA: "bg-leaf-100 text-leaf-700",
  TERBATAS: "bg-egg-100 text-egg-600",
  HABIS: "bg-black/5 text-black/50",
};

export default async function KatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ kategori?: string; channel?: string }>;
}) {
  const { kategori = "SEMUA", channel = "PUBLIC" } = await searchParams;
  const ch = (["PUBLIC", "WHOLESALE", "POS"].includes(channel) ? channel : "PUBLIC") as Channel;
  const activeCategory = kategori === "SEMUA" || isCategory(kategori) ? kategori : "SEMUA";
  const items = listCatalog(ch).filter((i) => activeCategory === "SEMUA" || i.category === activeCategory);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-leaf-900">Katalog Produk</h1>
          <p className="mt-1 text-sm text-black/55">Harga & stok diperbarui dari server. Stok ditampilkan secara kualitatif.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["SEMUA", ...CATEGORIES] as const).map((k) => (
            <Link
              key={k}
              href={`/katalog?kategori=${k}&channel=${ch}`}
              className={`rounded-xl px-4 py-2 text-sm font-semibold ${k === activeCategory ? "bg-leaf-600 text-white" : "border border-black/10 bg-white hover:bg-leaf-50"}`}
            >
              {k === "SEMUA" ? "Semua" : CATEGORY_FILTER_LABEL[k]}
            </Link>
          ))}
          <Link href={`/katalog?kategori=${activeCategory}&channel=${ch === "PUBLIC" ? "WHOLESALE" : "PUBLIC"}`}
            className="rounded-xl border border-egg-400 bg-egg-50 px-4 py-2 text-sm font-semibold text-egg-600">
            Harga {ch === "PUBLIC" ? "Grosir" : "Publik"}
          </Link>
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => (
          <article key={item.variantId} className="card flex flex-col overflow-hidden">
            <div className="relative grid h-40 place-items-center bg-gradient-to-br from-leaf-50 to-egg-50 sm:h-44">
              <ProductArt variantId={item.variantId} className="h-24 w-24 drop-shadow-sm sm:h-28 sm:w-28" />
              <span className={`badge absolute right-3 top-3 ${BADGE[item.status]}`}>{item.status}</span>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-leaf-600">{CATEGORY_CARD_LABEL[item.category]} · {item.grade ?? "Reguler"}</p>
              <h2 className="mt-1 font-bold text-leaf-900">{item.productName}</h2>
              <p className="text-sm text-black/55">{item.variantName}</p>
              <p className="mt-4 text-xl font-extrabold text-leaf-700">
                {rupiah(item.price)} <span className="text-xs font-medium text-black/45">/ {item.unit}</span>
              </p>
              <p className="mt-1 text-[11px] text-black/40">Diperbarui {new Date(item.updatedAt).toLocaleTimeString("id-ID")}</p>
              <div className="mt-auto">
                <Link
                  href={`/produk/${item.variantId}`}
                  className="btn-primary mt-4 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl px-4 py-3 text-center text-[15px] font-semibold text-white transition-colors hover:bg-leaf-700"
                >
                  {item.status === "HABIS" ? "Lihat Detail" : "Pesan Sekarang"}
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>

      {items.length === 0 && (
        <div className="card p-10 text-center text-black/50">Tidak ada produk pada filter ini.</div>
      )}
    </div>
  );
}

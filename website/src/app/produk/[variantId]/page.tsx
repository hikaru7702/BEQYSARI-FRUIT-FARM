import Link from "next/link";
import { notFound } from "next/navigation";
import { BookingForm } from "@/components/booking-form";
import { getVariant, listBookingRules } from "@/lib/services";
import { CATEGORY_CARD_LABEL, CATEGORY_EMOJI } from "@/lib/categories";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ variantId: string }> }) {
  const { variantId } = await params;
  let item;
  try {
    item = getVariant(variantId, "PUBLIC");
  } catch {
    notFound();
  }
  const rules = listBookingRules() as Array<{
    id: string; name: string; dp_mode: "FIXED_AMOUNT" | "PERCENTAGE" | "FULL_PAYMENT_REQUIRED";
    dp_value: number; payment_deadline_hours: number; refund_policy: string;
  }>;

  return (
    <div className="space-y-6">
      <Link href="/katalog" className="text-sm font-semibold text-leaf-600 hover:underline">← Kembali ke katalog</Link>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="grid h-72 place-items-center bg-gradient-to-br from-leaf-50 to-egg-50 text-8xl">
            {CATEGORY_EMOJI[item.category]}
          </div>
          <div className="p-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge bg-leaf-100 text-leaf-700">{item.status}</span>
              <span className="badge bg-egg-100 text-egg-600">{CATEGORY_CARD_LABEL[item.category]}</span>
            </div>
            <h1 className="mt-3 text-2xl font-extrabold text-leaf-900">{item.productName}</h1>
            <p className="text-black/60">{item.variantName}</p>
            <p className="mt-4 text-3xl font-extrabold text-leaf-700">
              {new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(item.price)}
              <span className="ml-1 text-sm font-medium text-black/45">/ {item.unit}</span>
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-black/5 pt-5 text-sm">
              <div><dt className="text-black/45">SKU</dt><dd className="font-semibold">{item.sku}</dd></div>
              <div><dt className="text-black/45">Grade</dt><dd className="font-semibold">{item.grade ?? "Reguler"}</dd></div>
              <div><dt className="text-black/45">Stok fisik</dt><dd className="font-semibold">{item.onHand} {item.unit}</dd></div>
              <div><dt className="text-black/45">Direserve</dt><dd className="font-semibold">{item.reserved} {item.unit}</dd></div>
            </dl>
          </div>
        </div>
        <BookingForm
          variantId={item.variantId}
          variantName={item.variantName}
          unit={item.unit}
          price={item.price}
          available={item.available}
          rules={rules}
        />
      </div>
    </div>
  );
}

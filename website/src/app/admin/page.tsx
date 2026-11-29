import QRCode from "qrcode";
import { AdminClient, type AdminData } from "@/components/admin-client";
import { PasswordGate } from "@/components/password-gate";
import { getSessionRole } from "@/lib/auth";
import {
  listBookingRules, listBookings, listCatalog, listProducts, listQrCodes,
} from "@/lib/services";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const role = await getSessionRole();
  if (role !== "ADMIN" && role !== "MANAGER") {
    return (
      <PasswordGate
        roles={["ADMIN", "MANAGER"]}
        title="Panel Admin"
        description="Masukkan password untuk mengelola produk, QR, stok, dan booking."
      />
    );
  }

  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const qrs = listQrCodes() as Array<Record<string, unknown>>;
  const qrWithImage = await Promise.all(qrs.map(async (q) => ({
    id: String(q.id), code: String(q.code), kind: String(q.kind), ref_id: String(q.ref_id),
    scan_count: Number(q.scan_count), is_active: Number(q.is_active),
    qrUrl: await QRCode.toDataURL(`${base}/scan/${q.code}`, { width: 256, margin: 1 }),
  })));

  const data: AdminData = {
    products: listProducts() as AdminData["products"],
    catalog: listCatalog("POS") as AdminData["catalog"],
    bookings: listBookings() as AdminData["bookings"],
    rules: listBookingRules() as AdminData["rules"],
    qrs: qrWithImage,
  };

  return <AdminClient role={role} data={data} />;
}

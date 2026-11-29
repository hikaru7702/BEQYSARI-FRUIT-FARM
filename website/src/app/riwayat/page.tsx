import type { Metadata } from "next";
import { CustomerHistory } from "@/components/customer-history";

export const metadata: Metadata = {
  title: "Riwayat Transaksi — BEQYSARI FRUIT FARM",
  description: "Lihat riwayat transaksi dan booking milik akun Anda.",
};

export default function RiwayatPage() {
  return <CustomerHistory />;
}

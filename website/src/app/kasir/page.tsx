import { KasirClient } from "@/components/kasir-client";
import { PasswordGate } from "@/components/password-gate";
import { getSessionRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function KasirPage() {
  const role = await getSessionRole();
  if (role !== "CASHIER" && role !== "MANAGER") {
    return (
      <PasswordGate
        roles={["CASHIER", "MANAGER"]}
        title="Akses Kasir"
        description="Masukkan password untuk membuka POS kasir. Setelah masuk, shift dan transaksi dapat digunakan."
      />
    );
  }
  return <KasirClient role={role} />;
}

import { fail, ok } from "@/lib/api";
import { getCustomerSession } from "@/lib/customer-auth";
import { BizError, listCustomerHistory } from "@/lib/services";

/** Riwayat transaksi/booking hanya untuk pemilik akun yang sedang login. */
export async function GET() {
  try {
    const customer = await getCustomerSession();
    if (!customer) {
      throw new BizError("Login diperlukan untuk melihat riwayat", "LOGIN_REQUIRED", 401);
    }
    return ok({ customer, history: listCustomerHistory(customer.id) });
  } catch (error) {
    return fail(error);
  }
}

export const dynamic = "force-dynamic";

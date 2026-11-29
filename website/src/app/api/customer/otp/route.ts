import { z } from "zod";
import { ok, fail } from "@/lib/api";
import { CUSTOMER_COOKIE, customerCookieOptions, encodeCustomerSession } from "@/lib/customer-auth";
import { requestGmailOtp, verifyGmailOtp } from "@/lib/customer-otp";

const profile = {
  name: z.string().trim().min(2),
  email: z.string().trim().email(),
  address: z.string().trim().min(5),
};

const sendSchema = z.object({ action: z.literal("send"), ...profile });
const verifySchema = z.object({ action: z.literal("verify"), ...profile, code: z.string().regex(/^\d{6}$/) });

/** Kirim atau verifikasi kode OTP Gmail. Sesi hanya dibuat setelah kode benar. */
export async function POST(request: Request) {
  try {
    const body = await request.json();

    if (body?.action === "send") {
      const input = sendSchema.parse(body);
      return ok(await requestGmailOtp(input));
    }
    if (body?.action === "verify") {
      const input = verifySchema.parse(body);
      const customer = verifyGmailOtp(input);
      const res = ok({ customer });
      res.cookies.set(CUSTOMER_COOKIE, encodeCustomerSession(customer.id), customerCookieOptions());
      return res;
    }
    return ok({ error: "Aksi OTP tidak dikenal" }, 400);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return ok({ error: "Periksa kembali nama, email Gmail, alamat, dan kode 6 digit." }, 400);
    }
    return fail(error);
  }
}

export const dynamic = "force-dynamic";

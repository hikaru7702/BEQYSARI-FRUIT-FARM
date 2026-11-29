import { fail, ok } from "@/lib/api";
import { CUSTOMER_COOKIE, customerCookieOptions, encodeCustomerSession, getCustomerSession } from "@/lib/customer-auth";
import { submitWebsiteCustomer, upsertGoogleCustomer } from "@/lib/customer";
import { requestGmailOtp, verifyGmailOtp } from "@/lib/customer-otp";
import { BizError } from "@/lib/services";

type CustomerBody = {
  action?: "website" | "google" | "gmail" | "logout";
  name?: string;
  email?: string;
  password?: string;
  address?: string;
  code?: string;
};

export async function GET() {
  return ok({ customer: await getCustomerSession() });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CustomerBody;
    const profile = {
      name: body.name ?? "",
      email: body.email ?? "",
      address: body.address ?? "",
    };
    let customer;

    if (body.action === "logout") {
      const res = ok({ customer: null });
      res.cookies.set(CUSTOMER_COOKIE, "", customerCookieOptions(0));
      return res;
    }

    // Tab "Login dengan Gmail" mengirim action "gmail". Terima metode ini di
    // handler utama: tanpa kode => kirim OTP, dengan kode => verifikasi & masuk.
    if (body.action === "gmail") {
      if (!body.code) return ok(await requestGmailOtp(profile));
      customer = verifyGmailOtp({ ...profile, code: body.code });
    } else if (body.action === "google") {
      // Kompatibilitas alur demo lama (tanpa OTP).
      customer = upsertGoogleCustomer(profile);
    } else if (body.action === "website") {
      customer = submitWebsiteCustomer({
        name: profile.name,
        email: profile.email,
        password: body.password ?? "",
        address: profile.address,
      });
    } else {
      throw new BizError("Metode login tidak dikenal", "INVALID_ACTION", 400);
    }

    const res = ok({ customer });
    res.cookies.set(CUSTOMER_COOKIE, encodeCustomerSession(customer.id), customerCookieOptions());
    return res;
  } catch (error) {
    return fail(error);
  }
}

// Dipakai Next.js agar handler tidak di-static saat build.
export const dynamic = "force-dynamic";

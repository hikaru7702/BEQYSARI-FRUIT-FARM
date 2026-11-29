import { z } from "zod";
import { fail, guarded, guardedRequest, ok } from "@/lib/api";
import { getCustomerSession } from "@/lib/customer-auth";
import { PAYMENT_METHOD_CODES } from "@/lib/pricing";
import { BizError, createBooking, listBookings } from "@/lib/services";

const schema = z.object({
  customerName: z.string().min(2),
  phone: z.string().min(8),
  variantId: z.string().min(1),
  qty: z.number().positive(),
  eventDate: z.string().optional(),
  notes: z.string().optional(),
  deliveryAddress: z.string().min(5).optional(),
  ruleId: z.string().min(1),
  channel: z.enum(["PUBLIC", "WHOLESALE", "POS"]).optional(),
  paymentMethod: z.enum(PAYMENT_METHOD_CODES).optional().default("QRIS"),
});

export async function GET() {
  return guarded(["ADMIN", "MANAGER", "ACCOUNTANT"], () => ok({ bookings: listBookings() }));
}

export async function POST(request: Request) {
  return guardedRequest(["PUBLIC", "ADMIN", "MANAGER"], request, async (role, req) => {
    try {
      const body = schema.parse(await req.json());
      const customer = await getCustomerSession();
      if (role === "PUBLIC" && !customer) {
        throw new BizError("Login diperlukan untuk membuat booking", "LOGIN_REQUIRED", 401);
      }
      const booking = createBooking({
        ...body,
        actorId: role === "PUBLIC" ? "usr-publik" : "usr-admin",
        customerId: customer?.id,
        deliveryAddress: body.deliveryAddress ?? customer?.address,
      });
      return ok(booking, 201);
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}

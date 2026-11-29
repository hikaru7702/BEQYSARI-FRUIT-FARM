import { z } from "zod";
import { fail, guardedRequest, ok } from "@/lib/api";
import { confirmBooking, fulfillBooking, verifyBookingPayment } from "@/lib/services";
import { PAYMENT_METHOD_CODES, type PaymentMethod } from "@/lib/pricing";

const schema = z.object({
  action: z.enum(["verify", "confirm", "fulfill"]),
  amount: z.number().positive().optional(),
  method: z.enum(PAYMENT_METHOD_CODES).optional(),
  gatewayRef: z.string().optional(),
});

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return guardedRequest(["ADMIN", "MANAGER"], request, async (role, req) => {
    try {
      const { id } = await ctx.params;
      const body = schema.parse(await req.json());
      if (body.action === "verify") {
        if (!body.amount || !body.method) throw new Error("amount dan method wajib untuk verifikasi");
        return ok(verifyBookingPayment({
          bookingId: id,
          amount: body.amount,
          method: body.method as PaymentMethod,
          gatewayRef: body.gatewayRef,
          actorId: role === "MANAGER" ? "usr-manajer" : "usr-admin",
        }));
      }
      if (body.action === "confirm") return ok(confirmBooking(id, role === "MANAGER" ? "usr-manajer" : "usr-admin"));
      return ok(fulfillBooking(id, role === "MANAGER" ? "usr-manajer" : "usr-admin"));
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}

import { z } from "zod";
import { fail, guardedRequest, ok } from "@/lib/api";
import { PAYMENT_METHOD_CODES } from "@/lib/pricing";
import { createSalesTransaction, hashRequest } from "@/lib/services";

const schema = z.object({
  clientTxnId: z.string().min(3),
  shiftId: z.string().min(1),
  items: z.array(z.object({ variantId: z.string().min(1), qty: z.number().positive() })).min(1),
  discount: z.number().min(0).default(0),
  paymentMethod: z.enum(PAYMENT_METHOD_CODES),
  offline: z.boolean().optional(),
});

export async function POST(request: Request) {
  return guardedRequest(["CASHIER", "MANAGER"], request, async (role, req) => {
    try {
      const body = schema.parse(await req.json());
      const headerKey = req.headers.get("idempotency-key") ?? undefined;
      const result = createSalesTransaction({
        ...body,
        cashierId: role === "MANAGER" ? "usr-manajer" : "usr-kasir",
        idempotencyKey: headerKey,
        requestHash: hashRequest({
          items: body.items,
          shiftId: body.shiftId,
          discount: body.discount,
          paymentMethod: body.paymentMethod,
        }),
      });
      return ok(result, result.replayed ? 200 : 201);
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}

import { z } from "zod";
import { fail, guardedRequest, ok } from "@/lib/api";
import { createStockMovement } from "@/lib/services";

const schema = z.object({
  variantId: z.string().min(1),
  type: z.enum(["IN_PURCHASE", "OUT_SHRINK", "ADJUST_IN", "ADJUST_OUT"]),
  qty: z.number().positive(),
  costPerUnit: z.number().positive().optional(),
  reasonCode: z.string().min(1),
  refId: z.string().optional(),
  paidCash: z.boolean().optional(),
});

export async function POST(request: Request) {
  return guardedRequest(["ADMIN", "MANAGER"], request, async (role, req) => {
    try {
      const body = schema.parse(await req.json());
      return ok(createStockMovement({
        ...body,
        actorId: role === "MANAGER" ? "usr-manajer" : "usr-admin",
      }), 201);
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}

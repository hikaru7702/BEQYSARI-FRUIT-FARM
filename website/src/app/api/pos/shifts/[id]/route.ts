import { z } from "zod";
import { fail, guardedRequest, ok } from "@/lib/api";
import { closeShift } from "@/lib/services";

const schema = z.object({ closingCash: z.number().min(0) });

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return guardedRequest(["CASHIER", "MANAGER"], request, async (role, req) => {
    try {
      const { id } = await ctx.params;
      const { closingCash } = schema.parse(await req.json());
      return ok(closeShift(id, closingCash, role === "MANAGER" ? "usr-manajer" : "usr-kasir"));
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}

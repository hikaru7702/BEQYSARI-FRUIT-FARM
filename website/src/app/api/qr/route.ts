import { z } from "zod";
import { fail, guardedRequest, ok } from "@/lib/api";
import { createQr } from "@/lib/services";

const schema = z.object({
  code: z.string().min(2),
  kind: z.enum(["PRODUCT", "STALL", "CAMPAIGN"]),
  refId: z.string().min(1),
});

export async function POST(request: Request) {
  return guardedRequest(["ADMIN", "MANAGER"], request, async (role, req) => {
    try {
      const body = schema.parse(await req.json());
      return ok(createQr({ ...body, actorId: role === "MANAGER" ? "usr-manajer" : "usr-admin" }), 201);
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}

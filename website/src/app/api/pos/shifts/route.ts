import { z } from "zod";
import { fail, guarded, guardedRequest, ok } from "@/lib/api";
import { getOpenShift, openShift } from "@/lib/services";

const schema = z.object({ openingCash: z.number().min(0) });

export async function GET() {
  return guarded(["CASHIER", "MANAGER"], () => ok({ shift: getOpenShift() ?? null }));
}

export async function POST(request: Request) {
  return guardedRequest(["CASHIER", "MANAGER"], request, async (role, req) => {
    try {
      const body = schema.parse(await req.json());
      const actorId = role === "MANAGER" ? "usr-manajer" : "usr-kasir";
      const current = getOpenShift(actorId);
      if (current) return ok({ shift: current, alreadyOpen: true });
      return ok({ shift: openShift(actorId, body.openingCash) }, 201);
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}

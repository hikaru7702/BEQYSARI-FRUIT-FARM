import { fail, guardedRequest, ok } from "@/lib/api";
import { voidTransaction } from "@/lib/services";

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return guardedRequest(["MANAGER"], request, async (role, req) => {
    try {
      const { id } = await ctx.params;
      const body = (await req.json()) as { action?: string };
      if (body.action !== "void") return ok({ error: "Aksi tidak dikenal" }, 400);
      return ok(voidTransaction(id, "usr-manajer"));
    } catch (error) {
      return fail(error);
    }
  });
}

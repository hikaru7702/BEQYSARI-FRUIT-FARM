import { fail, ok } from "@/lib/api";
import { recordQrScan } from "@/lib/services";

export async function GET(_request: Request, ctx: { params: Promise<{ code: string }> }) {
  try {
    const { code } = await ctx.params;
    return ok(recordQrScan(code));
  } catch (error) {
    return fail(error);
  }
}

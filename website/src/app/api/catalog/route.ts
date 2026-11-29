import { fail, ok } from "@/lib/api";
import { listCatalog, type Channel } from "@/lib/services";

export async function GET(request: Request) {
  try {
    const channel = (new URL(request.url).searchParams.get("channel") ?? "PUBLIC") as Channel;
    if (!["PUBLIC", "WHOLESALE", "POS"].includes(channel)) {
      return ok({ error: "Channel tidak valid" }, 400);
    }
    return ok({ items: listCatalog(channel), channel, generatedAt: new Date().toISOString() });
  } catch (error) {
    return fail(error);
  }
}

import { z } from "zod";
import { fail, guarded, guardedRequest, ok } from "@/lib/api";
import { getPasswordRecord, changeAdminPassword } from "@/lib/password";
import type { Role } from "@/lib/services";

const PRIVILEGED: Role[] = ["CASHIER", "ADMIN", "MANAGER", "ACCOUNTANT"];
const ACTOR: Record<Role, string> = {
  PUBLIC: "usr-publik",
  CASHIER: "usr-kasir",
  ADMIN: "usr-admin",
  MANAGER: "usr-manajer",
  ACCOUNTANT: "usr-akuntan",
};

const schema = z.object({
  currentPassword: z.string().min(1, "Password lama wajib diisi"),
  newPassword: z.string().min(6, "Password baru minimal 6 karakter"),
});

export async function GET() {
  return guarded(PRIVILEGED, () => {
    const record = getPasswordRecord();
    return ok({ isDefault: record.isDefault, updatedAt: record.updatedAt });
  });
}

export async function POST(request: Request) {
  return guardedRequest(PRIVILEGED, request, async (role, req) => {
    try {
      const body = schema.parse(await req.json());
      return ok(changeAdminPassword(body.currentPassword, body.newPassword, ACTOR[role]));
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}

import { NextResponse } from "next/server";
import { COOKIE_NAME, encodeSession, getSession, ROLES } from "@/lib/auth";
import { BizError, type Role } from "@/lib/services";
import { verifyAdminPassword } from "@/lib/password";
import { fail, ok } from "@/lib/api";

export async function GET() {
  const session = await getSession();
  return ok({
    role: session.unlocked ? session.role : "PUBLIC",
    unlocked: session.unlocked,
    roles: ROLES,
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { role?: string; password?: string };
    if (!body.role || !ROLES.includes(body.role as Role)) {
      throw new BizError("Peran tidak valid", "INVALID_ROLE", 400);
    }
    const role = body.role as Role;
    const privileged = role !== "PUBLIC";
    if (privileged && !verifyAdminPassword(body.password ?? "")) {
      throw new BizError("Password salah", "INVALID_PASSWORD", 401);
    }

    const res = NextResponse.json({ role, unlocked: privileged });
    res.cookies.set(COOKIE_NAME, encodeSession(role, privileged), {
      httpOnly: true,
      sameSite: "lax",
      // Demo berjalan di http://localhost. Aktifkan COOKIE_SECURE=true hanya saat
      // aplikasi benar-benar di-serve lewat HTTPS.
      secure: process.env.COOKIE_SECURE === "true",
      path: "/",
      maxAge: 60 * 60 * 8,
    });
    return res;
  } catch (error) {
    return fail(error);
  }
}

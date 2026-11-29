import { NextResponse } from "next/server";
import { BizError, type Role } from "./services";
import { requireRole } from "./auth";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function fail(error: unknown) {
  if (error instanceof BizError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  console.error("[api]", error);
  const message = error instanceof Error ? error.message : "Kesalahan server";
  return NextResponse.json({ error: message, code: "INTERNAL" }, { status: 500 });
}

/** Bungkus handler API dengan pengecekan peran. */
export async function guarded(roles: Role[], handler: (role: Role) => Promise<Response> | Response) {
  try {
    const role = await requireRole(roles);
    return await handler(role);
  } catch (error) {
    return fail(error);
  }
}

export async function guardedRequest(
  roles: Role[],
  request: Request,
  handler: (role: Role, request: Request) => Promise<Response> | Response,
) {
  try {
    const role = await requireRole(roles);
    return await handler(role, request);
  } catch (error) {
    return fail(error);
  }
}

import { fail, ok } from "@/lib/api";
import { getPasswordRecord } from "@/lib/password";

/** Status publik (tanpa membocorkan hash): dipakai UI untuk memberi petunjuk password bawaan. */
export async function GET() {
  try {
    return ok({ isDefault: getPasswordRecord().isDefault });
  } catch (error) {
    return fail(error);
  }
}

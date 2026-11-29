import { fail, guarded, ok } from "@/lib/api";
import { expireBookings } from "@/lib/services";

export async function POST() {
  return guarded(["ADMIN", "MANAGER"], () => ok({ expired: expireBookings() }));
}

import { fail, guarded, ok } from "@/lib/api";
import {
  dashboard,
  listBookings,
  listCatalog,
  listJournal,
  reportBalanceSheet,
  reportProfitLoss,
  reportTrialBalance,
} from "@/lib/services";

export async function GET() {
  return guarded(["MANAGER", "ACCOUNTANT", "ADMIN"], () =>
    ok({
      dashboard: dashboard(),
      labaRugi: reportProfitLoss(),
      neraca: reportBalanceSheet(),
      neracaSaldo: reportTrialBalance(),
      jurnal: listJournal(50),
      bookings: listBookings(),
      stok: listCatalog("POS"),
    }),
  );
}

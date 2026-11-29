import Link from "next/link";
import { getSessionRole } from "@/lib/auth";
import { RoleSwitcher } from "./role-switcher";
import { CustomerNav } from "./customer-nav";

const LINKS = [
  { href: "/", label: "Beranda" },
  { href: "/katalog", label: "Katalog" },
  { href: "/kasir", label: "Kasir" },
  { href: "/admin", label: "Admin" },
  { href: "/laporan", label: "Laporan" },
];

export async function SiteHeader() {
  const role = await getSessionRole();
  return (
    <header className="sticky top-0 z-40 border-b border-black/5 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-extrabold tracking-tight text-leaf-900">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-leaf-600 text-lg text-white">🥚</span>
          <span className="whitespace-nowrap text-base sm:text-lg">BEQYSARI <span className="text-leaf-600">FRUIT FARM</span></span>
        </Link>
        <nav className="order-3 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-lg px-3 py-1.5 text-sm font-medium text-black/60 hover:bg-leaf-50 hover:text-leaf-700">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <CustomerNav />
          <RoleSwitcher current={role} />
        </div>
      </div>
    </header>
  );
}

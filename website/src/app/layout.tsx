import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { SwRegister } from "@/components/sw-register";
import { CustomerProvider } from "@/components/customer-provider";
import { SiteFooter } from "@/components/site-footer";
import { getCustomerSession } from "@/lib/customer-auth";

export const metadata: Metadata = {
  title: "BEQYSARI FRUIT FARM — Website Terpadu",
  description: "Katalog, scan QR, kasir POS offline-first, booking DP, dan laporan keuangan dalam satu PWA.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "BEQYSARI FRUIT FARM" },
};

export const viewport: Viewport = {
  themeColor: "#16a34a",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const customer = await getCustomerSession();
  return (
    <html lang="id">
      <body>
        <CustomerProvider initialCustomer={customer}>
          <SwRegister />
          <SiteHeader />
          <main className="mx-auto min-h-[calc(100vh-64px)] max-w-7xl px-4 py-8 sm:px-6">{children}</main>
          <SiteFooter />
        </CustomerProvider>
      </body>
    </html>
  );
}

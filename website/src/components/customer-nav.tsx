"use client";

import Link from "next/link";
import { useCustomer } from "./customer-provider";

export function CustomerNav() {
  const { customer, openLogin, logout, ready } = useCustomer();

  return (
    <div className="flex items-center gap-2">
      <Link
        href="/riwayat"
        className="rounded-lg border border-leaf-100 bg-leaf-50 px-2 py-1.5 text-xs font-semibold text-leaf-700 hover:bg-leaf-100"
      >
        Riwayat
      </Link>
      {customer ? (
        <>
          <span
            className="max-w-[92px] truncate text-xs font-semibold text-leaf-700 sm:max-w-[160px]"
            title={`${customer.name} · ${customer.email}`}
          >
            Halo, {customer.name.split(" ")[0]}
          </span>
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded-lg border border-black/10 bg-white px-2 py-1.5 text-xs font-semibold text-black/60 hover:bg-leaf-50"
          >
            Logout
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => openLogin()}
          disabled={!ready}
          className="rounded-lg bg-leaf-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-leaf-700 disabled:opacity-60"
        >
          Login
        </button>
      )}
    </div>
  );
}

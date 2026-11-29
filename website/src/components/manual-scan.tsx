"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ManualScan() {
  const router = useRouter();
  const [code, setCode] = useState("");
  return (
    <form
      className="card flex flex-wrap gap-3 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) router.push(`/scan/${encodeURIComponent(code.trim().toUpperCase())}`);
      }}
    >
      <input
        className="input flex-1"
        placeholder="Masukkan kode, mis. TELUR-A"
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <button className="btn-primary">Cari Produk</button>
    </form>
  );
}

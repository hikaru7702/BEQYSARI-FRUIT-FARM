"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ROLE_LABELS, type Role } from "@/lib/roles";

export function PasswordGate({
  roles,
  title,
  description,
}: {
  roles: Role[];
  title: string;
  description?: string;
}) {
  const router = useRouter();
  const [role, setRole] = useState<Role>(roles[0]);
  const [password, setPassword] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/password/status")
      .then((r) => r.json())
      .then((d) => setIsDefault(Boolean(d.isDefault)))
      .catch(() => undefined);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal membuka akses");
      setPassword("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuka akses");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-10">
      <div className="card p-7">
        <div className="text-4xl">🔐</div>
        <h1 className="mt-4 text-2xl font-extrabold text-leaf-900">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-black/55">
          {description ?? `Masukkan password untuk membuka akses ${roles.map((r) => ROLE_LABELS[r]).join(" / ")}.`}
        </p>

        <form onSubmit={submit} className="mt-6 space-y-4">
          {roles.length > 1 && (
            <div>
              <label className="label">Masuk sebagai</label>
              <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="label">Password</label>
            <input
              className="input"
              type="password"
              autoFocus
              autoComplete="current-password"
              placeholder="Masukkan password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button className="btn-primary w-full" disabled={busy || !password}>{busy ? "Memeriksa…" : "Buka Akses"}</button>
        </form>

        {isDefault && (
          <p className="mt-5 rounded-xl bg-egg-50 p-3 text-xs leading-relaxed text-egg-600">
            Password bawaan masih digunakan. Nilainya ada di <strong>ADMIN_SEED_PASSWORD</strong> pada file <strong>.env.local</strong> (lihat <strong>.env.example</strong>). Setelah masuk, segera ubah lewat menu <strong>🔑 Password</strong> di header.
          </p>
        )}
      </div>
    </div>
  );
}

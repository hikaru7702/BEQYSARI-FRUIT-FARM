"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { isPrivileged, ROLES, ROLE_LABELS, type Role } from "@/lib/roles";

type Dialog = { type: "unlock"; role: Role } | { type: "change" } | null;

export function RoleSwitcher({ current }: { current: Role }) {
  const router = useRouter();
  const [role, setRole] = useState<Role>(current);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/password/status")
      .then((r) => r.json())
      .then((d) => setIsDefault(Boolean(d.isDefault)))
      .catch(() => undefined);
  }, []);

  useEffect(() => setRole(current), [current]);

  async function postSession(next: Role, pass?: string) {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: next, password: pass }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Gagal mengubah peran");
    return data;
  }

  async function change(next: Role) {
    setError("");
    setNotice("");
    if (!isPrivileged(next)) {
      setBusy(true);
      try {
        await postSession(next);
        setRole(next);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal mengubah peran");
      } finally {
        setBusy(false);
      }
      return;
    }
    setPassword("");
    setDialog({ type: "unlock", role: next });
  }

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    if (!dialog || dialog.type !== "unlock") return;
    setBusy(true);
    setError("");
    try {
      await postSession(dialog.role, password);
      setRole(dialog.role);
      setPassword("");
      setDialog(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password salah");
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi password baru tidak sama");
      setBusy(false);
      return;
    }
    try {
      const res = await fetch("/api/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal mengubah password");
      // Cookie lama otomatis terkunci; terbitkan ulang dengan password baru.
      await postSession(current, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setIsDefault(false);
      setDialog(null);
      setNotice("✅ Password berhasil diubah");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {notice && <span className="hidden text-xs font-semibold text-leaf-700 lg:inline">{notice}</span>}
      {current !== "PUBLIC" && (
        <button
          type="button"
          onClick={() => { setError(""); setDialog({ type: "change" }); }}
          className={`rounded-lg border px-2 py-1.5 text-xs font-semibold ${isDefault ? "border-egg-400 bg-egg-50 text-egg-600" : "border-black/10 bg-white text-leaf-700 hover:bg-leaf-50"}`}
          title={isDefault ? "Password bawaan masih aktif — sebaiknya diubah" : "Ubah password"}
        >
          {isDefault ? "⚠ Password" : "🔑 Password"}
        </button>
      )}
      <label className="flex items-center gap-2 text-xs font-medium text-black/60">
        <span className="hidden sm:inline">Mode:</span>
        <select
          aria-label="Pilih peran demo"
          className="rounded-lg border border-black/10 bg-white px-2 py-1.5 text-xs font-semibold text-leaf-900 outline-none focus:border-leaf-500"
          value={role}
          disabled={busy}
          onChange={(e) => change(e.target.value as Role)}
        >
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </select>
      </label>

      {dialog && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setDialog(null); }}
        >
          <form
            className="card w-full max-w-sm p-6 shadow-xl"
            onSubmit={dialog.type === "unlock" ? unlock : savePassword}
          >
            {dialog.type === "unlock" ? (
              <>
                <p className="text-3xl">🔐</p>
                <h2 className="mt-3 text-lg font-bold text-leaf-900">Akses {ROLE_LABELS[dialog.role]}</h2>
                <p className="mt-1 text-xs leading-relaxed text-black/55">Masukkan password untuk mengaktifkan mode {ROLE_LABELS[dialog.role]}.</p>
                <label className="label mt-4">Password</label>
                <input
                  className="input"
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                />
                {isDefault && <p className="mt-2 text-[11px] text-egg-600">Password bawaan: cek ADMIN_SEED_PASSWORD di .env.local</p>}
              </>
            ) : (
              <>
                <p className="text-3xl">🔑</p>
                <h2 className="mt-3 text-lg font-bold text-leaf-900">Ubah Password</h2>
                <p className="mt-1 text-xs leading-relaxed text-black/55">Masukkan password lama, lalu password baru, lalu klik Simpan.</p>
                <div className="mt-4 space-y-3">
                  <div><label className="label">Password lama</label><input className="input" type="password" autoFocus value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></div>
                  <div><label className="label">Password baru</label><input className="input" type="password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></div>
                  <div><label className="label">Ulangi password baru</label><input className="input" type="password" minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} /></div>
                </div>
              </>
            )}

            {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

            <div className="mt-5 flex gap-2">
              <button type="button" className="btn-ghost flex-1" disabled={busy} onClick={() => setDialog(null)}>Batal</button>
              <button type="submit" className="btn-primary flex-1" disabled={busy || (dialog.type === "unlock" ? !password : !currentPassword || !newPassword)}>
                {busy ? "Menunggu…" : dialog.type === "unlock" ? "Buka Akses" : "Simpan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

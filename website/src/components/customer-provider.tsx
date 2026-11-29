"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { WebCustomer } from "@/lib/customer";

type LoginMode = "website" | "gmail";
type OnAuthenticated = (customer: WebCustomer) => void;

interface CustomerContextValue {
  customer: WebCustomer | null;
  ready: boolean;
  openLogin: (onAuthenticated?: OnAuthenticated, mode?: LoginMode) => void;
  logout: () => Promise<void>;
}

const CustomerContext = createContext<CustomerContextValue | null>(null);

export function useCustomer(): CustomerContextValue {
  const ctx = useContext(CustomerContext);
  if (!ctx) throw new Error("useCustomer harus dipakai di dalam CustomerProvider");
  return ctx;
}

export function CustomerProvider({
  children,
  initialCustomer = null,
}: {
  children: React.ReactNode;
  initialCustomer?: WebCustomer | null;
}) {
  const router = useRouter();
  const [customer, setCustomer] = useState<WebCustomer | null>(initialCustomer);
  const [ready, setReady] = useState(Boolean(initialCustomer));
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<LoginMode>("website");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [address, setAddress] = useState("");
  const [otp, setOtp] = useState("");
  const [otpStep, setOtpStep] = useState(false);
  const [demoCode, setDemoCode] = useState("");
  const [delivery, setDelivery] = useState<"EMAIL" | "DEMO" | "">("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<OnAuthenticated | null>(null);

  useEffect(() => {
    fetch("/api/customer")
      .then((r) => r.json())
      .then((d) => setCustomer(d.customer ?? null))
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);

  const resetOtp = useCallback(() => {
    setOtp("");
    setOtpStep(false);
    setDemoCode("");
    setDelivery("");
    setToast("");
  }, []);

  const openLogin = useCallback((onAuthenticated?: OnAuthenticated, nextMode: LoginMode = "website") => {
    setPending(() => onAuthenticated ?? null);
    setMode(nextMode);
    setError("");
    setPassword("");
    resetOtp();
    setOpen(true);
  }, [resetOtp]);

  const close = () => {
    if (busy) return;
    setPending(null);
    setOpen(false);
  };

  const logout = async () => {
    await fetch("/api/customer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    setCustomer(null);
    router.refresh();
  };

  function completeLogin(nextCustomer: WebCustomer) {
    setCustomer(nextCustomer);
    setPassword("");
    setOpen(false);
    resetOtp();
    router.refresh();
    const next = pending;
    setPending(null);
    if (next) next(nextCustomer);
  }

  async function requestOtp() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/customer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "gmail", name, email, address }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal mengirim kode OTP");
      setOtp("");
      setOtpStep(true);
      setDemoCode(data.demoCode ?? "");
      setDelivery(data.delivery ?? "DEMO");
      setToast(data.demoCode
        ? `Mode demo — kode OTP Anda: ${data.demoCode}`
        : `Kode OTP dikirim ke ${data.email}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengirim kode OTP");
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/customer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "gmail", name, email, address, code: otp }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Verifikasi gagal");
      completeLogin(data.customer as WebCustomer);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verifikasi gagal");
    } finally {
      setBusy(false);
    }
  }

  async function loginWebsite() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/customer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "website", name, email, password, address }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal login");
      completeLogin(data.customer);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal login");
    } finally {
      setBusy(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "gmail") return otpStep ? verifyOtp() : requestOtp();
    return loginWebsite();
  }

  const switchMode = (next: LoginMode) => {
    if (busy) return;
    setMode(next);
    setError("");
    resetOtp();
  };

  return (
    <CustomerContext.Provider value={{ customer, ready, openLogin, logout }}>
      {children}
      {open && (
        <div
          className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-black/50 p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}
        >
          <div className="card w-full max-w-md p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-3xl">{otpStep ? "📩" : "🔒"}</p>
                <h2 className="mt-2 text-lg font-bold text-leaf-900">
                  {otpStep ? "Verifikasi kode Gmail" : "Login untuk melanjutkan"}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-black/55">
                  {otpStep
                    ? "Masukkan kode 6 digit yang dikirim ke email Gmail Anda."
                    : "Diperlukan untuk transaksi & pengiriman. Data yang sudah Anda pilih tetap tersimpan."}
                </p>
              </div>
              <button type="button" aria-label="Tutup" className="rounded-lg px-2 py-1 text-lg text-black/45 hover:bg-black/5" onClick={close}>
                ✕
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => switchMode("website")}
                className={`rounded-xl border px-3 py-2 text-sm font-semibold ${mode === "website" ? "border-leaf-600 bg-leaf-50 text-leaf-700" : "border-black/10 bg-white text-black/60 hover:bg-leaf-50"}`}
              >
                Akun Website
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => switchMode("gmail")}
                className={`rounded-xl border px-3 py-2 text-sm font-semibold ${mode === "gmail" ? "border-leaf-600 bg-leaf-50 text-leaf-700" : "border-black/10 bg-white text-black/60 hover:bg-leaf-50"}`}
              >
                Login dengan Gmail
              </button>
            </div>

            <form onSubmit={submit} className="mt-4 space-y-3">
              <div>
                <label className="label">Nama Lengkap</label>
                <input className={`input ${otpStep ? "bg-black/5" : ""}`} required autoFocus={!otpStep} readOnly={otpStep} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama lengkap" />
              </div>
              <div>
                <label className="label">Email</label>
                <input className={`input ${otpStep ? "bg-black/5" : ""}`} type="email" required readOnly={otpStep} value={email} onChange={(e) => setEmail(e.target.value)} placeholder={mode === "gmail" ? "nama@gmail.com" : "nama@email.com"} />
              </div>
              {mode === "website" && !otpStep && (
                <div>
                  <label className="label">Password</label>
                  <input className="input" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimal 6 karakter" />
                </div>
              )}
              <div>
                <label className="label">Alamat Lengkap</label>
                <textarea className={`input ${otpStep ? "bg-black/5" : ""}`} required rows={2} readOnly={otpStep} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Alamat untuk pengiriman" />
              </div>

              {mode === "gmail" && otpStep && (
                <div className="rounded-xl border border-leaf-200 bg-leaf-50/70 p-3">
                  <label className="label" htmlFor="gmail-otp">Kode Verifikasi 6 Digit</label>
                  <input
                    id="gmail-otp"
                    className="input text-center text-lg font-bold tracking-[0.45em]"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    pattern="\d{6}"
                    required
                    autoFocus
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                  />
                  <p className="mt-2 text-[11px] leading-relaxed text-black/55">
                    {delivery === "DEMO" && demoCode
                      ? <>Mode demo (SMTP belum diisi) — kode OTP: <strong className="font-mono text-leaf-700">{demoCode}</strong></>
                      : `Kode dikirim ke ${email}. Berlaku 10 menit.`}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold">
                    <button type="button" disabled={busy} onClick={requestOtp} className="text-leaf-600 hover:underline">Kirim ulang kode</button>
                    <button type="button" disabled={busy} onClick={resetOtp} className="text-black/50 hover:underline">Ubah data</button>
                  </div>
                </div>
              )}

              {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

              <button type="submit" className="btn-primary w-full" disabled={busy}>
                {busy
                  ? "Memproses…"
                  : otpStep
                    ? "Verifikasi & Masuk"
                    : mode === "gmail"
                      ? "Lanjut dengan Gmail"
                      : "Login / Daftar & Lanjutkan"}
              </button>
            </form>

            <p className="mt-3 text-[11px] leading-relaxed text-black/45">
              {mode === "gmail"
                ? "Kode OTP dikirim ke email Gmail Anda. Jika SMTP belum dikonfigurasi, kode ditampilkan di toast mode demo."
                : "Email yang belum terdaftar akan dibuatkan akun otomatis."}
            </p>
          </div>
        </div>
      )}
      {toast && (
        <div role="status" className="fixed bottom-4 right-4 z-[70] max-w-sm rounded-xl bg-leaf-900 px-4 py-3 text-sm text-white shadow-lg">
          <div className="flex items-start gap-3">
            <span aria-hidden="true">✅</span>
            <p className="flex-1 leading-relaxed">{toast}</p>
            <button type="button" aria-label="Tutup notifikasi" className="text-white/60 hover:text-white" onClick={() => setToast("")}>✕</button>
          </div>
        </div>
      )}
    </CustomerContext.Provider>
  );
}

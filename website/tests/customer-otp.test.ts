import { beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), "bp-otp-test-")), "otp.db");
delete process.env.SMTP_EMAIL;
delete process.env.SMTP_APP_PASSWORD;

const { getDb } = await import("../src/lib/db");
const { getCustomerById } = await import("../src/lib/customer");
const { requestGmailOtp, verifyGmailOtp } = await import("../src/lib/customer-otp");

beforeAll(() => { getDb(); });

const profile = (suffix: string) => ({
  name: "Pelanggan Gmail",
  email: `pelanggan-${suffix}@gmail.com`,
  address: "Jl. Verifikasi No. 12",
});

describe("OTP login Gmail", () => {
  it("membuat kode 6 digit dan membukanya di mode demo ketika SMTP kosong", async () => {
    const challenge = await requestGmailOtp(profile("demo"));
    expect(challenge.delivery).toBe("DEMO");
    expect(challenge.demoCode).toMatch(/^\d{6}$/);
    expect(Date.parse(challenge.expiresAt)).toBeGreaterThan(Date.now());
    await expect(requestGmailOtp({ ...profile("salah"), email: "bukan@gmail.co" })).rejects.toMatchObject({ code: "INVALID_GMAIL" });
  });

  it("menolak kode salah lalu menerima kode benar dan menyimpan akun Gmail", async () => {
    const input = profile("benar");
    const { demoCode } = await requestGmailOtp(input);
    expect(() => verifyGmailOtp({ ...input, code: demoCode === "000000" ? "111111" : "000000" })).toThrow(/salah/);
    const customer = verifyGmailOtp({ ...input, code: demoCode! });
    expect(customer.provider).toBe("GOOGLE");
    expect(customer.name).toBe(input.name);
    expect(customer.email).toBe(input.email);
    expect(customer.address).toBe(input.address);
    expect(getCustomerById(customer.id)?.email).toBe(input.email);
    expect(() => verifyGmailOtp({ ...input, code: demoCode! })).toThrow(/sudah dipakai/);
  });

  it("kode lama tidak berlaku setelah kode baru diminta", async () => {
    const input = profile("ulang");
    const first = await requestGmailOtp(input);
    const second = await requestGmailOtp(input);
    expect(second.demoCode).toMatch(/^\d{6}$/);
    expect(() => verifyGmailOtp({ ...input, code: first.demoCode! })).toThrow();
    expect(verifyGmailOtp({ ...input, code: second.demoCode! }).email).toBe(input.email);
  });

  it("menolak kode yang sudah kedaluwarsa", async () => {
    const input = profile("kedaluwarsa");
    const { demoCode } = await requestGmailOtp(input);
    getDb().prepare("UPDATE customer_otps SET expires_at = ? WHERE email = ? AND consumed_at IS NULL")
      .run(new Date(Date.now() - 1000).toISOString(), input.email);
    expect(() => verifyGmailOtp({ ...input, code: demoCode! })).toThrow(/kedaluwarsa/);
  });
});

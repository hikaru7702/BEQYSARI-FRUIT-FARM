import { beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "bp-auth-"));
process.env.DATABASE_PATH = path.join(dir, "auth.db");

const { getDb } = await import("../src/lib/db");
const { DEFAULT_PASSWORD } = await import("../src/lib/crypto");
const { getPasswordRecord, verifyAdminPassword, changeAdminPassword } = await import("../src/lib/password");
const { encodeSession, decodeSession } = await import("../src/lib/auth");

beforeAll(() => {
  getDb();
});

describe("gerbang password", () => {
  it("memakai password bawaan ADMIN123 sampai diubah", () => {
    expect(getPasswordRecord().isDefault).toBe(true);
    expect(verifyAdminPassword(DEFAULT_PASSWORD)).toBe(true);
    expect(verifyAdminPassword("SALAH123")).toBe(false);
  });

  it("peran privileged terkunci sampai kata sandi diberikan", () => {
    expect(decodeSession(encodeSession("ADMIN", false))).toEqual({ role: "ADMIN", unlocked: false });
    expect(decodeSession(encodeSession("ADMIN", true))).toEqual({ role: "ADMIN", unlocked: true });
    expect(decodeSession(encodeSession("PUBLIC"))).toEqual({ role: "PUBLIC", unlocked: false });
    const signed = encodeSession("MANAGER", true);
    expect(decodeSession(`${signed}xyz`)).toBeNull(); // tanda tangan rusak
  });

  it("mengubah password dan membatalkan sesi lama", () => {
    const oldCookie = encodeSession("MANAGER", true);
    expect(decodeSession(oldCookie)?.unlocked).toBe(true);

    expect(() => changeAdminPassword("SALAH123", "RAHASIA123", "usr-admin")).toThrow(/Password lama/);
    changeAdminPassword(DEFAULT_PASSWORD, "RAHASIA123", "usr-admin");

    expect(getPasswordRecord().isDefault).toBe(false);
    expect(verifyAdminPassword(DEFAULT_PASSWORD)).toBe(false);
    expect(verifyAdminPassword("RAHASIA123")).toBe(true);
    expect(decodeSession(oldCookie)).toBeNull();
    expect(decodeSession(encodeSession("MANAGER", true))?.unlocked).toBe(true);
  });
});

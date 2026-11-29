import { beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "bp-customer-test-"));
process.env.DATABASE_PATH = path.join(dir, "customer.db");

const { getDb } = await import("../src/lib/db");
const {
  getCustomerById,
  loginWebsiteCustomer,
  registerWebsiteCustomer,
  submitWebsiteCustomer,
  upsertGoogleCustomer,
} = await import("../src/lib/customer");
const { createBooking, listCustomerHistory } = await import("../src/lib/services");

beforeAll(() => {
  getDb();
});

describe("akun pelanggan website", () => {
  it("mendaftar dan login dengan email serta password yang sama", () => {
    const registered = registerWebsiteCustomer({
      name: "Siti Pembeli",
      email: "Siti@Example.com",
      password: "rahasia123",
      address: "Jl. Mawar No. 12, Bandung",
    });
    expect(registered.email).toBe("siti@example.com");
    expect(registered.provider).toBe("WEBSITE");

    const logged = loginWebsiteCustomer("siti@example.com", "rahasia123");
    expect(logged.id).toBe(registered.id);
    expect(logged.address).toBe("Jl. Mawar No. 12, Bandung");
    expect(getCustomerById(registered.id)?.name).toBe("Siti Pembeli");
  });

  it("menolak password salah dan email ganda", () => {
    expect(() => loginWebsiteCustomer("siti@example.com", "salah")).toThrow(/salah/);
    expect(() => registerWebsiteCustomer({
      name: "Siti Lain", email: "siti@example.com", password: "rahasia123", address: "Alamat lain",
    })).toThrow(/terdaftar/);
  });

  it("form website login otomatis bila email sudah ada", () => {
    const existing = submitWebsiteCustomer({
      name: "Diabaikan", email: "siti@example.com", password: "rahasia123", address: "Alamat baru",
    });
    expect(existing.name).toBe("Siti Pembeli");
  });

  it("mencatat riwayat booking hanya untuk akun pemiliknya", () => {
    const pemilik = registerWebsiteCustomer({
      name: "Pemilik Riwayat", email: "pemilik@example.com", password: "rahasia123", address: "Jl. Pemilik No. 1",
    });
    const lain = registerWebsiteCustomer({
      name: "Akun Lain", email: "lain@example.com", password: "rahasia123", address: "Jl. Lain No. 2",
    });
    const booking = createBooking({
      customerName: pemilik.name, phone: "08123456789", variantId: "var-telur-a", qty: 1,
      ruleId: "rule-percent", paymentMethod: "DANA", customerId: pemilik.id,
      deliveryAddress: "Jl. Pemilik No. 1", actorId: "usr-publik",
    });
    const history = listCustomerHistory(pemilik.id);
    expect(history).toHaveLength(1);
    expect(history[0].id).toBe(booking.id);
    expect(history[0].status).toBe("PENDING_PAYMENT");
    expect(history[0].paymentMethod).toBe("DANA");
    expect(history[0].deliveryAddress).toBe("Jl. Pemilik No. 1");
    expect(history[0].items[0].qty).toBe(1);
    expect(history[0].items[0].productName).toMatch(/Telur/);
    expect(listCustomerHistory(lain.id)).toHaveLength(0);
  });

  it("menerima login cepat Gmail dan menyimpan alamat pengiriman", () => {
    const google = upsertGoogleCustomer({
      name: "Andi Gmail", email: "andi@gmail.com", address: "Jl. Melati No. 5, Jakarta",
    });
    expect(google.provider).toBe("GOOGLE");
    expect(google).not.toHaveProperty("password_hash");

    const updated = upsertGoogleCustomer({
      name: "Andi Gmail", email: "andi@gmail.com", address: "Jl. Melati No. 6, Jakarta",
    });
    expect(updated.id).toBe(google.id);
    expect(updated.address).toBe("Jl. Melati No. 6, Jakarta");
    expect(() => upsertGoogleCustomer({ name: "Budi", email: "budi@yahoo.com", address: "Jl. A" })).toThrow(/Gmail/);
  });
});

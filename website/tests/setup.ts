/** Nilai hanya untuk pengujian; bukan kredensial produksi. */
process.env.ADMIN_SEED_PASSWORD ??= "ADMIN123";
process.env.SESSION_SECRET ??= "vitest-session-secret";
process.env.OTP_SECRET ??= "vitest-otp-secret";

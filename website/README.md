# BEQYSARI FRUIT FARM — Website Terpadu PWA (Implementasi Fase 0–2)

Implementasi teknis dari blueprint yang ada di `../dokumen-lanjutan/`. Fokus: **fondasi, katalog+QR, POS offline-first, booking DP, dan jurnal otomatis** sampai siap masuk tahap uji coba.

**Repo GitHub:** https://github.com/hikaru7702/BEQYSARI-FRUIT-FARM.git

## Menjalankan

```bash
cd website
npm install
cp .env.example .env.local   # wajib: SESSION_SECRET, OTP_SECRET, ADMIN_SEED_PASSWORD; SMTP opsional
npm run dev                  # http://localhost:3000
```

Mode produksi:

```bash
npm run build
npm start
```

Perintah lain:

```bash
npm run typecheck   # TypeScript
npm test            # Vitest: pricing, FIFO, jurnal, idempotensi, booking, akun pelanggan, password/RBAC
```

> Database SQLite dibuat otomatis di `website/data/blueprint.db` saat pertama kali dijalankan (auto-seed). Jalankan `npm run dev` lalu buka `http://localhost:3000`.

## Akses cepat

| Halaman | Fungsi |
| --- | --- |
| `/` | Dashboard ringkas + navigasi |
| `/katalog` | Katalog publik, filter telur/ayam, harga publik/grosir, status stok kualitatif |
| `/produk/[id]` | Detail + form booking dengan tiga mode DP |
| `/scan/[code]` | Deep link QR; kode contoh: `TELUR-KUB`, `TELUR-ENTOK`, `DAGING-KUB`, `DAGING-ENTOK` |
| `/kasir` | POS: buka/tutup shift, keranjang per kg, 3 metode bayar (QRIS / CASH-COD / DANA), struk, antrean offline |
| `/admin` | CRUD produk, generate QR, mutasi stok, verifikasi booking (termasuk metode DANA), job EXPIRED |
| `/laporan` | Penjualan per metode bayar, Laba Rugi, Neraca, Neraca Saldo, Jurnal Umum (semuanya dari jurnal) |
| `/riwayat` | Riwayat transaksi & booking milik akun yang sedang login |

### Screenshot

| Beranda | Katalog |
| --- | --- |
| ![Beranda](docs/screenshots/01-beranda.png) | ![Katalog](docs/screenshots/02-katalog.png) |

| Kasir / POS | Admin — Stok & Mutasi |
| --- | --- |
| ![Kasir](docs/screenshots/03-kasir.png) | ![Admin Stok](docs/screenshots/04-admin-stok.png) |

| Laporan | Login Gmail + OTP |
| --- | --- |
| ![Laporan](docs/screenshots/05-laporan.png) | ![OTP](docs/screenshots/06-login-gmail-otp.png) |

Riwayat pelanggan: ![Riwayat](docs/screenshots/07-riwayat.png)

Admin — CRUD produk (tambah/edit/hapus lunak): ![CRUD Produk](docs/screenshots/08-admin-crud.png)

Ganti **Mode** di kanan atas header untuk berpindah peran (`PUBLIC`, `CASHIER`, `ADMIN`, `MANAGER`, `ACCOUNTANT`). Hak akses ditegakkan di server, bukan hanya disembunyikan di UI.

## Login pelanggan (wajib transaksi)

- Tombol **Login** di header membuka panel: **Login dengan Gmail** (OTP 6 digit lewat email) atau form **Nama Lengkap, Email, Password, Alamat Lengkap**.
- Alur Gmail: isi Nama/Email Gmail/Alamat → **Lanjut dengan Gmail** → kode OTP 6 digit dikirim via SMTP → **Verifikasi & Masuk**. Kode berlaku 10 menit, maksimal 5 kali salah, dan hanya bisa dipakai sekali.
- Jika `SMTP_EMAIL` / `SMTP_APP_PASSWORD` belum diisi, kode OTP ditampilkan di toast **mode demo** supaya alur tetap bisa diuji di localhost. Konfigurasi ada di `.env.example` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, opsional `OTP_SECRET`).
- Email baru otomatis didaftarkan; email yang sudah ada diverifikasi dengan password. Alamat wajib dipakai untuk pengiriman booking.
- Booking tanpa sesi pelanggan ditolak server (`LOGIN_REQUIRED` / 401). Jika belum login saat menekan tombol booking, panel login muncul dan setelah berhasil form yang sudah terisi langsung dikirim ulang.
- Endpoint: `GET /api/customer`, `POST /api/customer` dengan `action` = `website` | `gmail` | `google` (`demo lama`) | `logout`; tahap OTP juga tersedia lewat `POST /api/customer/otp` (`action` = `send` | `verify`). Sesi pelanggan baru dibuat setelah OTP Gmail terverifikasi.
- Menu **Riwayat** di navbar (sebelah Login/profil) membuka `/riwayat`: daftar booking milik akun tersebut (tanggal, item, total, status DP/pesanan, metode bayar, alamat). Tanpa login muncul pesan kosong + tombol panel Login; endpoint `GET /api/customer/history` menolak 401 `LOGIN_REQUIRED`.

## Proteksi password

Peran **Kasir, Admin, Manajer, dan Akuntan** hanya aktif setelah memasukkan password:

1. Pilih peran di header (atau buka langsung `/kasir`, `/admin`, `/laporan`) → muncul form password.
2. Password bawaan: nilai **`ADMIN_SEED_PASSWORD`** di `.env.local` (contoh: `ADMIN123`), tersimpan sebagai hash scrypt + salt di `app_settings`, bukan teks biasa. Jika tidak diset, aplikasi membuat password acak dan menampilkannya di log server.
3. Setelah masuk, klik tombol **🔑 Password** / **⚠ Password** di header → isi **password lama**, **password baru**, ulangi password baru, lalu **Simpan**.
4. Password berubah kapan saja. Cookie lama otomatis tidak berlaku, sehingga harus membuka akses lagi dengan password baru.

Endpoint terkait: `POST /api/session` (unlock), `GET|POST /api/password` (status & ubah), `GET /api/password/status` (penanda password bawaan). Cookie sesi sengaja non-`Secure` untuk demo `http://localhost`; set `COOKIE_SECURE=true` bila deploy di HTTPS.

## Alur yang sudah berfungsi

1. **Katalog & QR** — harga diambil dari `price_lists` per kanal; stok kualitatif berasal dari `v_stock_availability` (`on_hand − reserved`); setiap scan tercatat di `qr_scans`. Tiga kategori: **Telur**, **Daging**, **Buah-buahan** (filter tersedia di katalog dan kasir). Produk: Telur Ayam Kampung KUB (/KG), Telur Entok Manila Putih (/BUTIR), Daging Ayam Kampung KUB (/KG), Daging Entok Manila Putih (/KG), Jambu Biji Merah, Jeruk Peras / Manis, Belimbing Segar, Rambutan Rapiah. Penggantian produk lama dilakukan in-place (ID tetap) sehingga riwayat transaksi otomatis menampilkan nama baru dengan total historis yang tidak berubah.
2. **Booking DP** — saat booking dibuat, stok di-soft-reserve dengan TTL = deadline. DP diverifikasi admin → `DP_PAID`, dikonfirmasi → `CONFIRMED`, diserahkan → `FULFILLED`. Job EXPIRED melepas reservasi dan menulis jurnal refund/hangus.
3. **POS** — `client_txn_id` unik + `idempotency_keys`; lot FIFO di-lock oleh transaksi SQLite; jurnal J1/J3 dibuat dalam transaksi yang sama dengan mutasi stok. Offline → IndexedDB outbox → Background Sync / tombol "Sinkron".
4. **Metode pembayaran** — tiga opsi tersedia di kasir dan booking: **QRIS**, **CASH / COD**, dan **DANA**. CASH/COD dibukukan ke akun Kas (1010); QRIS & DANA ke Bank/E-Wallet (1020). Metode pilihan pelanggan ikut tersimpan di booking dan ditampilkan di struk serta laporan.
5. **Akuntansi** — jurnal bersifat append-only (dicegah lewat konvensi & desain), koreksi lewat reversal. Laporan tidak membaca tabel transaksi untuk angka pendapatan. Kategori buah memakai akun tersendiri: Persediaan (1070), Penjualan (4050), HPP (5030); saldo awal buah ditulis idempoten saat migrasi.

## Struktur kode

```text
src/lib/pricing.ts     fungsi murni: ceil rupiah, DP, FIFO, stok tersedia
src/lib/journal.ts     pembangun jurnal J1–J14 + chart of accounts
src/lib/db.ts          skema SQLite (adaptasi DDL Bab 6), seed, insertJournal, audit
src/lib/services.ts    logika transaksional: katalog, booking, POS, stok, laporan
src/lib/auth.ts        sesi bertanda tangan (HMAC) + RBAC + status unlock
src/lib/roles.ts       definisi peran murni (dipakai client & server)
src/lib/crypto.ts      hash scrypt & verifikasi konstan-waktu
src/lib/config.ts      rahasia dari environment (SESSION_SECRET, OTP_SECRET, ADMIN_SEED_PASSWORD)
src/lib/password.ts    password aplikasi (dari ADMIN_SEED_PASSWORD) + perubahan
src/lib/outbox.ts      antrean POS offline di IndexedDB
src/app/api/**         REST endpoint (validasi Zod + pemeriksaan peran)
src/app/**             halaman App Router
public/sw.js           service worker: cache-first/network-first + sync outbox
tests/**               pengujian unit & integrasi
```

## Hasil verifikasi

```text
npm run typecheck  ✓
npm test           42/42 lulus
npm run build      ✓ (29 route)
Smoke test server:
  / , /katalog, /kasir, /admin, /laporan, /scan/TELUR-A → 200
  /api/reports tanpa password → 401 / tanpa peran → 403 (RBAC bekerja)
  password salah → 401, password dari ADMIN_SEED_PASSWORD → unlock berhasil
  POS 1,5 kg @42.000 → total 63.000; replay → transaksi tetap 1
  Booking DP 30% → DP_PAID → CONFIRMED → FULFILLED
  Neraca selisih = 0 setelah transaksi & booking
```

## Batasan yang disengaja (untuk dicatat sebelum produksi)

| Topik | Kondisi saat ini | Catatan produksi |
| --- | --- | --- |
| Database | SQLite (`better-sqlite3`) karena Docker/PostgreSQL tidak tersedia di mesin ini | Skema sengaja mengikuti Bab 6. Untuk PostgreSQL: ganti tipe `TEXT`→`uuid/timestamptz/numeric`, aktifkan enum & trigger immutability; gunakan `SELECT ... FOR UPDATE` di `createSalesTransaction` |
| Autentikasi | Cookie HMAC + password aplikasi dari `ADMIN_SEED_PASSWORD` (bisa diubah di aplikasi); pembeli Gmail sudah memakai OTP email | Gmail masih verifikasi kode, bukan OAuth Google; produksi: JWT access 15 mnt, refresh rotation, rate limit SMTP, dan 2FA admin sesuai §2.4 |
| Payment gateway | Verifikasi manual + `gateway_ref` (simulasi) | Pasang webhook Midtrans dengan verifikasi signature & job rekonsiliasi |
| Printer | Struk tampil di browser + `window.print()` | Tambah WebUSB/Web Serial untuk printer thermal 58/80 mm |
| Background Sync | Aktif di Chrome; fallback tombol manual di Safari | Sesuai temuan G-12 di analisis |
| WebSocket stok | Belum ada; halaman mengambil data dari server saat diminta | Tambah WS/SSE + polling 30 detik sesuai §2.3 |
| Deployment | Belum ada link publik; validasi dilakukan di `http://localhost:3000` | Tambahkan URL deploy aktif di README utama bila dosen mewajibkan; SQLite perlu storage persisten/PostgreSQL untuk serverless |

## Lanjutan berikutnya

Lihat `../dokumen-lanjutan/03-bab-7-roadmap-dan-non-fungsional.md` fase 3–5 dan `04-rencana-uji-coba.md` untuk mengeksekusi uji coba penuh (E2E Playwright, k6, Lighthouse, security, UAT 5 persona).

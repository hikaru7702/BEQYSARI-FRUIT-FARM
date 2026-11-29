# BEQYSARI FRUIT FARM — Website Terpadu PWA

**Repo GitHub:** https://github.com/hikaru7702/BEQYSARI-FRUIT-FARM.git  
**Tugas:** UTS Individu — Pemrograman Website  
**Stack:** Next.js 15 (App Router), TypeScript, Tailwind CSS 4, SQLite (`better-sqlite3`), PWA.

Website katalog, pemesanan dengan DP, kasir/POS offline-first, manajemen stok FIFO, dan jurnal/laporan akuntansi otomatis untuk **Telur, Daging, dan Buah-buahan**.

---

## Menjalankan

```bash
cd website
npm install
cp .env.example .env.local   # wajib: isi SESSION_SECRET, OTP_SECRET, ADMIN_SEED_PASSWORD; SMTP opsional
npm run dev                  # http://localhost:3000
```

Mode produksi:

```bash
npm run build
npm start -- --port 3000
```

Perintah lain:

```bash
npm run typecheck   # TypeScript
npm test            # 38 test: pricing, FIFO, jurnal, migrasi, booking, OTP, RBAC
```

Database SQLite dibuat dan di-seed otomatis di `website/data/blueprint.db` saat pertama kali dijalankan.

---

## Fitur utama

| Modul | Fungsi |
| --- | --- |
| Katalog | 8 produk (Telur, Daging, Buah-buahan), filter kategori, harga eceran/grosir, ilustrasi SVG per produk |
| Detail & Booking | Form pemesanan wajib login, DP 30%/50%/70%, reservasi stok dengan TTL, status `DP_PAID → CONFIRMED → FULFILLED` |
| Login pelanggan | Akun website (password scrypt) atau Gmail dengan **OTP 6 digit via SMTP**; mode demo menampilkan kode di toast bila SMTP kosong |
| Riwayat | Daftar booking & transaksi milik akun yang login; endpoint menolak 401 bila belum login |
| Kasir/POS | Shift, keranjang, QRIS/CASH/DANA, struk, antrean offline via IndexedDB + Background Sync |
| Admin | CRUD produk (tambah/edit/hapus lunak), QR code, mutasi stok + jurnal, verifikasi booking, aturan DP |
| Laporan | Penjualan per metode bayar, Laba Rugi, Neraca, Neraca Saldo, Jurnal Umum |
| PWA | Manifest, service worker, ikon 192/512/maskable, halaman offline |

**Password demo aplikasi:** diambil dari `ADMIN_SEED_PASSWORD` di `.env.local` (contoh pada `.env.example`: `ADMIN123`) untuk peran Kasir/Admin/Manajer/Akuntan. Rahasia sesi/OTP juga wajib diisi lewat environment — tidak ada credential hardcoded di kode.  
**QR contoh:** `TELUR-KUB`, `TELUR-ENTOK`, `DAGING-KUB`, `DAGING-ENTOK`.

---

## Screenshot

| Tampilan | | Tampilan | |
| --- | --- | --- | --- |
| **Beranda** | ![Beranda](website/docs/screenshots/01-beranda.png) | **Katalog** | ![Katalog](website/docs/screenshots/02-katalog.png) |
| **Kasir / POS** | ![Kasir](website/docs/screenshots/03-kasir.png) | **Admin — Stok & Mutasi** | ![Admin Stok](website/docs/screenshots/04-admin-stok.png) |
| **Laporan** | ![Laporan](website/docs/screenshots/05-laporan.png) | **Login Gmail + OTP** | ![OTP](website/docs/screenshots/06-login-gmail-otp.png) |
| **Riwayat pelanggan** | ![Riwayat](website/docs/screenshots/07-riwayat.png) | **Admin — CRUD Produk** | ![CRUD Produk](website/docs/screenshots/08-admin-crud.png) |

---

## Struktur singkat

```text
dokumen-lanjutan/      blueprint, skema data, roadmap, rencana uji
website/
  src/app/             halaman & REST endpoint (App Router)
  src/components/      komponen client (kasir, admin, booking, login, dll.)
  src/lib/             DB, jurnal, pricing, auth, OTP, services
  public/              manifest, service worker, ikon PWA
  tests/               pengujian unit & integrasi
  docs/screenshots/    screenshot untuk README
```

Dokumentasi lengkap ada di [`website/README.md`](website/README.md) dan [`dokumen-lanjutan/README.md`](dokumen-lanjutan/README.md).

---

## Verifikasi

```text
npm run typecheck  ✓
npm test           42/42 lulus
npm run build      ✓ (29 route)
Smoke test: / , /katalog, /kasir, /admin, /laporan, /riwayat, /scan/TELUR-KUB → 200
OTP Gmail demo: kirim kode → verifikasi → cookie bp_customer → sesi tersimpan
Jurnal: saldo = 0 setelah transaksi & booking
```

---

## Deployment

Belum ada link deployment publik yang diaktifkan; aplikasi divalidasi berjalan di **http://localhost:3000**.  
Jika dosen mewajibkan link deploy aktif, tambahkan URL deployment di bagian ini setelah proses deploy selesai.

> Catatan: aplikasi memakai SQLite berbasis file. Untuk deploy serverless, perlu penyimpanan persisten atau migrasi ke PostgreSQL seperti yang tercantum di roadmap `dokumen-lanjutan/03-bab-7-roadmap-dan-non-fungsional.md`.

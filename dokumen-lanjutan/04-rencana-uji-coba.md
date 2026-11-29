# 4. Rencana Uji Coba — Website Terpadu PWA Telur & Daging Ayam

Dokumen ini adalah tahap akhir dari rangkaian lanjutan blueprint (lihat `README.md`). Mengacu pada Bab 7 fase 5 dan Bab 6 (skema & jurnal).

## 4.1 Tujuan & ruang lingkup uji

**Tujuan:** membuktikan bahwa sistem memenuhi aturan bisnis blueprint sebelum dipakai usaha: stok tidak bocor, transaksi offline tidak dobel, DP booking terkendali, dan angka keuangan bisa dipertanggungjawabkan.

**In-scope uji:** katalog & QR, POS online/offline, shift kasir, stok/lot/FIFO/susut/opname, booking + DP + TTL, payment webhook & verifikasi manual, accounting engine & laporan, RBAC, PWA, performa, keamanan, UAT 5 persona.

**Out-of-scope uji:** native app, ERP, logistik pihak ketiga, payroll (sesuai §1.2 blueprint).

## 4.2 Lingkungan & data uji

| Lingkungan | Komponen |
| --- | --- |
| `test` | Docker Compose: PostgreSQL 16, Redis, MinIO, NestJS API, Next.js PWA, Mailpit (email), worker BullMQ |
| `staging` | Mirror produksi di VPS, data **disamarkan** (nama & nomor pelanggan fake) |
| Tools | Jest/Vitest (unit), Testcontainers + Supertest (integrasi), Playwright (E2E), k6 (beban), Lighthouse (PWA), OWASP ZAP ringan (keamanan) |

**Seed data uji:**
- Produk: Telur Ayam Kampung KUB/kg, Telur Entok Manila Putih/butir, Daging Ayam Kampung KUB/kg, Daging Entok Manila Putih/kg (plus 4 produk Buah-buahan).
- Lot: `TLR-KUB-001` kg @ 18.000; `TLR-ENTOK-001` butir @ 2.000; `DAG-KUB-001` kg @ 31.000; `DAG-ENTOK-001` kg @ 50.000.
- Harga Telur Ayam Kampung KUB: PUBLIC/POS 42.000/kg, WHOLESALE 38.000/kg; Telur Entok: 3.500/butir dan 3.000/butir grosir; Daging KUB 65.000/kg (grosir 58.000); Daging Entok 55.000/kg (grosir 48.000).
- User: 1 per role (`PUBLIC`, `CASHIER`, `ADMIN`, `MANAGER`, `ACCOUNTANT`).
- Rule DP: `FIXED_AMOUNT 100.000`, `PERCENTAGE 30%`, `FULL_PAYMENT_REQUIRED`, deadline 24 jam.
- COA: 20 akun sesuai Bab 6 §6.3.

## 4.3 Level pengujian & traceability

| Modul blueprint | Unit | Integrasi | E2E | PWA/Offline | Perf | Security | UAT |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4.1 Katalog & harga | U-01 | I-01 | E-01, E-02 | P-01 | F-01 | S-02 | A-01 |
| 4.2 Scan QR/barcode | — | I-02 | E-03 | P-02 | — | S-02 | A-01 |
| 4.3 POS kasir | U-02, U-03 | I-03, I-04, I-05 | E-04, E-05 | P-03, P-04 | F-02 | S-01, S-03 | A-02 |
| 4.4 Booking & DP | U-04 | I-06, I-07, I-08 | E-06, E-07 | P-05 | — | S-03 | A-03 |
| 4.5 Stok & lot | U-05 | I-09, I-10 | E-08, E-09 | — | F-02 | S-03 | A-04 |
| 4.6 Jurnal & laporan | U-06, U-07 | I-11, I-12, I-13 | E-10, E-11 | — | F-03 | S-03 | A-05 |
| 2.4 Keamanan & RBAC | — | I-14 | E-12 | — | — | S-01..S-04 | A-06 |
| 2.2 Offline-first | — | I-15 | E-13 | P-01..P-05 | F-04 | — | A-02 |

## 4.4 Uji unit

| ID | Kasus | Given | When | Then (expected) |
| --- | --- | --- | --- | --- |
| U-01 | Harga per kanal | Varian Telur A, PUBLIC 22.000, WHOLESALE 20.000 | `getPrice(variant, 'PUBLIC')` | 22.000; di luar `effective_from/to` → fallback `base_price` |
| U-02 | Hitung berat & pembulatan | Berat 2,5 kg @ 22.000 | `calcLineTotal` | 55.000 (ceil ke rupiah), disimpan di `line_total` |
| U-03 | Diskon | Subtotal 100.000, diskon 7.500 | `calcTotal` | 92.500; `total = subtotal - discount` (− check DB) |
| U-04 | Tiga mode DP | total 1.000.000 | hitung DP FIXED 100.000 / PERCENTAGE 30% / FULL | 100.000 / 300.000 / 1.000.000 |
| U-05 | FIFO HPP | Lot A (older) 3 kg @20k, Lot B 5 kg @25k | ambil 4 kg | 3×20.000 + 1×25.000 = 85.000; sisa Lot B 4 kg |
| U-06 | Keseimbangan jurnal | 2 baris debit/kredit beda | `assertJournalBalanced` | throw `Jurnal tidak balance (selisih …)` |
| U-07 | Reversal | Entry asal Dr Kas 55k / Cr Penjualan 55k | `reverse(entry)` | Entry baru dengan debit/kredit terbalik, `reversal_of` = entry asal, saldo neto 0 |

## 4.5 Uji integrasi (API + DB nyata)

| ID | Kasus | Langkah | Expected |
| --- | --- | --- | --- |
| I-01 | Katalog network-first | GET `/catalog?channel=PUBLIC` dengan stok 0 | 200, `public_status = 'HABIS'`, produk tetap tampil, tidak ada angka presisi stok |
| I-02 | QR invalid & tracking | GET `/scan/CODE-TIDAK-ADA`, lalu scan kode valid | 404 + fallback manual; scan valid menambah `qr_scans` & `scan_count` +1 |
| I-03 | POS sukses & jurnal | POST `/pos/transactions` tunai 2,5 kg @21.500 | 201; 1 sales txn, 1 sales_line, stok 10→7,5, `stock_movements OUT_SALE`, jurnal J1+J3 balance |
| I-04 | **Idempotensi (kritis)** | POST sama dengan `client_txn_id = TX-UJI-001` dua kali (putus koneksi setelah commit) | Pertama 201, kedua 200 dengan respons identik; **1** transaksi, **1** set jurnal, stok berkurang **sekali** |
| I-05 | **Konkurensi stok (kritis)** | Sisa stok 1,000 kg; dua request paralel masing-masing 0,600 kg | Satu 201, satu 409 `INSUFFICIENT_STOCK`; stok akhir 0,400; tidak ada `qty_on_hand < 0` |
| I-06 | Buat booking + reservasi | POST `/bookings` 5 kg, mode PERCENTAGE 30%, deadline +24 jam | 201 `PENDING_PAYMENT`, `stock_reservations ACTIVE` 5 kg, `available` turun 5, belum ada jurnal |
| I-07 | Webhook DP duplikat | Kirim webhook Midtrans dengan `gateway_ref` sama 2× + signature valid | Pertama DP `PAID` + jurnal J8 sekali; kedua 200 tanpa efek; `payments` tetap 1 baris |
| I-08 | Webhook signature invalid | Kirim webhook dengan signature salah | 401, tidak ada perubahan `payments`/`bookings` |
| I-09 | Susut/pecah | POST mutasi `OUT_SHRINK` reason `PECAH` 0,5 kg | Stok turun, jurnal J5 Dr 6010 / Cr 1040, bukan ke penjualan |
| I-10 | Opname kurang & lebih | Opname selisih −0,3 kg lalu +0,2 kg | J6 lalu J7; keduanya balance; `reason_code = OPNAME` |
| I-11 | Jurnal immutable | UPDATE/DELETE baris `journal_lines` via DB user biasa | Error trigger `Jurnal bersifat immutable…` |
| I-12 | Period lock | Tutup periode `2026-11`, lalu posting transaksi tanggal itu | 409 `PERIOD_CLOSED`, tidak ada jurnal baru |
| I-13 | Rekonsiliasi laporan | Seed 3 transaksi + 2 booking FULFILLED, ambil Laba Rugi & Neraca | Pendapatan = Σ jurnal REVENUE − CONTRA; saldo `2020` = Σ DP booking belum FULFILLED; selisih 0 |
| I-14 | RBAC matrix | Kasir GET `/reports/ledger`; Akuntan POST `/pos/transactions`; Publik GET `/admin/products` | 403 / 403 / 401 atau 403 sesuai aturan; tidak ada data bocor |
| I-15 | Replay outbox | Simulasikan POST outbox dengan `client_txn_id` sama setelah server restart | Masih idempotent (idempotency key tersimpan di DB, bukan memory) |

## 4.6 Uji end-to-end (Playwright, browser nyata)

| ID | Skenario | Expected |
| --- | --- | --- |
| E-01 | Pembeli buka katalog, filter "Telur" / "Daging" / "Buah-buahan", lihat status "Tersedia/Terbatas/Habis" | Filter benar, tidak ada angka stok presisi, ada label "terakhir diperbarui" |
| E-02 | Buka detail produk → tombol "Pesan Sekarang" | Masuk form booking dengan harga channel PUBLIC |
| E-03 | Scan QR produk via kamera (atau fallback input kode) | Halaman produk terfilter; `qr_scans` bertambah |
| E-04 | Kasir login → buka shift modal 200.000 → transaksi 2,5 kg tunai → cetak struk | Struk 58 mm berisi total 105.000 (2,5 × 42.000), tanggal, kasir, `client_txn_id`; shift OPEN |
| E-05 | Kasir tutup shift | Rekap kas = opening + tunai − void; status CLOSED; tidak bisa transaksi sebelum buka shift |
| E-06 | Booking DP persen: isi form → bayar QRIS (simulasi gateway) → verifikasi → konfirmasi admin | Status `PENDING_PAYMENT → DP_PAID → CONFIRMED`; DP 300.000; reservasi tetap aktif |
| E-07 | Booking melewati deadline tanpa bayar | Job expire → `EXPIRED`, reservasi `RELEASED`, stok kembali, tidak ada jurnal DP |
| E-08 | Admin terima stok lot baru + catat susut | Lot baru muncul, FIFO tetap benar, jurnal J4 & J5 ada |
| E-09 | Opname periodik dengan penyesuaian | Stok sesuai hasil opname, jurnal J6/J7, audit log tercatat |
| E-10 | Manajer buka dashboard & Laba Rugi | Angka penjualan == jurnal; stok kritis & booking aktif tampil |
| E-11 | Akuntan buku besar & jurnal umum, lalu tutup buku | Saldo berjalan benar; periode terkunci; koreksi hanya lewat reversal |
| E-12 | Eskalasi hak akses via manipulasi JWT/role di localStorage | Ditolak server; audit log mencatat percobaan |
| E-13 | Uji alur offline penuh (lihat P-03/P-04) | Transaksi offline tersimpan & tersinkron tanpa duplikasi |

## 4.7 Uji PWA & offline (khusus, sesuai §2.2 blueprint)

| ID | Skenario | Expected |
| --- | --- | --- |
| P-01 | Muat app shell pertama kali, lalu matikan internet & reload | Halaman tetap tampil (cache-first, versi hash) |
| P-02 | Scan QR saat offline | Fallback input manual muncul dengan pesan jelas; tidak crash |
| P-03 | Airplane mode → kasir input transaksi → simpan | Status `PENDING_SYNC` di IndexedDB (Dexie), struk sementara ditampilkan, **stok server belum berubah** |
| P-04 | Nyalakan internet → background sync / tombol "Kirim Ulang Sekarang" | Status `SYNCED`, stok server berkurang sekali, jurnal terbentuk,retry gagal memakai backoff eksponensial |
| P-05 | Booking form saat offline | Ditolak/dinonaktifkan (network only) dengan pesan "perlu koneksi untuk validasi server" |
| P-06 | Strategi cache | Foto stale-while-revalidate 7 hari; katalog network-first fallback 5 menit; stok network-only |
| P-07 | Browser matrix | Chrome Android, Safari iOS, Edge desktop: P-01/P-03/P-04 lolos (Safari memakai retry manual) |

## 4.8 Uji performa & beban

| ID | Skenario | Target |
| --- | --- | --- |
| F-01 | 100 request katalog/detik selama 5 menit (cache hangat) | p95 < 300 ms, error < 1% |
| F-02 | 50 kasir paralel submit transaksi (k6) | p95 < 500 ms, 0 stok negatif, 0 duplikat |
| F-03 | Laporan Laba Rugi 10.000 jurnal | < 2 detik dengan index `journal_entries_period_idx` |
| F-04 | Outbox 500 transaksi offline tersinkron | Semua `SYNCED` dalam ≤ 2 menit, urutan retry tidak menimpa data |

## 4.9 Uji keamanan

| ID | Kasus | Expected |
| --- | --- | --- |
| S-01 | Access token kedaluwarsa (15 mnt) → pakai refresh; refresh dipakai dua kali | Refresh rotation: pemakaian kedua ditolak & session dicabut |
| S-02 | Input `<script>alert(1)</script>` pada nama produk & catatan booking | Tereksekusi sebagai teks (escape); CSP aktif; tidak ada XSS |
| S-03 | SQLi pada parameter filter & ID booking | 400/404, tidak ada dump data; query memakai parameter binding |
| S-04 | Webhook tanpa/ salah signature; CSRF pada endpoint admin; OTP pembeli brute force | 401 / 403 / rate limit 429; audit log tercatat |
| S-05 | Login Gmail: kode salah 5×, kode kedaluwarsa, kode dipakai ulang, minta kode baru | `INVALID_OTP` 400, `OTP_EXPIRED` 400, `OTP_USED` 409, kode lama ditolak; sesi hanya dibuat setelah verifikasi benar |
| S-06 | SMTP belum dikonfigurasi saat klik **Lanjut dengan Gmail** | Toast mode demo menampilkan kode 6 digit; verifikasi tetap bisa diselesaikan di localhost |

## 4.10 UAT (5 persona)

| ID | Persona | Skrip singkat | Kriteria diterima |
| --- | --- | --- | --- |
| A-01 | Pembeli/Publik | Buka katalog dari HP, scan QR di kemasan, buat booking DP 30% | Mudah dipahami, status jelas, bisa bayar & melihat konfirmasi |
| A-02 | Kasir | Buka shift, jual 3 transaksi (tunai + QRIS + offline), tutup shift | Struk benar, rekap kas cocok, tidak perlu login ulang saat sinyal putus |
| A-03 | Admin | Tambah produk & lot, atur aturan booking, verifikasi bukti DP, konfirmasi booking | Form valid, error pesan jelas, verifikasi bisa dibatalkan dengan audit |
| A-04 | Manajer/Owner | Lihat dashboard, setujui void/refund, cek stok kritis | Angka dashboard dipercaya, approval berfungsi, void tercatat |
| A-05 | Akuntan | Cek jurnal otomatis, buku besar, Laba Rugi, Neraca, Arus Kas, tutup buku | Semua laporan balance & cocok dengan transaksi; koreksi via reversal |
| A-06 | Semua | Coba akses di luar role masing-masing | Ditolak, tidak ada kebocoran data |

## 4.11 Manajemen defect & kriteria keluar

**Severity:**

| Level | Definisi | Contoh |
| --- | --- | --- |
| Blocker | Sistem tidak bisa dipakai | POS gagal submit, DB migrasi gagal |
| Critical | Kehilangan uang/stok atau data keuangan salah | Stok dobel saat retry, jurnal tidak balance |
| Major | Fitur utama salah tapi ada workaround | Struk tidak cetak otomatis, fallback print berhasil |
| Minor | Gangguan tampilan/teks | Label terpotong di HP kecil |

**Kriteria keluar (sama dengan Bab 7 §7.5):**
1. 0 Blocker, 0 Critical.
2. 100% test case kritis lolos: I-03, I-04, I-05, I-06, I-07, I-11, I-13, P-03, P-04.
3. ≥ 95% skrip UAT diterima.
4. Rekonsiliasi laporan vs jurnal selisih 0.
5. Target performa & PWA terpenuhi.
6. Backup/restore drill berhasil ≤ 4 jam.
7. Laporan uji coba ditandatangani Manajer/Owner dan Akuntan.

## 4.12 Format laporan hasil uji

Untuk setiap test case dicatat: `ID | Tanggal | Environment | Tester | Status (PASS/FAIL/BLOCKED) | Severity | Bukti (screenshot/log) | Link issue`. Ringkasan akhir memuat: total case, pass rate per level, daftar defect open, hasil UAT per persona, hasil load test, hasil restore drill, dan rekomendasi go/no-go.

**Keputusan akhir:** `GO` jika seluruh kriteria keluar terpenuhi; jika tidak, `NO-GO` dan jadwalkan satu siklus perbaikan + regresi sebelum produksi.

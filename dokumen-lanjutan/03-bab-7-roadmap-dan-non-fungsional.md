# 7. Roadmap Implementasi & Pertimbangan Non-Fungsional (Lanjutan)

Melengkapi Bab 7 pada blueprint asli yang tidak terdapat di PDF. Roadmap ini berujung di **Fase 5: Uji Coba**, sesuai permintaan.

## 7.1 Prinsip pemotongan scope

MVP bukan "semua modul jadi setengah", melainkan **modul utama yang benar-benar selesai lebih dulu**:

- **MVP = Fase 1 + Fase 2** → katalog bisa dilihat, kasir bisa transaksi online/offline, stok & HPP benar.
- **Fase 3** membuka kanal pemesanan digital (DP) — nilai bisnis kedua.
- **Fase 4** mengunci keuangan & laporan.
- **Fase 5** mengubah semua itu menjadi sistem yang bisa diuji, diukur, dan dijalankan.

Setiap fase harus memiliki **Definition of Done** dan lulus uji regresi fase sebelumnya sebelum lanjut.

## 7.2 Roadmap

| Fase | Nama | Estimasi | Deliverable | Kunci sukses |
| --- | --- | --- | --- | --- |
| **0** | Fondasi & Kontrak | 1–2 minggu | Repo monorepo, Docker Compose (`postgres`, `redis`, `minio`, `api`, `web`), OpenAPI 3, DDL Bab 6 + seed COA, JWT + refresh rotation, RBAC matrix, CI build & lint, tabel `app_settings` | `docker compose up` langsung jalan; migrasi bisa di-rollback; 5 role RBAC teruji |
| **1** | Katalog & QR | 1–2 minggu | PWA app shell + Workbox, halaman katalog/filter/detail, stok kualitatif dari `v_stock_availability`, `price_lists`, admin CRUD produk/varian, generate QR & scan (fallback input manual), tracking `qr_scans` | Lighthouse PWA ≥ 90; katalog tetap terbaca offline |
| **2** | POS + Inventory (MVP) | 2–3 minggu | Buka/tutup shift, checkout berat/kuantitas, harga per kanal, diskon, `client_txn_id` + `idempotency_keys`, row-lock stok & FIFO HPP, struk 58/80 mm, mutasi stok, susut, opname, **outbox IndexedDB + background sync + tombol retry manual** | 2 kasir paralel tidak bisa bikin stok minus; retry sync tidak dobel transaksi |
| **3** | Booking + Pembayaran | 2–3 minggu | Form booking, `booking_rules` 3 mode DP, soft-reserve TTL, status machine Bab 6, Midtrans QRIS/VA + webhook signature + idempotensi, verifikasi bukti manual, job `EXPIRED`/release, notif WA/email | DP tidak bisa tercatat dua kali; TTL melepas stok tepat waktu |
| **4** | Accounting & Dashboard | 2 minggu | Accounting Engine (J1–J14), reversal, period lock, Laba Rugi, Neraca, Arus Kas, Buku Besar, Jurnal Umum, dashboard manajer + admin, rekonsiliasi harian | **100% angka laporan == jurnal**; jurnal immutable |
| **5** | Uji Coba & Hardening | 1–2 minggu | Eksekusi `04-rencana-uji-coba.md`, UAT 5 persona, load test, security check, backup/restore drill, monitoring, runbook, deployment ke VPS | Kriteria keluar uji coba terpenuhi (lihat §7.5) |

Estimasi total: **9–12 minggu** untuk satu tim kecil (1 backend, 1 frontend, 0.5 QA/akuntan).

### 7.2.1 Detail fase

#### Fase 0 — Fondasi & Kontrak
- Inisialisasi NestJS + Next.js (TypeScript end-to-end), Tailwind + shadcn/ui, TanStack Query + Zustand.
- Terapkan seluruh DDL Bab 6, seed 20 akun COA, seed 5 user role untuk testing.
- OpenAPI 3 sebagai kontrak; generate tipe TS dari skema.
- Middleware: JWT access 15 mnt, refresh 7 hari dengan rotation, rate limit Nginx, CSP, HSTS.
- CI GitHub Actions: `lint → typecheck → unit test → build image`.
- **DoD:** migrasi idempoten, semua test unit lulus, matrix RBAC lolos.

#### Fase 1 — Katalog & QR
- Strategi SW sesuai §2.2: app shell cache-first (hash version), foto stale-while-revalidate 7 hari, katalog network-first fallback cache 5 menit, stok network-only + label "terakhir diperbarui".
- Admin generate QR per produk/gerai/kampanye; `qr_scans` untuk tracking.
- Harga publik diambil dari `price_lists` channel `PUBLIC` yang sedang berlaku.
- **DoD:** katalog tampil saat offline; filter kategori/grade benar; QR invalid → fallback manual.

#### Fase 2 — POS + Inventory (MVP)
- Transaksi: `POST /pos/transactions` dengan header `Idempotency-Key` dan body `client_txn_id`.
- Server: validasi → cek idempotensi → `BEGIN` → lock lot FIFO `SELECT ... FOR UPDATE` → cek `available` → `UPDATE qty_on_hand` + `stock_movements` + `sales_lines` + jurnal J1–J3 → `COMMIT`.
- Outbox: IndexedDB (Dexie) status `PENDING_SYNC` → `SYNCED`; retry eksponensial; tombol kirim ulang untuk Safari.
- Struk: WebUSB/Web Serial dengan fallback `window.print()`.
- Mutasi: penerimaan lot, susut/pecah/mati, opname; `allow_negative_stock` dari `app_settings`.
- **DoD:** concurrency test & idempotensi test lulus; struk angka sama dengan jurnal.

#### Fase 3 — Booking + Pembayaran
- Buat booking → insert `booking_items` + `stock_reservations` aktif dengan `expires_at = deadline`.
- Hitung DP: `FIXED_AMOUNT` → `dp_value`; `PERCENTAGE` → `total × dp_value/100`; `FULL_PAYMENT_REQUIRED` → `total`.
- Payment: gateway (Midtrans) atau upload bukti; webhook terverifikasi signature → `payments.status = PAID` → jurnal J8/J9.
- Worker BullMQ: job `booking-expire` tiap menit → `EXPIRED` + reservasi `RELEASED` + jurnal J12/J13 sesuai policy.
- Notif WA/email saat DP diterima, booking dikonfirmasi, dan expired.
- **DoD:** tidak ada overbooking; webhook duplikat aman; status machine sesuai tabel Bab 6.

#### Fase 4 — Accounting & Dashboard
- Accounting Engine dipanggil **di dalam transaksi yang sama** dengan event bisnis; gagal jurnal = rollback seluruh transaksi.
- Reversal untuk void/refund; `period_locks` menolak jurnal pada periode tertutup.
- Laporan on-demand dengan filter periode; dashboard KPI; rekonsiliasi harian gateway vs `payments`.
- **DoD:** test rekonsiliasi laporan vs jurnal 100% cocok; trigger immutability & balance aktif.

#### Fase 5 — Uji Coba & Hardening
- Jalankan seluruh test case di `04-rencana-uji-coba.md`.
- UAT dengan 5 persona menggunakan data seed realistis (telur grade A/B, ayam karkas/fillet, pesanan hajatan).
- Load test, security checklist, backup restore drill, monitoring alerts, runbook insiden.
- **DoD:** kriteria keluar §7.5 terpenuhi dan hasil uji didokumentasikan.

## 7.3 Pertimbangan non-fungsional (target terukur)

| Kategori | Target | Cara ukur |
| --- | --- | --- |
| **Ketersediaan** | 99,5% per bulan (downtime terjadwal ≤ 2 jam) | Uptime monitor (Prometheus blackbox / Uptime Kuma) |
| **Latensi katalog** | p95 < 300 ms dari CDN/cache | k6 + Chrome DevTools |
| **Latensi checkout POS** | p95 < 500 ms (online), < 100 ms saat simpan ke outbox | k6 + instrumentation API |
| **Konsistensi stok** | 0 transaksi menghasilkan stok negatif; 0 double-sync | Test konkurensi & audit log |
| **Idempotensi** | 100% retry dengan kunci sama menghasilkan satu efek bisnis | Integration test |
| **Keamanan** | TLS 1.3 + HSTS; 0 kritikal pada OWASP ASVS ringan; RBAC bypass = 0 | Security checklist + pentest ringan |
| **Audit** | 100% mutasi stok & keuangan punya `audit_logs` | Query coverage audit |
| **Backup** | Full harian + WAL arsip; retensi 30 hari; offsite S3 | `pgBackRest` + jadwal |
| **Recovery** | RPO ≤ 24 jam, RTO ≤ 4 jam | Uji restore bulanan (wajib di Fase 5) |
| **PWA** | Lighthouse PWA ≥ 90; app shell tersedia offline | Lighthouse + uji airplane mode |
| **Kompatibilitas** | Chrome Android, Safari iOS, Edge desktop | Matriks browser E2E |
| **Observability** | Error rate < 1%; alert jika 5xx > 2% dalam 5 menit | Prometheus + Grafana + Sentry |

### 7.3.1 Catatan implementasi

- **WebSocket vs SSE:** pilih **WebSocket** untuk stok real-time, SSE tidak dipakai di fase awal; fallback polling 30 detik tetap wajib. Indikator "terakhir diperbarui" ditampilkan jika koneksi putus.
- **Background Sync:** Chrome/Android mendukung; Safari iOS tidak → tombol "Kirim Ulang Sekarang" wajib ada dan diuji.
- **Print struk:** WebUSB/Web Serial untuk printer thermal 58/80 mm; fallback `window.print()` dengan CSS `@media print` ukuran 58/80 mm.
- **Enkripsi:** at-rest untuk DB & objek storage; masking nomor pelanggan di UI admin; OTP pembeli; 2FA untuk admin/akuntan.
- **Payment:** verifikasi signature webhook sebelum parse; `gateway_ref` unik; job rekonsiliasi harian menandai selisih untuk ditinjau akuntan.

## 7.4 Risiko & mitigasi

| Risiko | Prob. | Dampak | Mitigasi |
| --- | --- | --- | --- |
| Stok dobel karena reservasi vs POS belum satu mekanisme | Tinggi | Tinggi | Pakai `v_stock_availability` + lock yang sama; uji konkurensi di Fase 2 & 3 |
| Retry offline menghasilkan transaksi ganda | Tinggi | Tinggi | `client_txn_id` UNIQUE + `idempotency_keys` + test replay |
| Jurnal tidak balance karena diskon/PPN/refund | Sedang | Tinggi | Mapping J1–J14 + trigger balance deferrable + test tiap skenario |
| Webhook gateway duplikat/gagal | Sedang | Tinggi | Signature + `gateway_ref` unik + rekonsiliasi harian |
| Safari iOS tidak background sync | Tinggi | Sedang | Retry manual + notifikasi UI + uji khusus Safari |
| Scope membengkak | Tinggi | Sedang | Fase 1–2 sebagai MVP; fitur baru masuk backlog fase 2 (logistik, ERP, payroll) |
| Printer thermal tidak kompatibel | Sedang | Rendah | Fallback print browser + konfigurasi ukuran kertas |
| Bandwidth/VPS kecil | Sedang | Sedang | CDN Cloudflare, kompresi brotli, cache katalog, foto di object storage |

## 7.5 Kriteria keluar tahap uji coba

Uji coba dinyatakan selesai jika **semua** kondisi berikut terpenuhi:

1. **0** bug severity *Blocker* dan **0** *Critical* yang belum diperbaiki.
2. 100% test case kritis (`POS`, `idempotensi`, `stok konkurensi`, `DP`, `jurnal`) lulus.
3. ≥ 95% skrip UAT diterima oleh masing-masing persona.
4. Rekonsiliasi laporan vs jurnal = **100% cocok** untuk seluruh data uji.
5. Tidak ada stok negatif dan tidak ada transaksi dobel pada hasil uji beban.
6. Target latensi p95 terpenuhi (katalog < 300 ms, checkout < 500 ms).
7. Backup berhasil di-restore ke lingkungan uji dalam ≤ 4 jam (RTO).
8. Checklist keamanan tidak memiliki temuan kritikal.
9. Runbook deployment, insiden, dan restore tersedia serta sudah dicoba sekali.
10. Laporan hasil uji coba ditandatangani (digital) oleh Manajer/Owner dan Akuntan.

## 7.6 Out-of-scope (konsisten dengan §1.2)

Aplikasi native, integrasi ERP penuh, logistik pihak ketiga, payroll/HR, dan kredit/piutang tempo masuk fase setelah uji coba. Fase 5 **tidak** menambah fitur baru — hanya pengujian, perbaikan, dan penguatan operasional.

# 1. Analisis Blueprint Teknis & Arsitektur Enterprise

Sumber: `Blueprint Teknis & Arsitektur Enterprise — Website Terpadu PWA Telur & Daging Ayam.pdf` (v1.0, internal technical blueprint, 11 halaman).

## 1.1 Gambaran umum

Blueprint merancang **satu aplikasi web terpadu berbasis PWA** untuk usaha keluarga penjualan telur & daging ayam, dengan tiga kanal dalam satu basis kode dan satu sumber data:

1. **Kanal Pembeli** — katalog, stok kualitatif, scan QR/barcode, booking + DP.
2. **Kanal Kasir (POS)** — buka/tutup shift, transaksi berat/kuantitas, multi-metode bayar, struk, offline outbox.
3. **Kanal Admin/Manajer/Akuntan** — produk & stok/lot, aturan booking, verifikasi pembayaran, dashboard, jurnal & laporan keuangan.

Struktur dokumen: 7 bab sesuai daftar isi, tetapi **isi hanya sampai Bab 5** (UML). Bab 6 hanya berupa judul di halaman 11; Bab 7 tidak ada.

## 1.2 Kekuatan blueprint

| No | Kekuatan | Mengapa penting |
| --- | --- | --- |
| 1 | **Modular Monolith + API-first** | Biaya operasional rendah untuk usaha keluarga, tetapi tetap bisa dipecah ke microservices jika skala tumbuh. Keputusan arsitektur sudah realistis. |
| 2 | **Single source of truth untuk stok & keuangan** | Semua mutasi stok lewat Inventory Service; semua angka laporan bersumber dari jurnal. Mengurangi duplikasi data dan selisih kas. |
| 3 | **Offline-first yang konkret** | App shell cache-first, katalog network-first, POS lewat IndexedDB outbox + `client_txn_id` + retry eksponensial. Ini kebutuhan nyata di gerai/pasar dengan sinyal lemah. |
| 4 | **Server-authoritative stock** | Stok tidak dikurangi di client; ada `SELECT ... FOR UPDATE`, idempotency check, dan aturan stok tidak boleh minus. Ini mencegah race condition dan double-spend. |
| 5 | **Model bisnis ayam/telur yang tepat** | Harga per kg × berat aktual 3 digit, lot + HPP + FIFO, BOM konversi ayam utuh → karkas/fillet/potongan, susut/pecah/mati dicatat sebagai beban. Ini detail domain yang sering terlewat. |
| 6 | **Booking DP untuk pesanan hajatan** | Mode DP tetap / persen / wajib lunas, deadline, soft-reserve dengan TTL, auto-expire — sesuai pola pesanan partai besar. |
| 7 | **Double-entry accounting otomatis** | Setiap transaksi menghasilkan jurnal immutable; koreksi lewat reversal; tutup buku mengunci periode. Fondasi laporan yang bisa diaudit. |
| 8 | **RBAC + audit log** | Peran publik, kasir, admin, manajer, akuntan sudah dipetakan ke modul; mutasi stok/keuangan tercatat append-only. |
| 9 | **UML cukup lengkap** | Use case, activity, sequence (POS), class, dan deployment diagram sudah ada dalam notasi Mermaid. |

## 1.3 Kesenjangan dan temuan

Prioritas: **P0** = harus diperbaiki sebelum implementasi, **P1** = sebelum uji coba, **P2** = hardening.

| ID | Prio | Temuan | Dampak | Rekomendasi |
| --- | --- | --- | --- | --- |
| G-01 | P0 | **Bab 6 dan 7 kosong.** Daftar isi menjanjikan skema data, jurnal, roadmap, dan non-fungsional, tetapi PDF berhenti di judul Bab 6. | Tidak ada DDL, chart of accounts, mapping jurnal, ataupun kriteria penerimaan. Implementasi akan berbeda-beda tiap developer. | Lengkapi dengan `02-bab-6-skema-data-dan-jurnal.md` dan `03-bab-7-roadmap-dan-non-fungsional.md`. |
| G-02 | P0 | **Entitas penting belum ada di class diagram.** Tidak ada `User/Customer`, `CashierShift`, `QRCode`/`QRScan`, `PriceList`, `StockReservation`, `BookingItem`, `Supplier/Purchase`, `AuditLog`, `IdempotencyKey`, `PeriodLock`. | Modul 4.2 (QR), 4.3 (shift kas), 4.4 (soft-reserve), dan 4.7 (purchase) tidak bisa diimplementasikan dari diagram. | Tambahkan entitas tersebut; lihat DDL di dokumen Bab 6. |
| G-03 | P0 | **Jurnal otomatis tidak didefinisikan.** Tujuh integrasi di §4.7 disebut, tetapi tidak ada kode akun, debit/kredit, atau aturan reversal. | Laporan Laba Rugi/Neraca/Arus Kas tidak bisa diverifikasi; akuntan tidak punya acuan. | Tetapkan chart of accounts + 9 skenario jurnal (lihat Bab 6). |
| G-04 | P0 | **Alur & status booking inkonsisten.** §4.4: `PENDING_PAYMENT → DP_PAID/PAID → CONFIRMED → FULFILLED/EXPIRED/CANCELLED`, soft-reserve dengan TTL. Diagram activity (§5.2): verifikasi gagal langsung `EXPIRED`, soft-reserve **setelah** pembayaran. | Stok bisa dijual double saat menunggu DP; status tidak punya makna tunggal; job expiry tidak jelas kapan melepas stok. | Soft-reserve dilakukan **saat booking dibuat** (TTL ≤ deadline), DP diverifikasi terpisah (webhook vs manual), gagal bayar → `CANCELLED`, TTL habis → `EXPIRED`. Perbaiki diagram. |
| G-05 | P0 | **`client_txn_id` belum punya kontrak idempotensi.** Disebut di §2.2, §4.3, §5.3, tetapi tidak ada unique constraint, hash request, atau respons replay. | Retry outbox bisa membuat transaksi ganda jika server sudah commit tapi respons hilang. | Tabel `idempotency_keys` + `UNIQUE(client_txn_id)`; kembalikan respons tersimpan untuk retry yang sama, `409` jika hash berbeda. |
| G-06 | P0 | **Stok fisik vs stok tersedia belum dipisah.** `InventoryLot.qty_on_hand` dipakai untuk semua kebutuhan, sementara booking melakukan soft-reserve. | POS bisa menjual stok yang sedang di-reserve booking; overbooking saat hajatan. | Definisikan `available = on_hand - reserved_aktif`. POS dan booking harus memakai satu mekanisme reservasi/kunci yang sama. |
| G-07 | P1 | **Diagram use case tidak valid.** §5.1 memakai `flowchart LR` dengan relasi `-.include.->` (bukan `usecaseDiagram` / `..include..`). | Tidak render sebagai use case; relasi `include` hanya tampil sebagai label panah. | Ubah ke `usecaseDiagram` dengan `..include..` atau sebut sebagai flowchart alur aktor jika memang disengaja. |
| G-08 | P1 | **Harga per kanal disebut tapi tidak dimodelkan.** §4.1 menyebut `price_list` publik vs grosir; class diagram tidak memuatnya. | Tidak ada cara menyimpan harga bertingkat/berlaku per periode. | Tambah `price_lists (variant_id, channel, price, effective_from, effective_to)`. |
| G-09 | P1 | **Aturan pembulatan ambigu.** §4.3: "pembulatan rupiah ke atas" tetapi satuan uang tidak didefinisikan; berat 3 digit. | Selisih sen/Rupiah antara kasir, struk, dan jurnal. | Kunci: berat `numeric(18,3)`, uang `numeric(18,2)`, aturan `ceil(berat × harga)` ke rupiah terdekat (bukan ke ribuan) dan simpan nilai hasil hitung di `sales_lines`. |
| G-10 | P1 | **Belum ada perlakuan pajak, diskon, void/refund di level jurnal.** §4.3 hanya menyebut diskon tervalidasi server dan void/refund butuh approval. | Jurnal tidak balance jika diskon/PPN/refund tidak dipetakan. | Tambah akun kontra pendapatan `Potongan Penjualan`, `PPN Keluaran`, dan jurnal reversal untuk void/refund. |
| G-11 | P1 | **Webhook pembayaran belum detail.** §2.4/§3.4 menyebut verifikasi signature dan rekonsiliasi, tetapi tidak ada idempotency webhook, urutan verifikasi, atau penanganan duplicated callback. | DP bisa terhitung dua kali atau status booking tidak sinkron dengan gateway. | Simpan `gateway_ref` unik, verifikasi signature sebelum parse, job rekonsiliasi harian, `payment.status` idempotent. |
| G-12 | P1 | **Keterbatasan browser tidak disebut.** Background Sync tidak didukung Safari iOS; WebUSB/Web Serial tidak universal. | Kasir iPhone tidak bisa sinkron otomatis/print thermal langsung. | Sediakan tombol "Kirim Ulang Sekarang" saat online dan fallback `window.print()`; uji di Chrome Android + Safari iOS. |
| G-13 | P2 | **Observability & backup baru berupa daftar nama tools.** Tidak ada target RTO/RPO, retensi log, runbook restore, atau konfigurasi CI. | Tidak bisa diukur keberhasilannya. | Lihat target NFR & roadmap fase 5 di dokumen Bab 7. |
| G-14 | P2 | **Scope sangat luas untuk MVP.** 7 modul + accounting + PWA offline + payment gateway. | Risiko proyek usaha keluarga tidak selesai. | Potong menjadi 6 fase dengan fase 1–2 sebagai MVP yang bisa diuji lebih awal. |

## 1.4 Koreksi spesifik pada diagram

**Use case (§5.1)** — ganti `flowchart LR` menjadi:

```mermaid
usecaseDiagram
  actor Pembeli
  actor Kasir
  actor Admin
  actor Manajer
  actor Akuntan
  Pembeli --> UC1
  Pembeli --> UC2
  Pembeli --> UC3
  Kasir --> UC4
  Admin --> UC5
  Admin --> UC6
  Admin --> UC7
  Manajer --> UC9
  Manajer --> UC10
  Akuntan --> UC8
  UC3 ..include.. UC7
  UC4 ..include.. UC5
```

**Activity booking (§5.2)** — urutan yang disarankan:

```mermaid
flowchart TD
  S([Mulai]) --> A1[Scan QR / input kode]
  A1 --> A2{Kode valid?}
  A2 -- Tidak --> A3[Error + input manual] --> A2
  A2 -- Ya --> A4[Katalog/produk terfilter]
  A4 --> A5[Pilih produk & qty/berat]
  A5 --> A6[Buat booking + SOFT-RESERVE stok, TTL = deadline]
  A6 --> A7[Hitung aturan DP: tetap / persen / lunas]
  A7 --> A8[Bayar: gateway atau unggah bukti]
  A8 --> A9{Verifikasi pembayaran}
  A9 -- Webhook valid / admin setuju --> A10[Status DP_PAID atau PAID]
  A10 --> A11[Admin konfirmasi → CONFIRMED]
  A11 --> A12[Serah barang → FULFILLED + jurnal penjualan & HPP]
  A9 -- Ditolak / timeout --> A13[CANCELLED, lepas reservasi]
  A6 -. TTL habis tanpa DP .-> A14[EXPIRED, lepas reservasi otomatis]
  A12 --> E([Selesai])
  A13 --> E
  A14 --> E
```

**Sequence POS (§5.3)** — tambahkan dua langkah kritis: (a) pengecekan `idempotency_keys` sebelum mutasi stok, (b) `stock_reservations` ikut dilepas saat transaksi sukses untuk variant yang sama.

**Class diagram (§5.4)** — tambahkan entitas sesuai DDL Bab 6, terutama `CashierShift`, `PriceList`, `StockReservation`, `BookingItem`, `QRCode`, `AuditLog`, dan `IdempotencyKey`.

## 1.5 Keputusan yang harus dikunci sebelum coding

1. **Sumber kebenaran stok:** `available = qty_on_hand - SUM(reservasi aktif belum expired)`.
2. **Idempotensi:** kunci = `client_txn_id` (POS) / `gateway_ref` (payment) / `idempotency-key` header (API umum).
3. **Uang:** `numeric(18,2)`, pembulatan `ceil()` per line, disimpan — bukan dihitung ulang di laporan.
4. **Jurnal:** immutable; koreksi = jurnal reversal dengan `reversal_of`; laporan hanya membaca `journal_lines`.
5. **Status booking:** satu enum, satu transisi, satu penulis (server). Lihat tabel status di Bab 6.
6. **Upgrade path:** modular monolith sekarang, batas modul tegas (Catalog, Inventory, POS, Booking, Accounting, Payment, Notif) agar bisa dipisah later.

## 1.6 Kesimpulan

Blueprint sudah **sangat baik pada level arsitektur dan domain bisnis**, tetapi **belum siap dieksekusi** karena bagian yang paling menentukan konsistensi data (skema, chart of accounts, jurnal, roadmap, kriteria uji) justru kosong, dan ada inkonsistensi alur booking/idempotensi yang harus dikunci lebih dulu. Dokumen lanjutan 02–04 menutup kesenjangan tersebut dan mengakhiri rangkaian di **tahap uji coba**.

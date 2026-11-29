# 6. Rancangan Skema Data & Jurnal Akuntansi Otomatis (Lanjutan)

Melengkapi Bab 6 pada blueprint asli yang hanya berisi judul. Berlaku sebagai **spesifikasi basis data dan aturan jurnal** untuk implementasi PostgreSQL 16.

## 6.1 Konvensi umum

| Aspek | Keputusan |
| --- | --- |
| Primary key | `uuid` dengan `gen_random_uuid()` (ekstensi `pgcrypto`) |
| Berat/kuantitas | `numeric(18,3)` — 3 desimal sesuai aturan berat kg di §4.3 |
| Uang (IDR) | `numeric(18,2)` — pembulatan `ceil()` per baris, hasil disimpan, tidak dihitung ulang di laporan |
| Waktu | `timestamptz` (UTC); tanggal transaksi akuntansi memakai `date` |
| Audit kolom | `created_at`, `updated_at` di tabel yang bisa diubah |
| Penghapusan | Soft delete via `is_active`/`status`, **tidak** `DELETE` pada data transaksi & jurnal |
| constraints | Semua aturan bisnis kritis ditegakkan di DB (unique, check, trigger), bukan hanya di aplikasi |
| Enum | Memakai tipe enum PostgreSQL agar status tidak bisa salah ketik |

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role      AS ENUM ('PUBLIC','CASHIER','ADMIN','MANAGER','ACCOUNTANT');
CREATE TYPE booking_status AS ENUM ('PENDING_PAYMENT','DP_PAID','PAID','CONFIRMED','FULFILLED','EXPIRED','CANCELLED');
CREATE TYPE dp_mode        AS ENUM ('FIXED_AMOUNT','PERCENTAGE','FULL_PAYMENT_REQUIRED');
CREATE TYPE payment_method AS ENUM ('CASH','QRIS','TRANSFER','CARD','E_WALLET');
CREATE TYPE payment_status AS ENUM ('PENDING','PAID','FAILED','REFUNDED');
CREATE TYPE txn_status     AS ENUM ('PENDING_SYNC','SYNCED','VOIDED','REFUNDED');
CREATE TYPE movement_type  AS ENUM ('IN_PURCHASE','OUT_SALE','OUT_SHRINK','ADJUST_IN','ADJUST_OUT','IN_RETURN');
CREATE TYPE reservation_status AS ENUM ('ACTIVE','CONSUMED','RELEASED');
CREATE TYPE account_type   AS ENUM ('ASSET','LIABILITY','EQUITY','REVENUE','CONTRA_REVENUE','EXPENSE');
```

## 6.2 DDL inti

### 6.2.1 Identitas & pelanggan

```sql
CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role            user_role NOT NULL,
  name            text NOT NULL,
  phone           text UNIQUE,
  email           text UNIQUE,
  password_hash   text,
  otp_secret      text,
  two_fa_enabled  boolean NOT NULL DEFAULT false,
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE customers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES users(id),
  name       text NOT NULL,
  phone      text NOT NULL,
  address    text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customers_phone_idx ON customers(phone);
```

### 6.2.2 Katalog & harga per kanal (menutup G-08)

```sql
CREATE TABLE products (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku         text NOT NULL UNIQUE,
  name        text NOT NULL,
  category    text NOT NULL CHECK (category IN ('TELUR','AYAM')),
  description text,
  image_url   text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE product_variants (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id),
  sku        text NOT NULL UNIQUE,
  name       text NOT NULL,                 -- mis. "Telur Ayam Kampung KUB / kg", "Daging Entok Manila Putih / kg"
  grade      text,
  unit       text NOT NULL CHECK (unit IN ('KG','TRAY','BUTIR','EKOR','PACK')),
  weight_kg  numeric(18,3) CHECK (weight_kg IS NULL OR weight_kg > 0),
  base_price numeric(18,2) NOT NULL CHECK (base_price >= 0),
  is_active  boolean NOT NULL DEFAULT true
);
CREATE INDEX product_variants_product_idx ON product_variants(product_id);

CREATE TABLE price_lists (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id     uuid NOT NULL REFERENCES product_variants(id),
  channel        text NOT NULL CHECK (channel IN ('PUBLIC','WHOLESALE','POS')),
  price          numeric(18,2) NOT NULL CHECK (price >= 0),
  effective_from timestamptz NOT NULL DEFAULT now(),
  effective_to   timestamptz,
  UNIQUE (variant_id, channel, effective_from),
  CHECK (effective_to IS NULL OR effective_to > effective_from)
);
```

### 6.2.3 Stok, lot, dan mutasi

```sql
CREATE TABLE inventory_lots (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id    uuid NOT NULL REFERENCES product_variants(id),
  lot_no        text NOT NULL,
  qty_on_hand   numeric(18,3) NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0),
  cost_per_unit numeric(18,2) NOT NULL CHECK (cost_per_unit >= 0), -- HPP
  received_at   timestamptz NOT NULL DEFAULT now(),
  expired_at    date,
  UNIQUE (variant_id, lot_no)
);
CREATE INDEX inventory_lots_fifo_idx ON inventory_lots(variant_id, received_at);

CREATE TABLE stock_movements (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lot_id      uuid NOT NULL REFERENCES inventory_lots(id),
  movement_type movement_type NOT NULL,
  qty         numeric(18,3) NOT NULL CHECK (qty > 0),
  reason_code text NOT NULL,             -- SALE, RECEIVE, PECAH, MATI, SUSUT, OPNAME, VOID, REFUND
  ref_type    text NOT NULL,             -- SALES_TXN, BOOKING, PURCHASE, ADJUSTMENT
  ref_id      uuid NOT NULL,
  user_id     uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_ref_idx ON stock_movements(ref_type, ref_id);
CREATE INDEX stock_movements_lot_idx ON stock_movements(lot_id, created_at);
```

> **Aturan FIFO/HPP:** setiap `OUT_SALE`/`OUT_SHRINK` wajib menyimpan `lot_id` yang dipilih dari `inventory_lots` dengan `received_at` teroldest dan `qty_on_hand > 0`, di-lock dengan `SELECT ... FOR UPDATE`.

**Stok tersedia (menutup G-06):**

```sql
CREATE VIEW v_stock_availability AS
WITH on_hand AS (
  SELECT variant_id, SUM(qty_on_hand) AS qty
  FROM inventory_lots GROUP BY variant_id
), reserved AS (
  SELECT variant_id, SUM(qty) AS qty
  FROM stock_reservations
  WHERE status = 'ACTIVE' AND expires_at > now()
  GROUP BY variant_id
)
SELECT v.id AS variant_id,
       COALESCE(o.qty, 0) AS on_hand,
       COALESCE(r.qty, 0) AS reserved,
       COALESCE(o.qty, 0) - COALESCE(r.qty, 0) AS available,
       CASE WHEN COALESCE(o.qty,0) - COALESCE(r.qty,0) <= 0 THEN 'HABIS'
            WHEN COALESCE(o.qty,0) - COALESCE(r.qty,0) < 10 THEN 'TERBATAS'
            ELSE 'TERSEDIA' END AS public_status
FROM product_variants v
LEFT JOIN on_hand o ON o.variant_id = v.id
LEFT JOIN reserved r ON r.variant_id = v.id;
```

### 6.2.4 QR code (menutup entitas modul 4.2)

```sql
CREATE TABLE qr_codes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code        text NOT NULL UNIQUE,
  kind        text NOT NULL CHECK (kind IN ('PRODUCT','STALL','CAMPAIGN')),
  ref_id      uuid,
  expires_at  timestamptz,
  is_active   boolean NOT NULL DEFAULT true,
  scan_count  integer NOT NULL DEFAULT 0,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE qr_scans (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_id      uuid NOT NULL REFERENCES qr_codes(id),
  scanned_by uuid REFERENCES users(id),
  scanned_at timestamptz NOT NULL DEFAULT now()
);
```

### 6.2.5 Booking, aturan DP, dan reservasi (menutup G-04)

```sql
CREATE TABLE booking_rules (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                   text NOT NULL,
  dp_mode                dp_mode NOT NULL,
  dp_value               numeric(18,2) NOT NULL DEFAULT 0,
  payment_deadline_hours integer NOT NULL CHECK (payment_deadline_hours > 0),
  auto_cancel_if_unpaid  boolean NOT NULL DEFAULT true,
  refund_policy          text NOT NULL DEFAULT 'NON_REFUNDABLE',
  is_active              boolean NOT NULL DEFAULT true,
  updated_by             uuid REFERENCES users(id),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CHECK (dp_mode <> 'PERCENTAGE' OR (dp_value > 0 AND dp_value <= 100)),
  CHECK (dp_mode <> 'FIXED_AMOUNT' OR dp_value > 0)
);

CREATE TABLE bookings (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code         text NOT NULL UNIQUE,
  customer_id  uuid NOT NULL REFERENCES customers(id),
  rule_id      uuid NOT NULL REFERENCES booking_rules(id),
  status       booking_status NOT NULL DEFAULT 'PENDING_PAYMENT',
  total        numeric(18,2) NOT NULL CHECK (total >= 0),
  dp_amount    numeric(18,2) NOT NULL DEFAULT 0 CHECK (dp_amount >= 0),
  paid_amount  numeric(18,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  deadline     timestamptz NOT NULL,
  event_date   date,
  notes        text,
  confirmed_by uuid REFERENCES users(id),
  fulfilled_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bookings_status_deadline_idx ON bookings(status, deadline);

CREATE TABLE booking_items (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id),
  variant_id uuid NOT NULL REFERENCES product_variants(id),
  qty        numeric(18,3) NOT NULL CHECK (qty > 0),
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(18,2) NOT NULL CHECK (line_total >= 0)
);
CREATE INDEX booking_items_booking_idx ON booking_items(booking_id);

CREATE TABLE stock_reservations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES product_variants(id),
  booking_id uuid NOT NULL REFERENCES bookings(id),
  qty        numeric(18,3) NOT NULL CHECK (qty > 0),
  expires_at timestamptz NOT NULL,
  status     reservation_status NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reservations_expiry_idx ON stock_reservations(status, expires_at);
CREATE INDEX reservations_variant_idx ON stock_reservations(variant_id, status);
```

**Mesin status booking (satu transisi, ditulis server):**

| Dari | Ke | Pemicu | Efek stok | Efek jurnal |
| --- | --- | --- | --- | --- |
| — | `PENDING_PAYMENT` | Booking dibuat | `ACTIVE` reservasi, TTL = `deadline` | none |
| `PENDING_PAYMENT` | `DP_PAID` | DP terverifikasi (< total) | reservasi tetap | Dr Kas / Cr Uang Muka Pelanggan |
| `PENDING_PAYMENT` | `PAID` | Lunas terverifikasi | reservasi tetap | Dr Kas / Cr Uang Muka Pelanggan |
| `DP_PAID`/`PAID` | `CONFIRMED` | Admin konfirmasi | reservasi tetap | none |
| `CONFIRMED` | `FULFILLED` | Serah barang | reservasi `CONSUMED`, stok fisik keluar FIFO | Dr Uang Muka / Cr Penjualan; Dr HPP / Cr Persediaan |
| `PENDING_PAYMENT` | `CANCELLED` | Pembeli batal / DP ditolak | reservasi `RELEASED` | none (jika belum ada DP) |
| `PENDING_PAYMENT`/`DP_PAID` | `EXPIRED` | Job TTL habis | reservasi `RELEASED` | refund atau hangus sesuai `refund_policy` |

### 6.2.6 POS & pembayaran (menutup G-05)

```sql
CREATE TABLE cashier_shifts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cashier_id    uuid NOT NULL REFERENCES users(id),
  opened_at     timestamptz NOT NULL DEFAULT now(),
  closed_at     timestamptz,
  opening_cash  numeric(18,2) NOT NULL CHECK (opening_cash >= 0),
  closing_cash  numeric(18,2),
  status        text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  opened_by     uuid NOT NULL REFERENCES users(id)
);

CREATE TABLE sales_transactions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_txn_id  text NOT NULL UNIQUE,          -- kunci idempotensi dari PWA
  shift_id       uuid NOT NULL REFERENCES cashier_shifts(id),
  cashier_id     uuid NOT NULL REFERENCES users(id),
  status         txn_status NOT NULL DEFAULT 'PENDING_SYNC',
  payment_method payment_method NOT NULL,
  subtotal       numeric(18,2) NOT NULL CHECK (subtotal >= 0),
  discount       numeric(18,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total          numeric(18,2) NOT NULL CHECK (total >= 0),
  created_at     timestamptz NOT NULL DEFAULT now(),
  synced_at      timestamptz,
  CHECK (total = subtotal - discount)
);

CREATE TABLE sales_lines (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  txn_id     uuid NOT NULL REFERENCES sales_transactions(id),
  variant_id uuid NOT NULL REFERENCES product_variants(id),
  lot_id     uuid NOT NULL REFERENCES inventory_lots(id), -- jejak HPP FIFO
  qty        numeric(18,3) NOT NULL CHECK (qty > 0),
  unit_price numeric(18,2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(18,2) NOT NULL CHECK (line_total >= 0)
);
CREATE INDEX sales_lines_txn_idx ON sales_lines(txn_id);

CREATE TABLE payments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref_type     text NOT NULL CHECK (ref_type IN ('SALES','BOOKING')),
  ref_id       uuid NOT NULL,
  method       payment_method NOT NULL,
  amount       numeric(18,2) NOT NULL CHECK (amount > 0),
  status       payment_status NOT NULL DEFAULT 'PENDING',
  gateway      text,
  gateway_ref  text,
  proof_url    text,
  verified_by  uuid REFERENCES users(id),
  verified_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX payments_gateway_ref_uq
  ON payments(gateway, gateway_ref) WHERE gateway_ref IS NOT NULL;
CREATE INDEX payments_ref_idx ON payments(ref_type, ref_id);
```

**Tabel idempotensi umum (API):**

```sql
CREATE TABLE idempotency_keys (
  scope          text NOT NULL,             -- POS, PAYMENT_WEBHOOK, BOOKING, ...
  key            text NOT NULL,
  request_hash   text NOT NULL,             -- sha256 body + user_id
  response_status integer,
  response_body  jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  PRIMARY KEY (scope, key)
);
```

Algoritma: jika `(scope,key)` ada dan belum expired → kembalikan `response_body` lama. Jika hash berbeda → `409 IDEMPOTENCY_CONFLICT`. Jika belum ada → INSERT dengan status `IN_PROGRESS` di transaksi yang sama dengan mutasi bisnis, lalu UPDATE respons final. `client_txn_id` dan `gateway_ref` juga punya unique constraint sendiri sebagai pertahanan kedua.

### 6.2.7 Akuntansi (menutup G-03)

```sql
CREATE TABLE accounts (
  code        text PRIMARY KEY,
  name        text NOT NULL,
  type        account_type NOT NULL,
  parent_code text REFERENCES accounts(code),
  is_active   boolean NOT NULL DEFAULT true
);

CREATE TABLE period_locks (
  period_code text PRIMARY KEY,             -- YYYY-MM
  closed_at   timestamptz NOT NULL DEFAULT now(),
  closed_by   uuid NOT NULL REFERENCES users(id)
);

CREATE TABLE journal_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_date  date NOT NULL,
  description text NOT NULL,
  ref_type    text NOT NULL,                -- SALES_TXN, BOOKING, PURCHASE, SHRINK, ADJUSTMENT, REVERSAL
  ref_id      uuid NOT NULL,
  reversal_of uuid REFERENCES journal_entries(id),
  period_code text NOT NULL,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ref_type, ref_id, reversal_of)   -- reversal_of NULL tidak di-unique-kan oleh Postgres; lihat catatan
);

CREATE TABLE journal_lines (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id    uuid NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  line_no     integer NOT NULL,
  account_code text NOT NULL REFERENCES accounts(code),
  debit       numeric(18,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit      numeric(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  CHECK (debit > 0 OR credit > 0),
  UNIQUE (entry_id, line_no)
);
CREATE INDEX journal_lines_account_idx ON journal_lines(account_code);
CREATE INDEX journal_entries_period_idx ON journal_entries(period_code, entry_date);
```

> Catatan: `UNIQUE(ref_type, ref_id, reversal_of)` tidak mencegah duplikasi ketika `reversal_of IS NULL` (NULL ≠ NULL di Postgres). Tambahkan index unik parsial:
> `CREATE UNIQUE INDEX journal_entry_once_uq ON journal_entries(ref_type, ref_id) WHERE reversal_of IS NULL;`

**Jurnal tidak bisa diubah/dihapus (immutable):**

```sql
CREATE OR REPLACE FUNCTION forbid_journal_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Jurnal bersifat immutable; gunakan jurnal reversal (reversal_of)';
END; $$ LANGUAGE plpgsql;

CREATE TRIGGER journal_entries_no_update BEFORE UPDATE ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();
CREATE TRIGGER journal_entries_no_delete BEFORE DELETE ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();
CREATE TRIGGER journal_lines_no_update BEFORE UPDATE ON journal_lines
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();
CREATE TRIGGER journal_lines_no_delete BEFORE DELETE ON journal_lines
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();
```

**Keseimbangan debit–kredit (deferrable, agar aplikasi boleh insert bertahap):**

```sql
CREATE OR REPLACE FUNCTION assert_journal_balanced() RETURNS trigger AS $$
DECLARE v_bal numeric;
BEGIN
  SELECT COALESCE(SUM(debit),0) - COALESCE(SUM(credit),0)
    INTO v_bal FROM journal_lines WHERE entry_id = COALESCE(NEW.entry_id, OLD.entry_id);
  IF v_bal <> 0 THEN
    RAISE EXCEPTION 'Jurnal tidak balance (selisih %)', v_bal;
  END IF;
  RETURN NULL;
END; $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER journal_lines_balanced
  AFTER INSERT OR UPDATE OR DELETE ON journal_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION assert_journal_balanced();
```

**Periode terkunci:** sebelum insert jurnal, aplikasi wajib mengecek `period_locks`; jika `period_code` ada → tolak dengan `PERIOD_CLOSED`, kecuali role `ACCOUNTANT` dengan flag eksplisit.

### 6.2.8 Audit log & pengaturan (menutup G-13/G-05)

```sql
CREATE TABLE audit_logs (
  id          bigserial PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id    uuid REFERENCES users(id),
  action      text NOT NULL,
  entity_type text NOT NULL,
  entity_id   uuid,
  before_data jsonb,
  after_data  jsonb,
  ip          inet,
  user_agent  text
);
CREATE INDEX audit_logs_entity_idx ON audit_logs(entity_type, entity_id, occurred_at DESC);

CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_journal_mutation();

CREATE TABLE app_settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app_settings(key, value) VALUES
  ('allow_negative_stock', 'false'),
  ('rounding.mode', '"CEIL_TO_RUPIAH"'),
  ('stock.low_threshold_kg', '10');
```

## 6.3 Chart of accounts (COA) minimal

| Kode | Nama | Tipe | Dipakai untuk |
| --- | --- | --- | --- |
| `1010` | Kas | ASSET | POS tunai, DP tunai, setoran kasir |
| `1020` | Bank / Gateway Clean Funds | ASSET | QRIS, transfer, e-wallet, kartu |
| `1030` | Piutang Usaha | ASSET | Penjualan tempo (opsional fase 2) |
| `1040` | Persediaan Telur | ASSET | HPP telur, mutasi lot telur |
| `1050` | Persediaan Ayam | ASSET | HPP ayam & turunannya |
| `1060` | Persediaan Bahan Baku | ASSET | Bahan baku/lot sebelum konversi |
| `2010` | Utang Usaha | LIABILITY | Pembelian stok/bahan baku |
| `2020` | Uang Muka Pelanggan | LIABILITY | **DP booking** sebelum penyerahan |
| `3010` | Modal | EQUITY | Penutup laba/rugi periode |
| `4010` | Penjualan Telur | REVENUE | Penjualan POS & booking telur |
| `4020` | Penjualan Ayam | REVENUE | Penjualan POS & booking ayam |
| `4030` | Potongan Penjualan | CONTRA_REVENUE | Diskon tervalidasi server |
| `4040` | PPN Keluaran | LIABILITY | Pajak (aktifkan jika dikunci) |
| `5010` | HPP Telur | EXPENSE | Pemakaian lot telur (FIFO) |
| `5020` | HPP Ayam | EXPENSE | Pemakaian lot ayam (FIFO) |
| `6010` | Beban Susut & Rusak | EXPENSE | Pecah, mati, rusak |
| `6020` | Beban/Opname Persediaan | EXPENSE | Selisih stok opname |
| `6030` | Beban Operasional | EXPENSE | Biaya gerai, listrik, dll. |
| `7010` | Pendapatan Lain | REVENUE | DP hangus, pendapatan non-penjualan |

> PPN (`4040`) **opsional**. Jika tidak dipakai, `total` transaksi sudah termasuk pajak dan tidak ada jurnal PPN. Keputusan ini harus dikunci sebelum fase 4 (lihat Bab 7).

## 6.4 Pemetaan jurnal otomatis (Accounting Engine)

Semua angka berasal dari event domain. Satu event = satu `journal_entries` dengan minimal dua `journal_lines`. Semua jurnal dibuat **dalam DB transaction yang sama** dengan mutasi stok/pembayaran.

| # | Event (sumber) | Debit | Kredit | Nominal | Catatan |
| --- | --- | --- | --- | --- | --- |
| J1 | POS sukses, bayar tunai | `1010 Kas` | `4010/4020 Penjualan` | `sales.total` | Jika ada diskon: `1030/4030` di sisi debit sebagai kontra pendapatan, penjualan dicatat neto. |
| J2 | POS sukses, bayar QRIS/transfer/kartu/e-wallet | `1020 Bank/Gateway` | `4010/4020 Penjualan` | `sales.total` | Gateway fee dicatat terpisah di `6030` saat rekonsiliasi. |
| J3 | POS sukses — HPP | `5010/5020 HPP` | `1040/1050 Persediaan` | `Σ(qty × cost_per_unit lot FIFO)` | Dibuat satu entry bersama J1/J2 atau entry terpisah dengan `ref_id` sama. |
| J4 | Penerimaan stok / pembelian | `1040/1050/1060 Persediaan` | `2010 Utang Usaha` atau `1010 Kas` | `Σ(qty × cost_per_unit)` | Jika dibayar tunai → `1010`. |
| J5 | Susut / pecah / mati | `6010 Beban Susut` | `1040/1050 Persediaan` | `qty × cost_per_unit lot` | `reason_code = PECAH/MATI/SUSUT`, bukan penjualan. |
| J6 | Opname — selisih kurang | `6020 Beban Opname` | `1040/1050 Persediaan` | `selisih × HPP` | `reason_code = OPNAME`. |
| J7 | Opname — selisih lebih | `1040/1050 Persediaan` | `6020 Beban Opname` | `selisih × HPP` | Boleh memakai akun beban yang sama sebagai kontra. |
| J8 | DP booking diterima | `1010 Kas` / `1020 Bank` | `2020 Uang Muka Pelanggan` | `booking.dp_amount` | Dibuat saat payment `PAID`, bukan saat form diisi. |
| J9 | Booking pelunasan (sisa) | `1010 Kas` / `1020 Bank` | `2020 Uang Muka Pelanggan` | `total - dp_amount` | Jika sudah `FULL_PAYMENT_REQUIRED`, J8 = total penuh. |
| J10 | Booking `FULFILLED` — pendapatan | `2020 Uang Muka Pelanggan` | `4010/4020 Penjualan` | `booking.total` | DP berpindah dari liabilitas ke pendapatan. |
| J11 | Booking `FULFILLED` — HPP | `5010/5020 HPP` | `1040/1050 Persediaan` | `Σ(qty × cost FIFO)` | Reservasi `CONSUMED`, stok fisik keluar. |
| J12 | DP refund (batal) | `2020 Uang Muka Pelanggan` | `1010 Kas` / `1020 Bank` | `dp_amount` | Sesuai `refund_policy`. |
| J13 | DP hangus (expired, non-refundable) | `2020 Uang Muka Pelanggan` | `7010 Pendapatan Lain` | `dp_amount` | Hanya jika `refund_policy = NON_REFUNDABLE`. |
| J14 | Void/refund POS | jurnal **reversal** dari J1–J3 | kebalikan debit/kredit | `sales.total` + HPP | Entry baru dengan `reversal_of = entry_lama.id`; butuh approval manajer + audit log; stok kembali via `IN_RETURN`. |

### 6.4.1 Contoh konkret (untuk test case)

Stok awal: 1 lot telur `qty_on_hand = 10.000 kg`, `cost_per_unit = 20.000`. Kasir menjual `2,5 kg` @ `22.000` tunai.

```text
Hitung: 2,5 × 22.000 = 55.000 (ceil ke rupiah → 55.000)
J1  Dr 1010 Kas                55.000
        Cr 4010 Penjualan Telur        55.000
J3  Dr 5010 HPP Telur           50.000   (2,5 × 20.000)
        Cr 1040 Persediaan Telur       50.000
Stok: 10.000 → 7.500 kg; stock_movements OUT_SALE 2,5 kg ref SALES_TXN/<id>
```

Contoh DP: booking 1.000.000, mode `PERCENTAGE` 30%, deadline 24 jam → `dp_amount = 300.000`.

```text
J8  Dr 1020 Bank               300.000
        Cr 2020 Uang Muka Pelanggan    300.000
Saat FULFILLED:
J10 Dr 2020 Uang Muka Pelanggan 1.000.000
        Cr 4010/4020 Penjualan         1.000.000
J11 Dr 5010/5020 HPP            <nilai FIFO>
        Cr 1040/1050 Persediaan        <nilai FIFO>
```

## 6.5 Turunan laporan (semua dari `journal_lines`)

| Laporan | Sumber |
| --- | --- |
| **Laba Rugi** | `REVENUE + CONTRA_REVENUE − EXPENSE` per akun untuk rentang `entry_date` |
| **Neraca** | Saldo `ASSET − LIABILITY − EQUITY` sampai tanggal tertentu; saldo `2020` harus sama dengan total DP booking belum `FULFILLED` |
| **Arus Kas** | `journal_lines` pada akun `1010/1020`, dikelompokkan oleh `ref_type` (operasi/investasi/pendanaan) |
| **Buku Besar** | `journal_lines` dikelompokkan per `account_code`, urut `entry_date`, dengan saldo berjalan |
| **Jurnal Umum** | `journal_entries` + `journal_lines`, urut tanggal, bisa difilter `ref_type` |
| **Dashboard** | Agregasi dari tabel transaksional, **tetapi angka uang wajib cocok** dengan jurnal (lihat uji rekonsiliasi di `04-rencana-uji-coba.md`) |

Aturan tambahan: laporan tidak boleh meng-query tabel `sales_transactions` untuk angka pendapatan; tabel itu hanya untuk operasional/struk. Jika terjadi selisih, itu **bug**, bukan toleransi.

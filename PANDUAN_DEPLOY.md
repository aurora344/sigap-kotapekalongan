# Panduan Mengonlinekan SiGAP

Susunan akhirnya:

```
Pengguna (browser)
      │
      ▼
Render  ── menjalankan server.js + index.html  (https://nama-kamu.onrender.com)
      │
      ▼
Supabase ── PostgreSQL + PostGIS + pgRouting (data jalan)

GitHub ── tempat menyimpan kode; Render mengambil kode dari sini
```

Semua bisa memakai paket gratis. Siapkan akun **GitHub**, **Supabase**, dan **Render**
(daftar pakai akun GitHub supaya praktis).

---

## Tahap 1 — Upload kode ke GitHub

1. Buka https://github.com → **New repository**.
   - Repository name: `sigap-pekalongan`
   - Pilih **Public** atau **Private** (dua-duanya bisa dipakai Render)
   - Klik **Create repository**
2. Di halaman repository baru, klik **uploading an existing file**.
3. Seret (drag) file-file ini dari folder `webgis-damkar`:
   - `server.js`, `package.json`, `package-lock.json`, `README.md`, `.env.example`, `.gitignore`
   - folder `public` (berisi `index.html`)
4. **JANGAN upload**:
   - `.env` → berisi password database
   - folder `node_modules` → besar dan akan dibuat ulang otomatis oleh Render
5. Klik **Commit changes**.

> Kalau file `.gitignore` / `.env.example` tidak terlihat di File Explorer, aktifkan
> **View → Show → Hidden items**.

---

## Tahap 2 — Buat database di Supabase

### 2a. Buat project
1. Buka https://supabase.com → **New project**.
2. Isi nama (misal `sigap`), buat **Database Password** (CATAT, jangan hilang),
   pilih region terdekat (Singapore).
3. Tunggu sampai project selesai dibuat.

### 2b. Aktifkan PostGIS dan pgRouting
Buka **SQL Editor** → New query → jalankan:

```sql
create extension if not exists postgis with schema public;
create extension if not exists pgrouting with schema public;
```

> `with schema public` penting supaya tipe `geometry` sama seperti di laptop,
> sehingga data hasil backup bisa langsung dipulihkan.

### 2c. Ambil alamat koneksi
1. Klik tombol **Connect** di bagian atas dashboard project.
2. Pilih **Session pooler** (bukan *Direct connection*; Render memakai IPv4).
3. Salin *connection string*, bentuknya seperti:
   ```
   postgresql://postgres.xxxxxxxx:[YOUR-PASSWORD]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
   ```
4. Ganti `[YOUR-PASSWORD]` dengan password database dari langkah 2a.
   Simpan string ini — nanti dipakai di pgAdmin dan Render.

---

## Tahap 3 — Pindahkan data dari laptop ke Supabase (lewat pgAdmin)

### 3a. Backup dari database laptop
1. Di pgAdmin: **PostgreSQL 18 → Databases → rute_kotapekalongan**, klik kanan → **Backup…**
2. Tab **General**: Filename `sigap_data.backup`, Format **Custom**.
3. Tab **Objects**: centang hanya tabel
   `jaringan_jalan`, `jalan_vertices`, `batas_administrasi`.
4. Klik **Backup**, tunggu sampai selesai.

### 3b. Daftarkan Supabase di pgAdmin
1. Klik kanan **Servers → Register → Server…**
2. Tab General → Name: `Supabase SiGAP`
3. Tab Connection (ambil dari connection string Tahap 2c):
   - Host: `aws-0-ap-southeast-1.pooler.supabase.com` (sesuai punyamu)
   - Port: `5432`
   - Maintenance database: `postgres`
   - Username: `postgres.xxxxxxxx` (lengkap dengan titik dan kode di belakangnya)
   - Password: password database Supabase
4. Tab Parameters → SSL mode: **require**
5. Save.

### 3c. Restore ke Supabase
1. Di server **Supabase SiGAP → Databases → postgres**, klik kanan → **Restore…**
2. Filename: `sigap_data.backup`
3. Tab Data Options: centang **Owner** dan **Privileges** pada bagian *Do not save*.
4. Klik **Restore**.

> Pesan error kecil seperti `unrecognized configuration parameter "transaction_timeout"`
> boleh diabaikan (perbedaan versi PostgreSQL). Yang penting tabel berhasil dibuat.

### 3d. Cek hasilnya
Buka Query Tool di database Supabase, jalankan:

```sql
SELECT COUNT(*) FROM jaringan_jalan;
SELECT COUNT(*) FROM jalan_vertices;
SELECT pgr_version();
SELECT COUNT(*) FROM pgr_dijkstra(
  'SELECT id, source, target, impedance AS cost FROM jaringan_jalan',
  4959, 2336, directed := false);
```

Jumlah baris harus sama dengan di laptop, dan query terakhir harus menghasilkan angka > 0.

---

## Tahap 4 — Jalankan server di Render

1. Buka https://render.com → **New → Web Service**.
2. Pilih **Git Provider → GitHub**, izinkan akses, pilih repository `sigap-pekalongan`.
3. Isi:
   - Name: `sigap-pekalongan` (jadi alamat `sigap-pekalongan.onrender.com`)
   - Language/Runtime: **Node**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type: **Free**
4. Bagian **Environment Variables** → tambahkan:

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | connection string Supabase (Tahap 2c, password sudah diganti) |
   | `POS_SIMPUL` | `4959` |
   | `POS_NAMA` | `Pos Pemadam Kebakaran Kota Pekalongan` |
   | `KECEPATAN_KMH` | `40` |
   | `MAKS_JARAK_M` | `500` |

   (Nama tabel/kolom tidak perlu diisi kalau sama dengan bawaan di `.env.example`.)
5. Klik **Deploy Web Service**.
6. Tunggu log menampilkan:
   ```
   Terhubung ke database. pgRouting 3.x.x
   ```
7. Buka alamat `https://sigap-pekalongan.onrender.com`. Selesai!

---

## Mengubah website setelah online

1. Edit file di laptop (misal `public/index.html`), coba dulu di localhost.
2. Upload ulang file yang berubah ke GitHub (**Add file → Upload files**, timpa file lama).
3. Render otomatis membangun ulang dalam 1–3 menit.

---

## Catatan penting

- **Render Free "tidur"** kalau 15 menit tidak ada pengunjung; pembukaan pertama sesudahnya
  bisa butuh ±1 menit. Sebelum demo/sidang/uji petugas, buka website beberapa menit lebih dulu.
- **Password jangan pernah** ditulis di file yang di-upload ke GitHub. Simpan hanya di
  `.env` (laptop) dan menu Environment (Render).
- ID simpul (`POS_SIMPUL`) tetap sama karena data dipindahkan apa adanya lewat backup.
- Versi pgRouting di Supabase (3.x) berbeda dengan laptop (4.0.1), tapi tidak masalah:
  topologi sudah jadi, dan `pgr_dijkstra` tersedia di kedua versi.

## Masalah yang sering muncul

| Gejala / pesan | Penyebab dan solusi |
|---|---|
| Log Render: `password authentication failed` | Password di `DATABASE_URL` salah atau `[YOUR-PASSWORD]` belum diganti |
| Log Render: `ENETUNREACH` / `connect ETIMEDOUT` | Memakai *Direct connection*; ganti ke string **Session pooler** |
| Log Render: `self-signed certificate` | Pastikan memakai `server.js` versi terbaru (SSL sudah diatur) |
| Restore: `type "public.geometry" does not exist` | PostGIS belum diaktifkan dengan `with schema public` (Tahap 2b) |
| Halaman terbuka tapi rute error `function pgr_dijkstra does not exist` | pgRouting belum diaktifkan di Supabase (Tahap 2b) |
| Website lama sekali terbuka | Server sedang "bangun tidur"; tunggu ±1 menit |

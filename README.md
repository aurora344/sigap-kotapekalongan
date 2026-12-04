# WebGIS Rute Pemadam Kebakaran Kota Pekalongan

Backend Node.js + Express, database PostgreSQL/PostGIS/pgRouting, frontend Leaflet.

## Struktur folder

```
webgis-damkar/
├── server.js          ← backend (API rute)
├── package.json       ← daftar library
├── .env.example       ← contoh konfigurasi (salin jadi .env)
├── .gitignore         ← daftar file yang tidak di-upload ke GitHub
├── PANDUAN_DEPLOY.md  ← cara mengonlinekan (GitHub + Supabase + Render)
└── public/
    └── index.html     ← tampilan peta (Leaflet)
```

## Cara menjalankan di laptop

1. Install **Node.js LTS** dari https://nodejs.org (centang "Add to PATH").
2. Ekstrak folder ini, misalnya ke `E:\0_Skripsi\webgis-damkar`.
3. Salin `.env.example` → ganti namanya menjadi `.env`, lalu buka dengan VS Code dan isi:
   - `PGPASSWORD` = password user postgres
   - `POS_SIMPUL` = ID simpul pos damkar (sekarang 4959)
   - cek nama tabel/kolom sesuai database (`jaringan_jalan`, `jalan_vertices`, `impedance`, `length_m`, `x_lebar`, `x_smperman`, `x_permanen`)
4. Buka terminal di VS Code (Terminal → New Terminal), jalankan:
   ```
   npm.cmd install
   npm.cmd start
   ```
5. Kalau muncul `Terhubung ke database. pgRouting 4.0.1`, buka browser ke **http://localhost:3000**.

## Cara pakai

1. Klik peta untuk memilih lokasi kejadian.
2. (Opsional) centang "Tampilkan rute terpendek sebagai pembanding".
3. Tekan **Cari Rute**. Rute model (biru) dan informasi rute muncul di panel kiri.

## Endpoint API

| Endpoint | Fungsi |
|---|---|
| `GET /api/pos` | Nama dan koordinat pos pemadam |
| `GET /api/rute?lat=..&lng=..&bandingkan=1` | Rute dari pos ke lokasi kejadian (GeoJSON + ringkasan) |
| `GET /api/constraint` | Ruas hambatan semi permanen dan ruas yang tidak dapat dilalui |
| `GET /api/jalan` | Seluruh jaringan jalan (disederhanakan, untuk tampilan) |
| `GET /api/batas` | Batas administrasi Kota Pekalongan |

## Cara kerja pencarian rute

1. Titik klik (WGS 84) diubah ke UTM 49S, lalu dicari 10 simpul jaringan terdekat.
2. `pgr_dijkstra` dijalankan dari simpul pos ke simpul terdekat, dengan kolom `impedance` sebagai bobot
   (ruas dengan impedansi kosong tidak diikutkan; ruas dengan impedansi negatif otomatis tidak dilalui).
3. Jika simpul terdekat tidak terjangkau, dicoba simpul terdekat berikutnya.
4. Hasil dikirim sebagai GeoJSON (EPSG:4326) untuk ditampilkan di Leaflet.

## Masalah yang sering muncul

| Pesan | Penyebab / solusi |
|---|---|
| `password authentication failed` | Password di `.env` salah |
| `relation "jaringan_jalan" does not exist` | Nama tabel di `.env` tidak sesuai |
| `Simpul pos ... tidak ditemukan` | `POS_SIMPUL` salah, cek ulang ID simpul pos damkar |
| `Lokasi tidak dapat dijangkau` | Titik berada di jaringan yang terputus dari pos |
| `npm` tidak dikenali | Node.js belum terinstall / belum masuk PATH; tutup-buka VS Code |

## Mengonlinekan

Lihat **PANDUAN_DEPLOY.md**.

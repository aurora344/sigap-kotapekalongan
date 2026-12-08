// WebGIS Penentuan Rute Kendaraan Pemadam Kebakaran Kota Pekalongan
// Backend: Node.js + Express + PostgreSQL/PostGIS/pgRouting
require('dotenv').config();
const express = require('express');
const path = require('path');
const { Pool } = require('pg');

const cfg = {
  port: Number(process.env.PORT || 3000),
  tJalan: process.env.TABEL_JALAN || 'jaringan_jalan',
  tSimpul: process.env.TABEL_SIMPUL || 'jalan_vertices',
  tBatas: process.env.TABEL_BATAS || 'batas_administrasi',
  kBobot: process.env.KOLOM_BOBOT || 'impedance',
  kPanjang: process.env.KOLOM_PANJANG || 'length_m',
  srid: Number(process.env.SRID || 32749),
  kLebar: process.env.KOLOM_FAKTOR_LEBAR || 'x_lebar',
  kSemi: process.env.KOLOM_FAKTOR_SEMIPERMANEN || 'x_smperman',
  kPermanen: process.env.KOLOM_FAKTOR_PERMANEN || 'x_permanen',
  posSimpul: Number(process.env.POS_SIMPUL || 4959),
  posNama: process.env.POS_NAMA || 'Pos Pemadam Kebakaran',
  posLat: process.env.POS_LAT ? Number(process.env.POS_LAT) : null,
  posLng: process.env.POS_LNG ? Number(process.env.POS_LNG) : null,
  // Kecepatan dasar kendaraan pemadam (km/jam) pada jalan tanpa constraint.
  kecepatan: Number(process.env.KECEPATAN_KMH || 40),
  kKecepatan: process.env.KOLOM_KECEPATAN || 'kecepatan_kmh',
  // Jarak maksimum titik klik ke simpul jaringan jalan (m). Lebih dari ini dianggap di luar jangkauan.
  maksJarak: Number(process.env.MAKS_JARAK_M || 500),
};

// Nama tabel/kolom disisipkan langsung ke SQL, jadi dibatasi hanya huruf, angka, dan garis bawah.
for (const k of ['tJalan', 'tSimpul', 'tBatas', 'kBobot', 'kPanjang']) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(cfg[k])) {
    console.error(`Nama tabel/kolom tidak valid di .env: ${cfg[k]}`);
    process.exit(1);
  }
}

// ---------- Koneksi database ----------
// Lokal  : membaca PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD dari .env
// Online : membaca DATABASE_URL (connection string dari Supabase/Neon) dan memakai SSL
function buatPool() {
  const sslCloud = { rejectUnauthorized: false };
  if (process.env.DATABASE_URL) {
    // Parameter sslmode di URL dihapus agar pengaturan SSL di bawah yang dipakai.
    const url = new URL(process.env.DATABASE_URL);
    url.searchParams.delete('sslmode');
    return new Pool({
      connectionString: url.toString(),
      ssl: process.env.PGSSL === 'false' ? false : sslCloud,
    });
  }
  return new Pool(process.env.PGSSL === 'true' ? { ssl: sslCloud } : {});
}
const pool = buatPool();
const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

// ---------- Info pos pemadam ----------
app.get('/api/pos', async (req, res) => {
  try {
    let lat = cfg.posLat, lng = cfg.posLng;
    const { rows } = await pool.query(
      `SELECT ST_Y(ST_Transform(geom, 4326)) AS lat, ST_X(ST_Transform(geom, 4326)) AS lng
       FROM ${cfg.tSimpul} WHERE id = $1`, [cfg.posSimpul]);
    if (!rows.length) return res.status(500).json({ error: `Simpul pos ${cfg.posSimpul} tidak ditemukan. Cek POS_SIMPUL di .env.` });
    if (lat === null || lng === null) { lat = rows[0].lat; lng = rows[0].lng; }
    res.json({ nama: cfg.posNama, simpul: cfg.posSimpul, lat, lng });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

// ---------- Layer ruas ber-constraint (jalan sempit & hambatan) ----------
app.get('/api/constraint', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT j.id, j.name,
              (to_jsonb(j) ->> $1)::float AS f_lebar,
              (to_jsonb(j) ->> $2)::float AS f_semi,
              (to_jsonb(j) ->> $3)::float AS f_perm,
              ST_AsGeoJSON(ST_Force2D(ST_Transform(j.geom, 4326)), 6) AS gj
       FROM ${cfg.tJalan} j
       WHERE COALESCE((to_jsonb(j) ->> $2)::float, 1) > 1
          OR COALESCE((to_jsonb(j) ->> $3)::float, 1) < 0
          OR COALESCE((to_jsonb(j) ->> $1)::float, 1) < 0`,
      [cfg.kLebar, cfg.kSemi, cfg.kPermanen]);
    res.json({
      type: 'FeatureCollection',
      features: rows.map((r) => ({
        type: 'Feature',
        geometry: JSON.parse(r.gj),
        properties: {
          id: r.id, nama: r.name,
          jenis: (r.f_perm !== null && r.f_perm < 0) || (r.f_lebar !== null && r.f_lebar < 0)
            ? 'hard' : 'semi',
        },
      })),
    });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

// ---------- Jaringan jalan (disederhanakan, untuk tampilan) ----------
app.get('/api/jalan', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ST_AsGeoJSON(ST_Force2D(ST_Transform(ST_SimplifyPreserveTopology(geom, 2), 4326)), 6) AS gj
       FROM ${cfg.tJalan}`);
    res.json({
      type: 'FeatureCollection',
      features: rows.map((r) => ({ type: 'Feature', geometry: JSON.parse(r.gj), properties: {} })),
    });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

// ---------- Batas administrasi Kota Pekalongan ----------
// Jika tabel batas belum ada di database, endpoint mengembalikan null dan pembatasan wilayah tidak aktif.
app.get('/api/batas', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ST_AsGeoJSON(ST_Force2D(ST_Transform(ST_Union(geom), 4326)), 6) AS gj FROM ${cfg.tBatas}`);
    res.json(rows[0] && rows[0].gj ? { type: 'Feature', geometry: JSON.parse(rows[0].gj), properties: {} } : null);
  } catch (e) {
    if (e.code === '42P01') return res.json(null); // tabel tidak ada
    console.error(e); res.status(500).json({ error: e.message });
  }
});

async function diDalamKota(lat, lng) {
  try {
    const { rows } = await pool.query(
      `SELECT ST_Contains(ST_Union(geom),
                ST_Transform(ST_SetSRID(ST_MakePoint($1, $2), 4326), ST_SRID(ST_Union(geom)))) AS di_dalam
       FROM ${cfg.tBatas}`, [lng, lat]);
    return rows[0].di_dalam !== false;
  } catch (e) {
    if (e.code === '42P01') return true; // tabel batas belum ada: tidak dibatasi
    throw e;
  }
}

// ---------- Pencarian rute ----------
async function cariRute(kolomBiaya, simpulTujuan) {
  const sqlGraf = `SELECT id, source, target, ${kolomBiaya} AS cost
                   FROM ${cfg.tJalan} WHERE ${kolomBiaya} IS NOT NULL`;
  const { rows } = await pool.query(
    `SELECT d.seq, j.id, j.name, to_jsonb(j) - 'geom' AS atr,
            ST_AsGeoJSON(ST_Force2D(ST_Transform(j.geom, 4326)), 6) AS gj
     FROM pgr_dijkstra($1, $2::bigint, $3::bigint, directed := false) d
     JOIN ${cfg.tJalan} j ON j.id = d.edge
     ORDER BY d.seq`,
    [sqlGraf, cfg.posSimpul, simpulTujuan]);
  return rows;
}

// Faktor pengali dianggap sebagai penurunan kecepatan: faktor 2 = kecepatan setengahnya.
// Faktor negatif (tidak dapat dilalui) atau kosong dianggap 1 untuk keperluan estimasi.
const faktorWaktu = (v) => { const f = num(v); return f !== null && f > 0 ? f : 1; };

function ringkasRute(rows) {
  let panjang = 0, sempitM = 0, semiM = 0, waktuDetik = 0, waktuDasar = 0;
  const jalan = [];
  for (const r of rows) {
    const p = num(r.atr[cfg.kPanjang]) || 0;
    panjang += p;
    if ((num(r.atr[cfg.kLebar]) || 1) > 1) sempitM += p;
    if ((num(r.atr[cfg.kSemi]) || 1) > 1) semiM += p;
    // Kecepatan per ruas dari kolom kecepatan_kmh (50 arteri/kolektor, 30 lokal/lingkungan).
    // Jika kolom kosong, dipakai kecepatan bawaan (KECEPATAN_KMH).
    const kmh = num(r.atr[cfg.kKecepatan]) || cfg.kecepatan;
    const v = kmh / 3.6; // m/detik
    waktuDasar += p / v;
    waktuDetik += (p * faktorWaktu(r.atr[cfg.kLebar]) * faktorWaktu(r.atr[cfg.kSemi])) / v;
    const nama = r.name || 'Jalan tanpa nama';
    const last = jalan[jalan.length - 1];
    if (last && last.nama === nama) last.panjang_m += p;
    else jalan.push({ nama, panjang_m: p });
  }
  return {
    panjang_m: Math.round(panjang * 10) / 10,
    jumlah_ruas: rows.length,
    waktu_menit: Math.round(waktuDetik / 60 * 10) / 10,
    // Kecepatan rata-rata sepanjang rute (sebelum faktor hambatan)
    kecepatan_kmh: waktuDasar > 0 ? Math.round(panjang / waktuDasar * 3.6) : cfg.kecepatan,
    jalan_sempit_m: Math.round(sempitM * 10) / 10,
    hambatan_semi_m: Math.round(semiM * 10) / 10,
    daftar_jalan: jalan.map((j) => ({ nama: j.nama, panjang_m: Math.round(j.panjang_m) })),
  };
}

const keGeoJSON = (rows) => ({
  type: 'FeatureCollection',
  features: rows.map((r) => ({
    type: 'Feature', geometry: JSON.parse(r.gj), properties: { id: r.id, nama: r.name },
  })),
});

app.get('/api/rute', async (req, res) => {
  const lat = Number(req.query.lat), lng = Number(req.query.lng);
  const bandingkan = req.query.bandingkan === '1';
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: 'Parameter lat dan lng wajib diisi.' });
  }
  try {
    if (!(await diDalamKota(lat, lng))) {
      return res.status(400).json({
        error: 'Lokasi berada di luar wilayah Kota Pekalongan dan di luar jangkauan layanan Pemadam Kebakaran Kota Pekalongan.',
        luar_wilayah: true,
      });
    }
    // 10 simpul terdekat dari titik klik; dicoba berurutan sampai ada yang terjangkau dari pos.
    const { rows: calon } = await pool.query(
      `SELECT id, ST_Distance(geom, p) AS jarak
       FROM ${cfg.tSimpul},
            (SELECT ST_Transform(ST_SetSRID(ST_MakePoint($1, $2), 4326), $3::int) AS p) t
       ORDER BY geom <-> p LIMIT 10`,
      [lng, lat, cfg.srid]);

    const PESAN_LUAR = 'Lokasi berada di luar wilayah Kota Pekalongan dan di luar jangkauan layanan Pemadam Kebakaran Kota Pekalongan.';
    if (!calon.length || Number(calon[0].jarak) > cfg.maksJarak) {
      return res.status(400).json({ error: PESAN_LUAR, luar_wilayah: true });
    }

    for (const c of calon) {
      if (Number(c.id) === cfg.posSimpul) continue;
      if (Number(c.jarak) > cfg.maksJarak) break;
      const rows = await cariRute(cfg.kBobot, c.id);
      if (!rows.length) continue;

      const hasil = {
        simpul_tujuan: Number(c.id),
        jarak_ke_jalan_m: Math.round(c.jarak),
        rute: { ...ringkasRute(rows), geojson: keGeoJSON(rows) },
      };
      if (bandingkan) {
        const rows2 = await cariRute(cfg.kPanjang, c.id);
        hasil.pembanding = { ...ringkasRute(rows2), geojson: keGeoJSON(rows2) };
      }
      return res.json(hasil);
    }
    res.status(404).json({ error: 'Lokasi tidak dapat dijangkau dari pos pemadam kebakaran melalui jaringan jalan yang dapat dilalui.' });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
});

app.listen(cfg.port, async () => {
  console.log(`WebGIS berjalan di port ${cfg.port} (lokal: http://localhost:${cfg.port})`);
  try {
    const { rows } = await pool.query('SELECT pgr_version() AS v');
    console.log(`Terhubung ke database. pgRouting ${rows[0].v}`);
  } catch (e) {
    console.error('Gagal terhubung ke database:', e.code, e.message || e);
  }
});

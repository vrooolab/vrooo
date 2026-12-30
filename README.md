# VROOO

**Autonomous Adaptive Traffic Signal System:** sistem pengendalian lampu lalu lintas adaptif berbasis kebutuhan antrean aktual, dengan siklus tetap dan batasan fairness waktu tunggu.

## Struktur repositori

| Direktori | Isi |
|---|---|
| [`docs/`](docs/guide/README.md) | **Panduan belajar** ([`docs/guide/`](docs/guide/README.md): gambaran umum, istilah, rumus, membaca simulator 2D, eksperimen, peta kode). Definisi formal variabel dan rumus ([`ODV.md`](docs/ODV.md)). Arsip: keputusan desain awal ([`DEV.md`](docs/archive/DEV.md)) dan catatan variabel awal ([`BEGINNING.md`](docs/archive/BEGINNING.md)) di [`docs/archive/`](docs/archive/) |
| [`contracts/`](contracts/README.md) | JSON Schema kontrak decision engine (`v1.0.0`), contoh, golden test vectors, dan skrip validasi |
| [`engine/ts/`](engine/ts/README.md) | Decision engine referensi (TypeScript murni, tanpa dependensi runtime) |
| [`simulator/`](simulator/README.md) | Simulator headless, emulator persepsi, baseline Webster, dan runner eksperimen |
| [`web/`](web/README.md) | Visualisasi [2D](web/2d/README.md) dan [3D](web/3d/README.md): perbandingan fixed-time vs adaptif pada lalu lintas identik |
| [`research/results/`](research/results/baseline-vs-adaptive.md) | Laporan dan data hasil eksperimen simulasi |

## Prasyarat

- **Node.js >= 24** (menjalankan `.ts` langsung lewat type stripping). Di Raspberry Pi OS (Debian 13) `apt` hanya menyediakan Node 20, jadi pasang tarball resmi, lihat [`docs/deployment.md`](docs/deployment.md)
- **Python 3** (opsional, untuk skrip validasi di `contracts/tools/`)

## Menjalankan secara lokal

Install dependensi sekali di `engine/ts` (`typescript` dipakai bersama oleh `engine/ts`, `simulator`, dan `web`). Tampilan 3D punya dependensi sendiri (Three.js dan Vite) di `web/3d`:

```bash
cd engine/ts
npm install
```

### Pengujian & pemeriksaan tipe

```bash
# Engine
cd engine/ts
npm run typecheck
npm test

# Simulator
cd simulator
npm run typecheck
npm test

# Validasi kontrak (opsional, butuh paket Python `jsonschema` untuk validate_schema.py)
python contracts/tools/check_examples.py
python contracts/tools/validate_schema.py
```

### Menjalankan eksperimen & tampilan

```bash
# Eksperimen headless (hasil ditulis ke research/results/)
cd simulator
npm run experiment

# Tampilan simulasi 2D di http://127.0.0.1:5173/
cd web/2d
npm start

# Halaman depan di http://127.0.0.1:5174/, playground di /playground/, simulasi di /simulation/
cd web/3d
npm install
npm start
```

## Status saat ini

- **Sudah ada:** Kontrak v1.0.0 + golden vectors, engine referensi TypeScript v0.1.0, simulator headless, tampilan perbandingan 2D dan 3D, serta halaman depan.
- **Belum diimplementasikan:** Penyesuaian dinamis tengah siklus (`hybrid`) dan `gap-out`, dukungan multi-fase per kelompok, fase pedestrian, implementasi Rust, integrasi kamera/YOLO di lapangan, serta penerapan multi-perangkat di Raspberry Pi (rancangan: [`docs/deployment.md`](docs/deployment.md)).

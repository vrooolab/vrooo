# Kontrak data VROOO (versi 1.0.0)

Kontrak ini mendefinisikan apa yang masuk dan keluar dari **decision engine**. Engine ditulis dulu di TypeScript, lalu mungkin dimigrasikan ke Rust. Karena itu kontrak ditulis sebagai **JSON Schema**, bukan sebagai tipe di satu bahasa. Skema adalah satu sumber kebenaran untuk TypeScript, Rust, simulator, dan perangkat lapangan.

Berkas:

| Berkas | Isi |
|---|---|
| `vrooo.contract.schema.json` | Seluruh tipe, di bawah `$defs` |
| `examples/step-request.example.json` | Contoh satu panggilan (cold start) |
| `examples/step-response.example.json` | Balasan contoh (keluaran engine referensi) |
| `golden/*.request.json`, `golden/*.response.json` | Golden test vectors dari engine referensi TypeScript |
| `tools/validate_schema.py` | Validasi contoh terhadap skema dan uji negatif (butuh paket `jsonschema`) |
| `tools/check_examples.py` | Pemeriksa semantik dan angka (pustaka standar Python) |

Semua nilai masukan di contoh adalah **ilustrasi**, bukan hasil pengukuran. Balasan di `examples/` dan `golden/` adalah keluaran engine referensi.

## 1. Bentuk panggilan

Engine adalah fungsi murni:

```
step(config, state, observation, signal)  ->  { plan, state', diagnostics }
                                          |   { rejected: error, safeAction }
```

```
Perception / Simulator ──Observation──┐
Controller ────────────────Signal─────┼──> Decision Engine ──Plan──> Controller ──> Lampu
Pemanggil ─────────Config, State──────┘                  └─State'─> (disimpan pemanggil)
```

| Tipe | Pengirim | Isi singkat | ODV |
|---|---|---|---|
| `Config` | Pemanggil | Fase, kelompok, bobot, batas, parameter | `PR-*` |
| `Observation` | Perception atau simulator | Antrean dan kedatangan per kelompok per kelas | `DV-01` sampai `DV-04`, `DV-07` |
| `Signal` | Controller | Fase aktif, tahap, waktu berjalan, hijau yang sudah selesai | `DV-05`, `DV-06` |
| `State` | Engine | Ingatan: `λ̂`, sampel antrean, mode, fallback | `DV-04`, `PR-08` |
| `Plan` | Engine | Hijau, kuning, all-red per fase dan merah per kelompok | `OV-01` sampai `OV-05` |
| `Diagnostics` | Engine | Antrean (ekv), kebutuhan hijau, batas bawah dan atas | ODV 13 |

## 2. Prinsip

1. **Fungsi murni.** Engine tidak membaca jam, berkas, atau jaringan. Waktu (`timeMs`) dikirim pemanggil.
2. **State eksplisit.** Semua ingatan ada di `State` yang bisa diserialisasi. Pemanggil menyimpannya (mis. ke disk) dan mengembalikannya apa adanya. Ini memungkinkan pemulihan setelah mati listrik.
3. **Durasi = bilangan bulat milidetik** (K10). Hijau keluaran dibulatkan ke kelipatan `quantumMs`. Besaran pecahan (ekv, laju) memakai IEEE double. Nilai ekv dan laju dibulatkan ke 6 desimal pada tiap penjumlahan dan penyimpanan, agar derau floating point tidak bocor ke keluaran dan hasil lintas bahasa lebih stabil.
4. **Observation membawa hitungan mentah per kelas** (bilangan bulat). Pembobotan ke ekv dilakukan engine dengan `Config.classes`. Dengan begitu bobot bisa disetel tanpa mengubah Perception.
5. **Fase dan kelompok adalah data** (K1). Tidak ada N, S, E, W di dalam kode engine.
6. **Ketat.** Semua objek `additionalProperties: false`. Kesalahan ketik terdeteksi, bukan diabaikan.
7. **Engine hanya mengusulkan.** Controller memeriksa ulang rencana (min green, kuning, all-red, konflik) dan yang menyalakan lampu.
8. **Satu masukan buruk tidak boleh berakibat selamanya.** Penolakan hanya untuk hal yang pulih sendiri atau memang harus diperbaiki pemanggil (bagian 3a).

## 3. Versi

- Format semver `MAYOR.MINOR.PATCH`, ada di setiap pesan (`contractVersion`).
- Perubahan sebelum engine pertama dirilis (`demand.allocationRule` K12, `State.lastPlan`, kode `FEATURE_NOT_IMPLEMENTED` dan `INTERNAL_ERROR`) dilakukan di 1.0.0 tanpa menaikkan versi. Dengan hadirnya engine 0.1.0, aturan semver berlaku penuh mulai sekarang.
- **Mayor** berubah bila ada perubahan yang memutus kompatibilitas.
- **Minor** berubah bila menambah bidang opsional atau nilai enum.
- **Patch** hanya untuk klarifikasi dokumen.
- Karena skema ketat, engine menerima pesan bermayor sama dan **minor tidak lebih baru** dari miliknya. Selain itu ditolak dengan `CONTRACT_VERSION_UNSUPPORTED`.
- `State` membawa `contractVersion` dan `engineVersion`. State dari mayor berbeda ditolak dengan `STATE_INCOMPATIBLE`. Ini juga yang melindungi migrasi TypeScript ke Rust.

## 3a. Penanganan kesalahan

Engine tidak pernah melempar exception ke pemanggil. Ia mengembalikan `StepRejected` dengan `safeAction: "useBasePlan"`.

| Kode | Arti |
|---|---|
| `CONTRACT_VERSION_UNSUPPORTED` | Versi kontrak tidak didukung |
| `CONFIG_INVALID` | Angka tidak sah, atau melanggar aturan SR di bawah |
| `CONFIG_INFEASIBLE` | Tidak ada alokasi yang memenuhi semua batas (ODV 6.3 langkah 1) |
| `OBSERVATION_INVALID` | Angka tidak sah, grup atau kelas tak dikenal, interval kedatangan tidak masuk akal |
| `SIGNAL_INVALID` | Angka tidak sah, fase aktif tak dikenal, atau `cycleIndex` mundur satu (pesan terlambat) |
| `STATE_INCOMPATIBLE` | State rusak, atau tidak cocok dengan versi atau Config. Termasuk Config yang berganti di tengah siklus sehingga rencana berjalan tidak lagi memenuhi `PL-01` sampai `PL-09` |
| `TIME_NOT_MONOTONIC` | `timeMs` sama, atau mundur paling banyak `dataQuality.staleAfterMs` (pesan terlambat) |
| `FEATURE_NOT_IMPLEMENTED` | Fitur ada di kontrak tetapi belum diimplementasikan engine (mis. hybrid, gap-out) |
| `INTERNAL_ERROR` | Kesalahan tak terduga di dalam engine. Engine tetap tidak melempar |

Saat ditolak, pemanggil mempertahankan `State` sebelumnya dan Controller memakai `baseGreenMs`. **Kecuali `STATE_INCOMPATIBLE`:** State itu bisa ditolak terus, jadi pemanggil membuangnya dan mengirim `state: null` pada panggilan berikutnya. Data yang tidak valid (`valid: false`, observasi basi) **bukan** penolakan: engine mengembalikan `Plan` dengan `fallback: true`.

**Angka diperiksa engine.** Struktur pesan tetap divalidasi pemanggil terhadap skema, tetapi semua angka diperiksa ulang engine terhadap batas skema (NaN, tak hingga, negatif, pecahan pada bidang bilangan bulat). Rencana yang melanggar `PL-01` sampai `PL-09` tidak pernah dikembalikan.

**Pemulihan setelah jam atau controller mulai ulang.** Dua keadaan ini tidak ditolak, karena State lama yang dipertahankan akan membuatnya ditolak selamanya:

| Keadaan | Yang dilakukan engine |
|---|---|
| `timeMs` mundur lebih dari `staleAfterMs` (jam disetel ulang, atau satu `timeMs` sebelumnya melompat jauh ke depan) | Sampel dan waktu lama di State dibuang, fallback aktif, pulih setelah `recoverMs`. Rencana siklus berjalan tetap |
| `cycleIndex` mundur lebih dari satu (controller mulai ulang) | Seperti cold start: di tengah siklus memakai baseline sampai siklus berikutnya |

## 4. Aturan semantik (tidak bisa dinyatakan JSON Schema)

Diperiksa engine sebelum menghitung (`validateConfig`) dan oleh `tools/check_examples.py` untuk contoh.

**Config**

| ID | Aturan |
|---|---|
| `SR-01` | Id unik dalam `classes`, `groups`, `phases`, dan lajur di tiap grup |
| `SR-02` | Setiap id grup di fase ada di `groups`. v1: tiap grup dilayani tepat satu fase |
| `SR-03` | `order` adalah permutasi dari seluruh id fase |
| `SR-04` | `G_total = cycleMs − Σ(yellowMs + allRedMs) > 0`, dan `cycleMs` kelipatan `quantumMs` |
| `SR-05` | Per fase: `greenMinMs ≤ baseGreenMs ≤ greenMaxMs`, semuanya kelipatan `quantumMs`. Bila ada, `greenMinDensityMs ≤ greenMaxDensityMs` dan `pedestrianGreenMinMs ≤ baseGreenMs` (baseline adalah rencana fallback, jadi harus aman dengan sendirinya). `yellowMs > 0` |
| `SR-06` | `Σ min ≤ G_total ≤ Σ max`, untuk batas normal dan batas kepadatan |
| `SR-07` | `Σ baseGreenMs = G_total` |
| `SR-08` | `density.enterEkv > density.exitEkv` |
| `SR-09` | `demand.rhoMax` wajib bila model `queueArrivalV2` |
| `SR-10` | Batas bawah efektif (ODV 4.1) tiap fase `≤ greenMaxMs`, dan jumlahnya `≤ G_total` |

**Observation dan Signal terhadap Config**

| ID | Aturan |
|---|---|
| `SR-11` | Himpunan grup observation sama dengan config. Kunci kelas ada di `classes`, dan kelas yang tidak disebut dihitung 0. Kamera yang tidak bisa menghitung harus mengirim `valid: false`, bukan hitungan kosong. `arrivals.toMs > fromMs` dan `toMs ≤ timeMs`. Lajur `signalFree` sudah dikeluarkan Perception |
| `SR-12` | `activePhaseId` dan kunci `completedGreensMs` adalah id fase yang dikenal |

**Plan (invarian keluaran)**

| ID | Aturan |
|---|---|
| `PL-01` | Urutan `phases` sama dengan `config.order` |
| `PL-02` | `Σ(greenMs + yellowMs + allRedMs) = cycleMs` |
| `PL-03` | `startOffsetMs` adalah jumlah kumulatif fase sebelumnya |
| `PL-04` | `greenMs` di antara batas bawah efektif dan `greenMaxMs` |
| `PL-05` | `greenMs` kelipatan `quantumMs` |
| `PL-06` | `deltaFromBaseMs = greenMs − baseGreenMs` |
| `PL-07` | `yellowMs` dan `allRedMs` sama dengan config |
| `PL-08` | `Σ deltaFromBaseMs = 0` |
| `PL-09` | `groupRedMs = cycleMs − greenMs − yellowMs` (bila kelompok dilayani satu fase) |

Controller wajib memeriksa `PL-01` sampai `PL-09` pada setiap `Plan` yang diterima, sebagai pertahanan terhadap kesalahan engine.

## 5. Penyatuan data lapangan dan simulator

Simulator dan Perception mengeluarkan `Observation` yang sama. Perbedaannya hanya `source`. Karena itu engine yang sama berjalan di perangkat dan di situs web, dan percobaan di simulator (termasuk Perception emulator dengan noise) tidak mengubah kontrak.

## 6. Konformansi lintas bahasa

Saat engine dimigrasikan ke Rust, kedua versi harus menghasilkan keluaran yang sama untuk masukan yang sama.

- **Golden test vector** = pasangan `*.request.json` dan `*.response.json` yang dihasilkan oleh **engine referensi TypeScript**. Ada 13 kasus di `golden/` (warm start, tengah siklus, fallback, kepadatan tinggi, model V2 jenuh, aturan alternatif, cold start di tengah siklus, jam disetel ulang, controller mulai ulang, dan empat penolakan), ditambah cold start di `examples/`. Dibangkitkan ulang dengan `node scripts/generate-golden.ts` dari `engine/ts`. Perubahan pada keluaran golden harus ditinjau, bukan diterima otomatis.
- Golden vectors membuktikan bahwa implementasi lain konsisten dengan engine referensi. Kebenaran keputusan lalu lintasnya sendiri belum teruji.
- Bilangan bulat (durasi) harus sama persis. Bilangan pecahan dibandingkan dengan toleransi relatif (usulan `1e-9`).
- Pembangkit tipe dari skema bisa dipakai (mis. `json-schema-to-typescript` untuk TypeScript, `typify` atau sejenisnya untuk Rust). Kecocokannya dengan skema ini belum saya periksa.

## 7. Cakupan v1 dan hal yang belum didefinisikan

- Kelompok dilayani tepat satu fase per siklus (`SR-02`). Belok kanan terproteksi (satu kelompok, beberapa fase) belum didukung oleh batas fairness.
- Fase pedestrian: bidang `pedestrianGreenMinMs` ada, nilainya 0 di v1 (K9).
- Aturan pembagian hijau dipilih lewat `demand.allocationRule` (ODV 6.3, K12). Pembulatan ke `quantumMs` memakai largest remainder dengan seri diputus berdasarkan `order`. Keduanya harus identik di semua implementasi.
- `Config` hanya berganti di batas siklus. Bila berganti di tengah siklus dan rencana berjalan jadi melanggar batas, engine menolak dengan `STATE_INCOMPATIBLE`. All-red 0 diterima, jadi kecukupan waktu pengosongan (`PR-03`) tanggung jawab pembuat `Config`. Pesan khusus untuk pergantian `Config` belum ada.
- Format pesan pada kabel (kemasan biner, bingkai LoRa, dan lain-lain) belum ditetapkan. Kontrak ini hanya mendefinisikan isi logisnya.
- Engine 0.1.0 belum mengimplementasikan hybrid dan gap-out. `hybrid.enabled` atau `hybrid.gapOut.enabled` bernilai true ditolak dengan `FEATURE_NOT_IMPLEMENTED`.
- `Config` dikirim penuh pada tiap panggilan. Untuk lintas proses yang sering, bisa dioptimalkan nanti (mis. rujukan `configId` dan hash).
- Struktur contoh sudah divalidasi terhadap skema memakai `jsonschema` 4.26 (draf 2020-12) lewat `tools/validate_schema.py`, termasuk 15 uji negatif. Validasi dengan pustaka lain (mis. `ajv`) belum dicoba.
- `tools/check_examples.py` memeriksa aturan semantik, invarian rencana, dan angka contoh, yang tidak bisa dinyatakan JSON Schema.

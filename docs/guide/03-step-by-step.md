# 3. Langkah demi langkah

Bagian ini mengikuti data dari awal sampai akhir. Semua angka pada contoh utama dihitung dari kode **(dari kode)**: berkas contoh [`step-request.example.json`](../../contracts/examples/step-request.example.json) dan [`step-response.example.json`](../../contracts/examples/step-response.example.json).

## 3.1 Satu panggilan engine, delapan langkah

Engine dipanggil **sekali per detik** (1 Hz) dengan empat masukan: `config`, `state`, `observation`, `signal`. Fungsinya `step()` di [`engine/ts/src/step.ts`](../../engine/ts/src/step.ts).

| # | Langkah | Fungsi | Bila gagal |
|---|---|---|---|
| 1 | Periksa versi kontrak. Mayor harus 1, minor tidak boleh lebih baru dari engine | `checkVersion` | Ditolak `CONTRACT_VERSION_UNSUPPORTED` |
| 2 | Validasi masukan: semua angka, konfigurasi (SR-01 sampai SR-10), fitur yang belum ada (hybrid dan gap-out), observasi (SR-11), signal (SR-12), kecocokan state dan waktu yang harus naik | `validateConfig`, `checkSupportedFeatures`, `validateObservation`, `validateSignal`, `validateState` | Ditolak, dengan kode dan jalur bidang yang bermasalah |
| 3 | **Serap observasi** ke State: sampel antrean, jendela kedatangan dan `λ̂`, kualitas data, status fallback | `ingest` | Data buruk tidak menolak, tetapi mengaktifkan fallback |
| 4 | Tentukan apakah perlu merencanakan: `lastPlan` kosong, atau `cycleIndex` berubah | di `run` | |
| 5 | **Putuskan** rencana (hanya bila langkah 4 ya) | `decide` | |
| 6 | Bila adaptif: `N_i` median, mode kepadatan, `T_p`, `g_req`, batas efektif, alokasi, pembulatan | `adaptiveDecision` | `CONFIG_INFEASIBLE` bila batas tidak layak |
| 7 | Simpan hasil ke State, susun `Plan`, dan periksa PL-01 sampai PL-09 | `buildPlan`, `planProblems` | Ditolak `STATE_INCOMPATIBLE` bila `Config` berganti di tengah siklus |
| 8 | Kembalikan `{ plan, state, diagnostics }` | | |

Bila langkah 4 menjawab **tidak** (tick di tengah siklus), engine tetap menyerap observasi (langkah 3) tetapi mengembalikan **rencana yang sudah diputuskan** pada awal siklus. Rencana tidak berubah di tengah siklus pada versi ini.

### Tiga cabang pada langkah 5

```
 cold start di tengah siklus? ──ya──▶ rencana baseline (reason cycleStart, fallback = false)
          │ tidak
 fallback aktif? ─────────────ya──▶ rencana baseline (reason fallback, fallback = true)
          │ tidak
          ▼
 keputusan adaptif (langkah 6)
```

## 3.2 Contoh lengkap: panggilan pertama (dari kode)

Konfigurasi contoh: siklus 120 s, empat fase satu arah (U, S, T, B), kuning 3 s, all-red 2 s, hijau minimum 10 s, hijau maksimum 45 s, hijau baseline 25 s per fase, `h` = 2 s/ekv, `L_start` = 2 s. Model `queueArrivalV1`, aturan `proportionalToNeed`.

### Langkah A: observasi masuk (hitungan mentah per kelas)

| Arah | Motor | Mobil | Berat | Jumlah kendaraan |
|---|---|---|---|---|
| U | 12 | 8 | 3 | 23 |
| S | 8 | 5 | 1 | 14 |
| T | 3 | 2 | 0 | 5 |
| B | 2 | 1 | 0 | 3 |

Perception mengirim **hitungan per kelas**, bukan ekv. Pembobotan dilakukan engine memakai bobot di `Config` (motor 0,3, mobil 1, berat 1,3), sehingga bobot dapat disetel tanpa mengubah Perception.

### Langkah B: ubah ke ekv

$$N_i = \sum_c w_c \cdot \text{jumlah}_c$$

| Arah | Perhitungan | `N_i` (ekv) |
|---|---|---|
| U | 12×0,3 + 8×1 + 3×1,3 | **15,5** |
| S | 8×0,3 + 5×1 + 1×1,3 | **8,7** |
| T | 3×0,3 + 2×1 | **2,9** |
| B | 2×0,3 + 1×1 | **1,6** |

Pada panggilan pertama hanya ada satu sampel, jadi median `N_i` sama dengan nilai ini. Jumlah kendaraan U (23) sekitar 1,6 kali S (14), tetapi dalam ekv U sekitar 1,8 kali S (15,5 terhadap 8,7). Selisih ini adalah efek bobot kelas: U memuat lebih banyak kendaraan berat (3 melawan 1), yang membutuhkan waktu pelepasan lebih lama.

### Langkah C: waktu menuju hijau `T_p`

Engine memperkirakan kapan hijau tiap fase mulai memakai **rencana baseline** (menghindari ketergantungan melingkar dengan alokasi yang sedang disusun): fase pertama 0 s, lalu tiap fase menambah `25 + 3 + 2 = 30 s`.

| Fase | `T_p` |
|---|---|
| P1 (U) | 0 s |
| P2 (S) | 30 s |
| P3 (T) | 60 s |
| P4 (B) | 90 s |

Pada panggilan pertama belum ada `λ̂` (jendela kedatangan 10 s belum selesai), sehingga `λ̂` diperlakukan 0 dan `T_p` tidak berpengaruh. `T_p` baru berarti pada siklus berikutnya.

### Langkah D: kebutuhan hijau

$$g_{req,p} = L_{start} + h \cdot \hat N_p$$

Dengan `λ̂ = 0`, `N̂_p = N_i`:

| Fase | Perhitungan | `g_req` |
|---|---|---|
| P1 | 2 s + 2 s × 15,5 | **33,0 s** |
| P2 | 2 s + 2 s × 8,7 | **19,4 s** |
| P3 | 2 s + 2 s × 2,9 | **7,8 s** |
| P4 | 2 s + 2 s × 1,6 | **5,2 s** |

Artinya: butuh 33 s agar antrean 15,5 ekv bisa dikosongkan pada laju 1 ekv per 2 s, ditambah 2 s waktu start-up.

### Langkah E: batas efektif

Tiap fase: `lo` = 10 s (hijau minimum; batas keadilan pada κ = 1,5 tidak mengikat), `hi` = 45 s. Anggaran hijau `G_total = 120 − 4×5 = 100 s`. Syarat kelayakan: `Σlo = 40 s ≤ 100 s ≤ Σhi = 180 s`. Terpenuhi.

### Langkah F: alokasi `proportionalToNeed`

Cari satu pengali `s` sehingga $\sum_p \text{clamp}(s \cdot r_p,\ lo_p,\ hi_p) = 100\ \text{s}$:

| Fase | `s × g_req` (s = 1,6544) | Setelah dibatasi `[10, 45]` |
|---|---|---|
| P1 | 54,6 | **45,0** (kena `hi`) |
| P2 | 32,1 | 32,1 |
| P3 | 12,9 | 12,9 |
| P4 | 8,6 | **10,0** (kena `lo`) |
| Jumlah | | **100,0** |

Pengali `s` mencapai angka itu karena fase U terpotong di 45 s, sehingga sisa anggaran dibagi ke tiga fase lain, sementara fase B ditahan di minimumnya. Rumus dan sifat-sifatnya ada di [04](04-formulas.md).

### Langkah G: pembulatan ke kuantum 1 s

Hijau kontinu `45; 32,0956; 12,9044; 10` dibulatkan ke bawah menjadi `45; 32; 12; 10` (jumlah 99 s). Sisa 1 kuantum diberikan ke fase dengan pecahan terbesar, yaitu P3 (0,9044). Hasil akhir:

| Fase | Hijau akhir | Selisih terhadap baseline 25 s |
|---|---|---|
| P1 (U) | **45 s** | +20 |
| P2 (S) | **32 s** | +7 |
| P3 (T) | **13 s** | −12 |
| P4 (B) | **10 s** | −15 |

Jumlah selisih = 0, karena total tetap.

### Langkah H: susun Plan

Awal hijau tiap fase dihitung kumulatif (hijau + kuning + all-red fase sebelumnya):

| Fase | `startOffsetMs` | Hijau | Kuning | All-red | Selesai |
|---|---|---|---|---|---|
| P1 | 0 | 45 | 3 | 2 | 50 |
| P2 | 50 | 32 | 3 | 2 | 87 |
| P3 | 87 | 13 | 3 | 2 | 105 |
| P4 | 105 | 10 | 3 | 2 | 120 |

Merah per arah `R_i = C − g − Y`: U 72 s, S 85 s, T 104 s, B 107 s.

Diagnostics ikut mencatat `g_req`, batas bawah dan atas, `N_i`, dan catatan seperti "Aturan proportionalToNeed, pengali s = 1.654412".

## 3.3 Detik demi detik dalam satu siklus

| Tick | Yang dilakukan engine |
|---|---|
| Awal siklus (`cycleIndex` naik) | Menyerap observasi, **memutuskan rencana**, menyimpannya, mengembalikan `Plan` baru |
| Tick lain dalam siklus | Menyerap observasi (sampel antrean, jendela kedatangan, EMA, kualitas data), lalu mengembalikan `Plan` yang sama |

Karena itu observasi di tengah siklus tidak mengubah lampu pada siklus berjalan, tetapi **memengaruhi keputusan siklus berikutnya** lewat `λ̂`, sampel antrean, dan status fallback.

### Bagaimana `λ̂` terbentuk

Kedatangan dihitung pada garis hulu `Z1` tiap detik, dikumpulkan dalam jendela 10 s:

| Jendela | Kedatangan terkumpul | `λ` mentah | `λ̂` |
|---|---|---|---|
| 1 | 10 ekv dalam 10 s | 1,0 ekv/s | 1,0 (jendela pertama: apa adanya) |
| 2 | 20 ekv dalam 10 s | 2,0 ekv/s | `α×2 + (1−α)×1` = **1,2835** dengan `α = 1 − exp(−10/30) = 0,2835` **(dari kode)** |

Jendela dimulai ulang bila ada tick yang tidak valid. `λ̂` lama dipertahankan, hanya jendela kumpulannya yang dikosongkan.

## 3.4 Bila data buruk: fallback

Engine menganggap sebuah kelompok **tidak valid** pada suatu tick bila: Perception menandai `valid: false`, atau antrean melonjak tidak masuk akal (selisih terhadap sampel sebelumnya lebih dari `maxQueueJumpEkv`). Celah antar observasi lebih dari `staleAfterMs` juga memicu fallback.

Contoh urutan **(dari tes `step.test.ts`)**, `recoverMs` = 10 s:

| Waktu | Kejadian | Keadaan |
|---|---|---|
| 60 s | Panggilan pertama, semua valid | Rencana adaptif |
| 61 s | Kelompok S melaporkan tidak valid | Fallback **aktif** (sejak 61 s). Rencana berjalan tidak berubah |
| 62 s | Siklus baru dimulai. S valid lagi, tetapi baru mulai masa pemulihan | Masih fallback. Rencana siklus ini = **baseline**, `reason: fallback` |
| 63 sampai 71 s | Semua valid terus | Masih fallback (belum 10 s) |
| 72 s | 10 s sejak mulai pulih | Fallback **berhenti**. Siklus baru berikutnya kembali adaptif |

Aturan inti: **perpindahan hanya berlaku pada batas siklus**. Rencana yang sedang berjalan tidak dibongkar di tengah siklus. Pada rencana fallback, `mode` selalu `normal` dan hijau sama dengan `baseGreenMs`.

Jam yang mundur lebih dari `staleAfterMs` diperlakukan sama seperti celah data: sampel lama dibuang, fallback aktif, lalu pulih setelah `recoverMs`. Bila `cycleIndex` mundur lebih dari satu, controller dianggap mulai ulang dan engine mengikuti cabang cold start.

## 3.5 Bila konfigurasi tidak layak: ditolak

Contoh: semua fase diberi `greenMinDensityMs = 30 s`. Jumlah minimum 120 s melebihi anggaran 100 s. Engine mengembalikan:

```json
{ "status": "rejected", "error": { "code": "CONFIG_INFEASIBLE", "message": "SR-10: mode highDensity: ...", "path": "config.phases" }, "safeAction": "useBasePlan" }
```

Engine **tidak pernah melempar exception**. Pemanggil mempertahankan State sebelumnya (kecuali `STATE_INCOMPATIBLE`, yang State-nya dibuang), dan Controller memakai rencana baseline. Daftar kode kesalahan ada di [`contracts/README.md`](../../contracts/README.md).

## 3.6 Dari sisi Controller dan lampu

Di simulator ([`signal.ts`](../../simulator/src/signal.ts), [`live.ts`](../../simulator/src/live.ts)), alurnya tiap detik:

1. **Perception** membuat `Observation` dari keadaan lalu lintas.
2. **Controller** (`FixedController` atau `EngineController`) memberi rencana.
3. Pada awal siklus, bila rencana berasal dari engine, **Safety** memeriksa invarian PL-01 sampai PL-09 (`planProblems`). Bila ada pelanggaran, dipakai rencana baseline dan penghitung `safetyRejections` bertambah.
4. Rencana yang diterima **diadopsi** untuk siklus itu. Dari rencana ini diturunkan **jendela layanan** tiap kelompok: dari awal hijau sampai akhir hijau ditambah perpanjangan (`min(e, kuning + all-red)`), karena kendaraan masih sempat lewat di awal kuning.

## 3.7 Satu langkah simulator (100 ms)

Urutan di `LiveSimulation.step()`:

1. Untuk tiap kelompok: kendaraan yang melewati `Z1` masuk daftar mendekat, yang sudah tiba di ekor antrean masuk antrean, lalu antrean dilepas bila ada jendela layanan terbuka.
2. Bila jendela layanan baru saja menutup, catat sisa antrean (residual).
3. Bila ini kelipatan 1 detik: sampel panjang antrean, dan (selain detik terakhir) jalankan Perception, Controller, Safety, adopsi rencana bila awal siklus.
4. Majukan waktu 100 ms.

Detail model antrean dan pelepasan ada di [04](04-formulas.md), bagian model antrean simulator.

## 3.8 Menjalankan sendiri

Dari akar repositori (butuh Node 24; `npm install` sekali di `engine/ts`):

```bash
cd engine/ts && npm install && npm test
```

```bash
cd simulator && npm test
```

```bash
cd simulator && node scripts/run-experiment.ts --seeds=10
```

```bash
cd web/2d && npm start
```

Perintah terakhir membangun lalu melayani tampilan 2D di `http://127.0.0.1:5173/`. Untuk membaca layarnya, lanjut ke [05](05-reading-the-2d-simulator.md). Versi 3D-nya ada di [`web/3d`](../../web/3d/README.md).

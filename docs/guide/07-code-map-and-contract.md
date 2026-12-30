# 7. Peta kode dan kontrak

Bagian ini untuk pengembang: ke mana mencari sesuatu, bagaimana data mengalir, dan cara mengubah atau menambah dengan aman.

## 7.1 Ketergantungan antar modul

```
contracts  ◀──  engine/ts  ◀──  simulator  ◀──  web
 (skema)         (step)          (LiveSimulation)   (tampilan)
```

- `engine/ts` hanya bergantung pada kontrak (tipenya ditulis tangan mengikuti skema).
- `simulator` mengimpor engine lewat jalur relatif (`../../engine/ts/src/index.ts`).
- `web/2d` dan `web/3d` masing-masing mengimpor simulator, dan dikompilasi ke `dist/` di foldernya (hasil build, tidak diedit tangan).
- Arahnya satu: **engine tidak pernah bergantung pada simulator atau tampilan**.

## 7.2 Engine (`engine/ts/src`)

| Berkas | Isi | Fungsi kunci |
|---|---|---|
| [`step.ts`](../../engine/ts/src/step.ts) | Alur satu panggilan | `step`, `decide`, `baselineDecision`, `adaptiveDecision` |
| [`validate.ts`](../../engine/ts/src/validate.ts) | Versi kontrak dan aturan SR | `checkVersion`, `validateConfig`, `validateObservation`, `validateSignal`, `validateState`, `checkSupportedFeatures` |
| [`state.ts`](../../engine/ts/src/state.ts) | Menyerap observasi ke State | `initState`, `ingest`, `groupQueueEkv` |
| [`demand.ts`](../../engine/ts/src/demand.ts) | ekv, kebutuhan hijau, mode, EMA | `toEkv`, `requiredGreenMs`, `selectMode`, `emaAlpha` |
| [`bounds.ts`](../../engine/ts/src/bounds.ts) | Anggaran dan batas hijau efektif | `greenBudget`, `phaseBounds` |
| [`allocate.ts`](../../engine/ts/src/allocate.ts) | Alokasi dan pembulatan | `solveProportional`, `allocateExcess`, `allocateGreens`, `roundLargestRemainder` |
| [`plan.ts`](../../engine/ts/src/plan.ts) | Menyusun Plan dari State | `buildPlan` |
| [`invariants.ts`](../../engine/ts/src/invariants.ts) | Invarian rencana PL-01 sampai PL-09 | `planProblems` |
| [`num.ts`](../../engine/ts/src/num.ts) | Alat numerik | `round6`, `ceilTo`, `clamp`, `median`, `sum` |
| [`types.ts`](../../engine/ts/src/types.ts) | Tipe, mencerminkan skema | |
| [`version.ts`](../../engine/ts/src/version.ts) | Versi engine dan kontrak | |
| [`index.ts`](../../engine/ts/src/index.ts) | Pintu masuk publik | `step`, `planProblems`, `phaseBounds`, dan lain-lain |

### Aturan gaya kode engine

- **Fungsi murni.** Tanpa membaca jam, berkas, jaringan. Waktu datang dari masukan (`timeMs`).
- **State eksplisit.** Seluruh ingatan ada di `State` yang dapat diserialisasi, dikembalikan ke pemanggil.
- **Durasi bilangan bulat milidetik**; ekv dan laju memakai IEEE double dan dibulatkan 6 desimal.
- **Tidak pernah melempar.** Kesalahan dikembalikan sebagai `StepRejected`.
- **Subset TypeScript yang mudah dipindah ke Rust.** Tanpa `enum`, `namespace`, pewarisan, atau parameter property. Memakai union terdiskriminasi dan data immutable. Node menjalankan berkas `.ts` langsung (type stripping), tanpa langkah build.

## 7.3 Simulator (`simulator/src`)

| Berkas | Isi |
|---|---|
| [`live.ts`](../../simulator/src/live.ts) | `LiveSimulation`: simulasi yang dapat dilangkahkan. Satu-satunya loop simulasi |
| [`sim.ts`](../../simulator/src/sim.ts) | `runSimulation`: menjalankan `LiveSimulation` sampai selesai |
| [`traffic.ts`](../../simulator/src/traffic.ts) | Model antrean: `advanceGroup` |
| [`signal.ts`](../../simulator/src/signal.ts) | `SignalExecutor`: menjalankan rencana per siklus, jendela layanan, `lightAt`, `signalAt` |
| [`perception.ts`](../../simulator/src/perception.ts) | `PerceptionEmulator`: keadaan sebenarnya menjadi `Observation`, dengan derau |
| [`controllers.ts`](../../simulator/src/controllers.ts) | `FixedController`, `EngineController`, `planFromGreens` |
| [`demand.ts`](../../simulator/src/demand.ts) | `generateVehicles`, `trueWeights` |
| [`webster.ts`](../../simulator/src/webster.ts) | `websterPlan`, `equalGreens` |
| [`setup.ts`](../../simulator/src/setup.ts) | `buildSetup`: baseline dan `Config` engine per skenario |
| [`scenarios.ts`](../../simulator/src/scenarios.ts) | Enam skenario, `DEFAULT_TRAFFIC` |
| [`metrics.ts`](../../simulator/src/metrics.ts) | `MetricsCollector`, `snapshot`, `RunMetrics` |
| [`experiment.ts`](../../simulator/src/experiment.ts) | `runExperiment`, `DEFAULT_SPECS`, `makeController`, `renderReport` |
| [`stats.ts`](../../simulator/src/stats.ts) | `mean`, `sd`, `ci95`, `summarize` |
| [`rng.ts`](../../simulator/src/rng.ts) | PRNG deterministik dan sebaran |
| [`types.ts`](../../simulator/src/types.ts) | `Scenario`, `TrafficParams`, `Vehicle` |

Aliran satu simulasi:

```
generateVehicles(seed) ─▶ GroupSim (model antrean)
                              │
        PerceptionEmulator ◀──┘ ──▶ Observation ──▶ Controller ──▶ Plan
                                                        │
                        SignalExecutor ◀── Safety (planProblems) ◀┘
                              │
                     jendela layanan ──▶ GroupSim
```

## 7.4 Tampilan (`web/2d` dan `web/3d`)

Tampilan 2D (`web/2d/src`):

| Berkas | Isi |
|---|---|
| [`main.ts`](../../web/2d/src/main.ts) | Kontrol, loop animasi, panel metrik, batang rencana, kalimat perbandingan |
| [`render.ts`](../../web/2d/src/render.ts) | Menggambar persimpangan, kendaraan, lampu, label |
| [`chart.ts`](../../web/2d/src/chart.ts) | Grafik garis |
| [`serve.mjs`](../../web/2d/serve.mjs) | Server statis tanpa dependensi (127.0.0.1) |

Tampilan 3D (`web/3d/src`) merekam satu jam simulasi di Web Worker, lalu memutarnya ulang. Halaman playground menjalankannya langsung dan menerima kendaraan dari pengunjung. Peta berkasnya ada di [`web/3d/README.md`](../../web/3d/README.md#berkas).

Tampilan tidak menghitung apa pun yang memengaruhi lalu lintas. Ia membaca `LiveSimulation` dan menggambar.

## 7.5 Kontrak data

Lima tipe utama, ditambah `Diagnostics` dan pembungkus `StepRequest` serta `StepResponse`. Definisi lengkap: [`vrooo.contract.schema.json`](../../contracts/vrooo.contract.schema.json). Aturan semantik dan invarian: [`contracts/README.md`](../../contracts/README.md).

| Tipe | Pengirim | Isi singkat |
|---|---|---|
| `Config` | Pemanggil | Fase, kelompok, kelas dan bobot, batas, parameter |
| `Observation` | Perception | Per kelompok: `queue` (hitungan per kelas), `arrivals` (hitungan per kelas pada `[fromMs, toMs)`), `valid` |
| `Signal` | Controller | `cycleIndex`, `cycleElapsedMs`, fase aktif, tahap, hijau yang sudah selesai |
| `State` | Engine | Sampel antrean, `λ̂`, mode, fallback, hijau terakhir, metadata rencana |
| `Plan` | Engine | Per fase: hijau, kuning, all-red, `startOffsetMs`, selisih terhadap baseline. Per kelompok: merah |

**Bentuk satu panggilan:**

```
step(config, state, observation, signal)  →  { status: "ok", plan, state', diagnostics }
                                          |  { status: "rejected", error, safeAction: "useBasePlan" }
```

**Contoh `Observation` untuk satu kelompok (ilustrasi):**

```json
{ "groupId": "N",
  "queue":    { "motorcycle": 12, "car": 8, "heavy": 3 },
  "arrivals": { "fromMs": 59000, "toMs": 60000, "counts": { "motorcycle": 1, "car": 1, "heavy": 0 } },
  "valid": true }
```

**Prinsip kontrak:**
- Semua objek ketat (`additionalProperties: false`): salah ketik terdeteksi.
- Observation membawa **hitungan mentah per kelas**; bobot ada di `Config`.
- **Versi** `mayor.minor.patch`. Engine menerima mayor yang sama dan minor yang tidak lebih baru dari miliknya. Perubahan yang memutus kompatibilitas menaikkan mayor.
- Aturan semantik yang tidak bisa dinyatakan skema (SR-01 sampai SR-12) diperiksa engine. Invarian rencana (PL-01 sampai PL-09) diperiksa Controller.

## 7.6 Golden vectors

Pasangan `*.request.json` dan `*.response.json` di [`contracts/golden/`](../../contracts/golden/) (13 kasus) ditambah contoh cold start di [`contracts/examples/`](../../contracts/examples/). Dibangkitkan oleh engine TypeScript. Tujuannya agar **implementasi lain** (rencana: Rust) bisa membuktikan bahwa ia menghasilkan keluaran yang sama untuk masukan yang sama (bilangan bulat persis sama, pecahan dengan toleransi relatif 1e-9).

Membangkitkan ulang (dari `engine/ts`):

```bash
npm run golden
```

Perubahan pada keluaran golden **harus ditinjau**, bukan diterima otomatis: ia berarti perilaku engine berubah.

## 7.7 Pengujian

| Lapisan | Perintah | Isi |
|---|---|---|
| Engine | `cd engine/ts && npm test` | 79 tes: alokasi (termasuk sifat acak), demand, validasi, masukan rusak dan pemulihan, alur `step`, simulasi acak, golden |
| Simulator | `cd simulator && npm test` | 38 tes: rng, demand, model antrean, Webster, sinyal, persepsi, kekekalan kendaraan, determinisme, `LiveSimulation`, eksperimen |
| Tipe | `npm run typecheck` (di engine, simulator, atau web) | `tsc --noEmit` mode strict |
| Skema | `python contracts/tools/validate_schema.py` | Contoh dan golden terhadap skema, plus uji negatif (butuh paket `jsonschema`) |
| Semantik | `python contracts/tools/check_examples.py` | SR, PL, dan hitung ulang alokasi dengan implementasi Python terpisah |
| CI | [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) | Menjalankan semuanya di GitHub |

Sifat yang diuji secara acak: jumlah hijau selalu pas anggaran, semua hijau dalam batas dan kelipatan kuantum, hasil kontinu dan monoton, state aman dibolak-balik lewat JSON.

## 7.8 Cara mengubah atau menambah

### Mengubah parameter (tanpa mengubah kode)

Parameter ada di `Config`. Untuk simulator, `buildSetup` ([`setup.ts`](../../simulator/src/setup.ts)) menyusunnya dari `SetupOptions`. Contoh yang bisa diubah: `minGreenMs`, `maxCycleMs`, `fairness`, `arrival`, `demandModel`, `allocationRule`, `engineWeightError`, `uniformWeights`.

### Menambah bidang ke `Config`

1. Tambahkan ke skema (`contracts/vrooo.contract.schema.json`).
2. Tambahkan ke `engine/ts/src/types.ts`.
3. Tambahkan aturan di `validate.ts` bila ada syarat semantik, dan catat di `contracts/README.md`.
4. Gunakan di engine.
5. Perbarui contoh dan bangkitkan ulang golden. Naikkan versi kontrak sesuai aturan semver.
6. Perbarui `docs/ODV.md` (variabel dan keputusan) dan panduan bila perlu.

### Menambah aturan alokasi atau model kebutuhan

Tambahkan nilai ke enum di skema dan `types.ts`, implementasikan di `allocate.ts` atau `demand.ts`, tambahkan tes (sifat acak untuk alokasi), tambahkan entri ablation di `experiment.ts`.

### Menambah skenario atau ablation

Lihat [06, bagian 6.7](06-experiments-and-results.md).

### Mengimplementasikan hybrid atau gap-out

Saat ini `hybrid.enabled` dan `hybrid.gapOut.enabled` ditolak (`FEATURE_NOT_IMPLEMENTED`). Rancangannya ada di [`ODV.md` bagian 6.4](../ODV.md). Perubahan yang diperlukan: titik keputusan di tengah fase di `step.ts`, penghitungan sisa anggaran fase yang belum dilayani, serta pembatas langkah dan histeresis.

### Migrasi engine ke bahasa lain

Tulis implementasi baru yang lolos seluruh golden vectors dan tes sifat. Kontrak dan golden tidak bergantung pada bahasa. Jaga durasi tetap bilangan bulat dan pembulatan 6 desimal agar hasilnya sama.

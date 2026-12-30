# @vrooo/engine (TypeScript)

Decision engine VROOO. Fungsi murni sesuai kontrak di [`../../contracts`](../../contracts/README.md), rumus di [`../../docs/ODV.md`](../../docs/ODV.md).

```ts
import { step } from "./src/index.ts";

const response = step({ contractVersion: "1.0.0", config, state, observation, signal });
// response.status === "ok"       -> { plan, state, diagnostics }
// response.status === "rejected" -> { error, safeAction: "useBasePlan" }
```

Engine tidak membaca jam, berkas, atau jaringan, dan tidak pernah melempar exception. Pemanggil menyimpan `state` dan mengembalikannya pada panggilan berikutnya.

## Menjalankan

Butuh Node 24 atau lebih baru. Node menjalankan berkas `.ts` langsung (type stripping), jadi **tidak ada dependensi saat dijalankan dan tidak ada langkah build**. `typescript` dan `@types/node` hanya dipakai untuk pemeriksaan tipe (devDependencies).

```bash
cd engine/ts
npm install                          # sekali, untuk typecheck
npm run typecheck                    # tsc --noEmit (strict)
npm test                             # 79 tes
npm run golden                       # bangkitkan ulang golden vectors di contracts/golden
```

## Isi

| Berkas | Isi |
|---|---|
| `src/types.ts` | Tipe, mencerminkan skema kontrak (ditulis tangan) |
| `src/validate.ts` | Versi kontrak, aturan semantik SR-01 sampai SR-12, kecocokan State |
| `src/numbers.ts` | Semua angka masukan terhadap batas skema (NaN, negatif, pecahan) |
| `src/state.ts` | Menyerap Observation: median antrean, EMA lambda-hat, kualitas data, fallback |
| `src/demand.ts` | ekv, kebutuhan hijau (queueOnly, V1, V2), histeresis mode kepadatan |
| `src/bounds.ts` | Batas hijau efektif (ODV 4.1) dan anggaran hijau |
| `src/allocate.ts` | Alokasi `proportionalToNeed` (eksak lewat titik patah), `excessOverMinimum`, pembulatan largest remainder |
| `src/plan.ts` | Menyusun Plan dari State |
| `src/invariants.ts` | Invarian PL-01 sampai PL-09, diperiksa sebelum Plan dikembalikan |
| `src/step.ts` | Alur satu panggilan |
| `test/` | Tes unit, properti acak, simulasi acak, dan golden |
| `scripts/generate-golden.ts` | Membangkitkan golden vectors |

## Alur `step`

1. Periksa versi kontrak, `Config` (SR-01 sampai SR-10), fitur yang didukung, `Observation`, `Signal`, dan `State`.
2. Serap Observation ke State (sampel antrean, jendela kedatangan, kualitas data, fallback).
3. Bila siklus baru (atau cold start): putuskan rencana.
   - Cold start di tengah siklus: baseline sampai siklus berikutnya.
   - Fallback aktif: baseline (`reason: fallback`).
   - Selain itu: adaptif (mode kepadatan, kebutuhan hijau, alokasi).
4. Tick di tengah siklus mengembalikan rencana yang sudah diputuskan.
5. Rencana diperiksa terhadap PL-01 sampai PL-09 sebelum dikembalikan.

Jam yang mundur jauh dan controller yang mulai ulang tidak ditolak, tetapi dipulihkan lewat fallback atau cold start. Aturannya di [`contracts/README.md`](../../contracts/README.md) bagian 3a.

## Gaya kode

Ditulis dalam subset TypeScript yang mudah dipindahkan ke Rust: tanpa `enum`, `namespace`, pewarisan, atau parameter property, dengan union terdiskriminasi, data immutable, durasi bilangan bulat milidetik, dan hasil eksplisit alih-alih exception.

## Belum ada atau belum teruji

- **Hybrid dan gap-out** (K5 tahap 2 dan 3) ditolak dengan `FEATURE_NOT_IMPLEMENTED`.
- **Kelompok yang dilayani lebih dari satu fase** ditolak (SR-02).
- **Fase pedestrian** belum ada (K9). Bidang `pedestrianGreenMinMs` sudah ikut dalam batas bawah.
- **Validasi struktur** terhadap JSON Schema bukan tugas engine, kecuali angkanya. Pemanggil harus memvalidasinya (`contracts/tools/validate_schema.py` melakukannya untuk contoh dan golden).
- `T_p` (waktu menuju hijau) pada saat perencanaan awal siklus dihitung dari **rencana baseline**, bukan dari rencana yang sedang disusun, untuk menghindari ketergantungan melingkar.
- Belum diuji pada simulasi lalu lintas. Tes saat ini membuktikan engine konsisten dengan spesifikasi, bukan bahwa spesifikasinya menghasilkan keputusan lalu lintas yang baik.

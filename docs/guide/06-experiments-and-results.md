# 6. Eksperimen dan hasil

Bagian ini menjelaskan bagaimana eksperimen dirancang, cara membaca laporannya, ringkasan hasil, dan **apa yang boleh dan tidak boleh disimpulkan**. Laporan lengkapnya ada di [`research/results/baseline-vs-adaptive.md`](../../research/results/baseline-vs-adaptive.md) (dan datanya di berkas `.json` di folder yang sama).

> Semua hasil berasal dari **simulator buatan sendiri** dengan parameter asumsi. Hasil ini bukan bukti kinerja di dunia nyata.

## 6.1 Pertanyaan yang dijawab

1. Apakah engine adaptif lebih baik daripada lampu fixed-time yang **disetel baik** (Webster)?
2. Pada kondisi lalu lintas apa keunggulannya muncul?
3. Apakah keunggulan itu dibayar dengan ketidakadilan antar arah?
4. Komponen mana yang berkontribusi (antrean saja, kedatangan, bobot kelas, aturan alokasi)?

## 6.2 Desain

### Skenario

Satu jam simulasi, pemanasan 5 menit dikeluarkan dari statistik. Arus dalam ekv/jam untuk U, S, T, B:

| Skenario | Pola | Rata-rata arus | `Y` | Siklus Webster |
|---|---|---|---|---|
| `normal` | Stabil | 500, 400, 300, 200 | 0,78 | 157 s (hijau 49/39/29/20) |
| `heavy` | Normal × 1,12 | 560, 448, 336, 224 | 0,87 | 180 s (dibatasi) |
| `uneven` | Satu arah dominan | 800, 250, 150, 100 | 0,72 | 126 s (65/21/12/8) |
| `surge` | Normal, U × 1,8 pada menit 20 sampai 30 | U ≈ 567, lainnya normal | 0,82 | 180 s (dibatasi) |
| `fluctuating` | Tiap arah berosilasi ±50 persen, periode 6 sampai 10 menit | Rata-rata sama dengan normal | 0,78 | 159 s |
| `shift` | N/S padat 30 menit pertama, E/W padat 30 menit kedua | 425, 350, 375, 400 | 0,86 | 180 s (dibatasi) |

`Y` adalah jumlah rasio arus kritis. "Dibatasi" berarti rumus Webster menghasilkan siklus lebih dari 180 s sehingga dipotong di 180 s.

### Kontroler yang dibandingkan

| ID | Arti | Peran |
|---|---|---|
| `B0a` | Fixed-time, hijau sama rata | Pembanding **lemah** |
| `B0b` | Fixed-time, Webster pada arus rata-rata skenario | Pembanding **utama**. Mengetahui arus rata-rata dengan tepat, jadi kuat |
| `A1` | Engine, hanya antrean (`queueOnly`) | Ablation: apakah kedatangan membantu? |
| `A2` | Engine, antrean + kedatangan (V1) | Konfigurasi bawaan |
| `A3` | Engine, model V2 (dengan utilisasi) | Ablation: apakah koreksi utilisasi membantu? |
| `A7` | Seperti A2 tetapi semua bobot kelas = 1 | Ablation: apakah bobot kelas membantu? |
| `A8` | Seperti A2 dengan aturan `excessOverMinimum` | Ablation: aturan alokasi lama |

`B0c` (rencana nyata di lokasi) belum dipakai karena belum ada data lokasi. Semua kontroler memakai **siklus yang sama** dengan Webster, sehingga selisih hasil berasal dari pembagian hijau.

### Parameter yang dipakai

| Kelompok | Nilai |
|---|---|
| Kelas kendaraan | Motor: headway 0,6 s, pangsa 60 persen. Mobil: 2,0 s, 33 persen. Berat: 2,6 s, 7 persen |
| Variasi headway | σ lognormal 0,25 |
| Start-up lost time | 2 s |
| Perpanjangan hijau efektif | 2 s |
| Kuning, all-red | 3 s, 2 s |
| Waktu tempuh garis hulu ke ekor antrean | 8 s |
| Hijau minimum | 8 s |
| Siklus minimum, maksimum | 40 s, 180 s |
| Batas keadilan | `κ` = 1,5 (praktis tidak mengikat), `minGreenFraction` = 0,5 |
| Jendela kedatangan, `τ` EMA | 10 s, 60 s |
| Jendela median antrean | 3 s |
| Ambang kepadatan (masuk, keluar) | 60 ekv, 40 ekv |
| Kualitas data | basi 3 s, pulih 10 s, lonjakan 25 ekv |
| Persepsi | Sempurna |

Bobot ekv yang diyakini engine sama dengan nilai sebenarnya (motor 0,3, mobil 1, berat 1,3), kecuali pada `A7`.

### Common random numbers

Kendaraan, waktu tibanya, dan headway pelepasan tiap kendaraan dibangkitkan **sebelum simulasi** dari seed. Pada seed yang sama semua kontroler menghadapi lalu lintas yang persis sama. Dengan begitu selisih antar kontroler tidak tercampur dengan keberuntungan lalu lintas.

## 6.3 Cara membaca laporan

Setiap skenario punya satu tabel. Satu baris per kontroler. Rata-rata dihitung antar seed.

| Kolom | Arti |
|---|---|
| **Tunggu rata-rata (s)** | Rata-rata waktu tunggu antar seed, dengan setengah lebar selang kepercayaan 95 persen setelah tanda ± |
| **vs B0b** | Perubahan relatif rata-rata tunggu terhadap `B0b`. Negatif berarti lebih baik. Bila selang kepercayaan selisih berpasangan memuat nol, ditandai "(tidak signifikan)" |
| **P95 (s)** | Persentil ke-95 waktu tunggu |
| **Maks (s)** | Waktu tunggu terbesar |
| **Henti/kend** | Bagian kendaraan yang berhenti sedikitnya 1 s |
| **Lewat/jam** | Throughput |
| **Selisih tunggu antar arah (s)** | `ΔW`: tunggu rata-rata terbesar dikurangi terkecil antar arah |
| **Jain** | Keseragaman antar arah. 1 berarti sama |
| **Merah maks (s)** | Merah terpanjang yang diterapkan |
| **Belum terlayani** | Kendaraan yang masih menunggu saat simulasi berakhir |

Aturan baca cepat:
- Bandingkan dulu **vs B0b**. `B0a` hanya untuk melihat betapa buruknya pembagian sama rata.
- Bila "vs B0b" bertanda tidak signifikan, **jangan** menyebutnya lebih baik atau lebih buruk.
- Lihat **P95**, **Selisih antar arah**, dan **Jain** untuk keadilan dan ekor, bukan hanya rata-rata.
- Lihat **Belum terlayani**: bila sangat besar, rata-rata tunggu meremehkan kenyataan (penyensoran).

## 6.4 Ringkasan hasil (10 seed, engine 0.1.0)

### Perubahan rata-rata tunggu terhadap `B0b`

Negatif berarti lebih baik. **Tebal** berarti selang kepercayaan 95 persen tidak memuat nol.

| Kontroler | `normal` | `heavy` | `uneven` | `surge` | `fluctuating` | `shift` |
|---|---|---|---|---|---|---|
| `B0a` sama rata | **+166,8%** | **+135,3%** | **+682,0%** | **+110,6%** | **+142,4%** | +1,3% |
| `A1` hanya antrean | **+9,0%** | +3,3% | **−17,7%** | **−9,4%** | +1,8% | **−61,0%** |
| `A2` antrean + kedatangan | −4,4% | −3,3% | **+8,0%** | **−14,8%** | −4,2% | **−62,5%** |
| `A3` model V2 | −4,8% | −5,5% | **−14,5%** | **−16,7%** | −5,5% | **−62,5%** |
| `A7` tanpa bobot kelas | −5,1% | −3,8% | +6,2% | **−13,9%** | −3,4% | **−62,7%** |
| `A8` aturan lama | +4,4% | +1,0% | **+22,8%** | −8,7% | +1,5% | **−61,6%** |

### Keadilan dan ekor: `B0b` dibanding `A2`

| Skenario | P95 `B0b` | P95 `A2` | Selisih antar arah `B0b` | Selisih `A2` | Jain `B0b` | Jain `A2` |
|---|---|---|---|---|---|---|
| `normal` | 160,9 s | 141,2 s | 45,2 s | 14,0 s | 0,95 | 0,99 |
| `heavy` | 254,0 s | 201,1 s | 98,4 s | 15,7 s | 0,92 | 1,00 |
| `uneven` | 210,3 s | 119,2 s | 156,8 s | 12,8 s | 0,74 | 0,99 |
| `surge` | 308,0 s | 208,7 s | 96,7 s | 18,1 s | 0,91 | 0,99 |
| `fluctuating` | 197,3 s | 164,9 s | 53,8 s | 11,1 s | 0,95 | 1,00 |
| `shift` | 1122,6 s | 329,2 s | 489,8 s | 65,9 s | 0,87 | 0,98 |

## 6.5 Apa yang bisa disimpulkan

1. **Pembagian sama rata sangat buruk**, seperti diperkirakan. Itu sebabnya baseline utama adalah Webster.
2. **Pada arus stabil, rata-rata tunggu engine tidak berbeda nyata dari Webster** (`normal`, `heavy`, `fluctuating`). Webster dioptimalkan persis untuk kondisi itu.
3. **Keunggulan jelas muncul pada arus yang berubah**: `shift` (sekitar −62 persen) dan `surge` (sekitar −15 persen). Webster memakai arus rata-rata, sehingga salah di setiap setengah jam pada `shift`.
4. **Keseimbangan antar arah dan ekor waktu tunggu konsisten lebih baik** pada `A2`: selisih antar arah dan P95 lebih kecil, Jain mendekati 1, di semua skenario.
5. **`uneven` memperlihatkan pertukaran.** `A2` menyeimbangkan tunggu antar arah dengan mengorbankan rata-rata (+8 persen), sedangkan `A1` dan `A3` menurunkan rata-rata di sana.
6. **Aturan alokasi baru (`A2`) lebih baik daripada aturan lama (`A8`)** pada rata-rata di keenam skenario (arahnya konsisten). Selisih `A2` terhadap `A8` belum diuji langsung (keduanya hanya dibandingkan terhadap `B0b`).
7. **Batas merah `κ` = 1,5 tidak mengikat.** Yang bekerja adalah `minGreenFraction` dan hijau minimum 8 s.

## 6.6 Apa yang tidak bisa disimpulkan

1. **`A7` tidak menguji manfaat bobot kelas.** Semua arah memakai campuran kelas yang sama, sehingga bobot ekv tidak dapat membedakan arah. Hasil `A7` mirip `A2` karena eksperimennya tidak mampu menunjukkan perbedaan, bukan karena bobot tidak berguna. Diperlukan skenario dengan campuran kelas berbeda per arah (butuh perubahan `TrafficParams`).
2. **Penyebab `A2` kalah rata-rata pada `uneven` belum diselidiki.** Hipotesis yang belum diuji: (a) aturan `proportionalToNeed` menyamakan derajat kejenuhan antar fase, yang menyeimbangkan tunggu tetapi tidak meminimalkan total tunda; (b) `T_p` dari rencana baseline membuat fase belakang tampak lebih padat daripada kenyataannya; (c) pengaruh `λ̂` yang terlambat bereaksi.
3. **Persepsi sempurna.** Engine melihat antrean dan kedatangan yang sebenarnya. Ketahanan terhadap derau baru dicoba pada tampilan 2D dan tes, belum dalam eksperimen berseed.
4. **Tidak ada koreksi untuk perbandingan ganda.** Dengan sekitar 42 perbandingan, beberapa hasil "signifikan" bisa kebetulan.
5. **Penyensoran.** Rata-rata hanya dari kendaraan yang sudah lewat. Kolom "Belum terlayani" menunjukkan sejauh mana ini berpengaruh.
6. **Validitas eksternal.** Model antrean titik dengan headway, satu lajur ekuivalen, tanpa belok atau pejalan kaki, parameter asumsi. Belum ada pembanding dengan data lapangan.

## 6.7 Menjalankan ulang dan memperluas

Dari folder `simulator/`:

```bash
node scripts/run-experiment.ts --seeds=10
```

```bash
node scripts/run-experiment.ts --seeds=5 --scenarios=surge,shift --specs=B0b,A2 --name=coba
```

| Opsi | Arti |
|---|---|
| `--seeds=N` | Jumlah seed (1 sampai N). Bawaan 10 |
| `--scenarios=a,b` | Daftar skenario. Bawaan semua |
| `--specs=A,B` | Daftar kontroler. Bawaan semua. Sertakan `B0b` agar kolom "vs B0b" terisi |
| `--name=x` | Nama berkas keluaran di `research/results/` |

Waktu jalan sekitar beberapa menit untuk 420 simulasi (6 skenario × 7 kontroler × 10 seed).

**Menambah skenario.** Di [`scenarios.ts`](../../simulator/src/scenarios.ts), tambahkan satu panggilan `scenario(nama, deskripsi, fungsiLaju)` ke daftar `SCENARIOS`. Rata-rata arus dihitung otomatis. Pastikan `Y < 1` (ada tes yang memeriksa).

**Menambah ablation.** Di [`experiment.ts`](../../simulator/src/experiment.ts), tambahkan entri ke `DEFAULT_SPECS` dengan `setupOptions` (lihat opsi di `setup.ts`: `demandModel`, `allocationRule`, `uniformWeights`, `engineWeightError`, `fairness`, dan lain-lain).

**Menguji ketahanan terhadap galat bobot.** Pada `setupOptions`, isi `engineWeightError: { motorcycle: 0.2 }` agar engine meyakini bobot motor 20 persen lebih besar dari kenyataan.

**Mereproduksi.** Hasil hanya bergantung pada skenario, parameter, kontroler, seed, dan persepsi. Menjalankan ulang dengan masukan yang sama menghasilkan angka yang sama persis (diuji).

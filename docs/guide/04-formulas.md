# 4. Rumus dan penjelasannya

Tiap rumus disajikan dengan pola yang sama: **rumus**, **arti simbol**, **intuisi**, **contoh angka**, **lokasi di kode**, dan **catatan atau batas**. Definisi formal dan ID ada di [`ODV.md`](../ODV.md). Contoh bertanda **(dari kode)** dihitung dari kode yang sebenarnya.

Daftar rumus:

| # | Rumus | # | Rumus |
|---|---|---|---|
| R1 | Antrean dalam ekv | R11 | Aturan alokasi lama (`excessOverMinimum`) |
| R2 | Median antrean | R12 | Pembulatan *largest remainder* |
| R3 | Laju kedatangan dan EMA | R13 | Waktu merah |
| R4 | Anggaran hijau | R14 | Mode kepadatan dan histeresis |
| R5 | Waktu menuju hijau `T_p` | R15 | Kualitas data dan fallback |
| R6 | Perkiraan antrean `N̂_p` | R16 | Metode Webster dan pembagian sama rata |
| R7 | Kebutuhan hijau `g_req` | R17 | Model antrean di simulator |
| R8 | Batas hijau efektif | R18 | Metrik kinerja dan keadilan |
| R9 | Batas keadilan (κ dan pecahan minimum) | R19 | Statistik antar seed |
| R10 | Alokasi `proportionalToNeed` | R20 | Pembangkit kedatangan |

---

## R1. Antrean dalam ekv

$$N_i = \sum_{c} w_c \cdot n_{i,c} \qquad\qquad w_c = \frac{h_c}{h_{\text{mobil}}}$$

- `n_{i,c}`: jumlah kendaraan kelas `c` di antrean kelompok `i` (hitungan mentah dari Perception).
- `w_c`: bobot ekv kelas `c`. Bobot adalah **rasio waktu pelepasan** terhadap mobil, bukan ukuran fisik.
- Hasil dibulatkan ke 6 desimal supaya derau pecahan tidak bocor.

**Intuisi.** Sepuluh motor tidak membutuhkan hijau sebanyak sepuluh mobil. Yang menentukan lamanya hijau adalah berapa detik antrean itu perlu untuk dilepas.

**Contoh (dari kode).** U: 12 motor, 8 mobil, 3 berat → 12×0,3 + 8×1 + 3×1,3 = **15,5 ekv**.

**Kode:** `toEkv` di [`demand.ts`](../../engine/ts/src/demand.ts). **Catatan:** penjumlahan mengikuti urutan `classes` di konfigurasi, bukan urutan kunci masukan, agar hasil deterministik. Bobot yang diyakini engine dapat berbeda dari bobot sebenarnya di simulator (ablation A7 memakai bobot 1 semua).

---

## R2. Median antrean

$$N_i(t_{plan}) = \operatorname{median}\{\ \text{ekv sampel dalam } [\,t_{plan} - W,\ t_{plan}\,]\ \}$$

- `W` = `queue.medianWindowMs` (contoh 3 s). Panjang genap: rata-rata dua nilai tengah.

**Intuisi.** Deteksi kamera bisa berkedip. Median menahan lonjakan sesaat yang tidak mencerminkan antrean sebenarnya.

**Contoh.** Sampel 10, 50, 10 ekv → median **10**, bukan rata-rata 23,3.

**Kode:** `ingest` dan `groupQueueEkv` di [`state.ts`](../../engine/ts/src/state.ts); `median` di [`num.ts`](../../engine/ts/src/num.ts).

---

## R3. Laju kedatangan dan EMA

$$\lambda = \frac{\text{ekv tiba dalam jendela}}{\text{lama jendela (detik)}} \qquad \hat\lambda_{n} = \alpha\,\lambda_n + (1-\alpha)\,\hat\lambda_{n-1} \qquad \alpha = 1 - e^{-\Delta t/\tau}$$

- Kedatangan dihitung di garis hulu `Z1` (bukan dari pertambahan antrean). Jendela berdurasi `arrival.windowMs` (10 s).
- `τ` = `arrival.tauMs`: konstanta waktu. `τ` besar berarti `λ̂` lambat berubah, `τ` kecil berarti cepat tetapi berisik.
- Jendela pertama: `λ̂ = λ`. Sebelum jendela pertama selesai, `λ̂` kosong dan diperlakukan 0.

**Mengapa di garis hulu.** Saat hijau, kendaraan yang datang langsung lewat tanpa masuk antrean, dan saat jalan lengang antrean nol. Menghitung kedatangan dari pertambahan antrean memberi nilai terlalu rendah tepat saat arus sebenarnya tinggi.

**Contoh (dari kode).** `Δt` = 10 s, `τ` = 30 s → `α` = 0,2835. Jendela 1: 1,0 ekv/s. Jendela 2: 2,0 ekv/s → `λ̂` = 0,2835×2 + 0,7165×1 = **1,2835**.

**Catatan.** Tick tidak valid mengosongkan jendela yang sedang terkumpul agar laju tidak menurun palsu, tetapi `λ̂` lama dipertahankan. **Kode:** `ingest`, `emaAlpha`.

---

## R4. Anggaran hijau

$$G_{total} = C - \sum_p (Y_p + AR_p) \qquad\qquad \sum_p g_p = G_{total}$$

**Intuisi.** Kuning dan all-red tidak bisa dialokasikan ulang (keselamatan). Sisa waktu siklus itulah yang dibagi. Karena `C` tetap, `Σ ΔG_p = 0`: menambah satu fase berarti mengurangi fase lain.

**Contoh.** `C` = 120 s, 4 fase × (3 + 2) s → `G_total` = **100 s**. **Kode:** `greenBudget` di [`bounds.ts`](../../engine/ts/src/bounds.ts).

---

## R5. Waktu menuju hijau `T_p`

$$T_p = \sum_{q\ \text{sebelum}\ p} \big(g_{base,q} + Y_q + AR_q\big)$$

**Intuisi.** Antrean yang dilihat sekarang akan bertambah sampai hijau fase `p` mulai. `T_p` memperkirakan lamanya, dihitung dari **rencana baseline** karena rencana baru belum ada (menghindari lingkaran: alokasi butuh `T_p`, dan `T_p` butuh alokasi).

**Contoh.** Baseline 25 s per fase: `T` = 0, 30, 60, 90 s. **Kode:** `adaptiveDecision` di [`step.ts`](../../engine/ts/src/step.ts). **Batas:** perkiraan kasar; selisih terhadap rencana nyata menjadi kesalahan.

---

## R6 dan R7. Perkiraan antrean dan kebutuhan hijau

Untuk fase `p` yang melayani kelompok `i ∈ A_p` (kelompok dengan kebutuhan terbesar menentukan fase):

$$\hat N_p = \max_{i \in A_p}\Big( N_i + \hat\lambda_i \cdot \tfrac{T_p}{1000} \Big)$$

Tiga model (`demand.model`):

| Model | Rumus `g_req,p` | Catatan |
|---|---|---|
| `queueOnly` | $L_{start} + h \cdot \max_i N_i$ | Mengabaikan kedatangan (ablation A1) |
| `queueArrivalV1` | $L_{start} + h \cdot \hat N_p$ | Model bawaan (A2) |
| `queueArrivalV2` | $L_{start} + \dfrac{h \cdot \hat N_p}{1-\rho_p}$, dengan $\rho_p = \max_i \hat\lambda_i h / 1000$ | Bila $\rho_p \ge \rho_{max}$, hasilnya $g_{max,p}$ (A3) |

- `h`: headway pelepasan 1 ekv (ms/ekv). `L_start`: start-up lost time (ms). `λ̂` dalam ekv/detik, `T_p` dalam ms.

**Intuisi V1.** Waktu untuk mengosongkan `N̂` ekv pada laju satu ekv per `h`, ditambah waktu start-up.

**Intuisi V2.** Selama hijau, kendaraan baru terus datang dan ikut memakai kapasitas. Untuk mengosongkan antrean `N` sambil melayani kedatangan `λ`:

$$\frac{g}{h} = N + \lambda g \;\Rightarrow\; g = \frac{N h}{1 - \lambda h}$$

Bila `ρ = λh` mendekati 1, kedatangan sudah menghabiskan seluruh kapasitas: antrean tak akan habis berapa pun hijaunya, sehingga dipakai batas atas.

**Contoh (dari kode).** `N` = 10 ekv, `λ̂` = 0,2 ekv/s, `T_p` = 30 s, `h` = 2 s, `L_start` = 2 s:

| Model | Perhitungan | Hasil |
|---|---|---|
| `queueOnly` | 2 + 2×10 | 22 s |
| V1 | `N̂` = 10 + 0,2×30 = 16 → 2 + 2×16 | **34 s** |
| V2 (`ρ_max` = 0,9) | `ρ` = 0,4 → 2 + 2×16 / 0,6 | **55,3 s** |

**Kode:** `requiredGreenMs` di [`demand.ts`](../../engine/ts/src/demand.ts). **Batas:** `lanes` di konfigurasi **belum** dipakai: satu `h` global berlaku untuk semua kelompok, jadi persimpangan multi-lajur belum benar (lihat [08](08-limitations-and-open-questions.md)).

---

## R8. Batas hijau efektif

$$lo_p = \left\lceil \max\big( g_{min,p},\ \ C - Y_p - \kappa R_{base,p},\ \ f\, g_{base,p},\ \ g_{ped,p} \big) \right\rceil_q \qquad hi_p = g_{max,p}$$

- Empat syarat bawah, diambil yang terbesar, lalu dibulatkan **ke atas** ke kelipatan kuantum `q`.
- `g_min`, `g_max`: batas operasional (memakai `greenMinDensityMs` dan `greenMaxDensityMs` pada mode kepadatan bila diisi).
- Suku kedua adalah batas keadilan merah (R9). Suku ketiga adalah pecahan minimum dari baseline. Suku keempat, `g_ped`, adalah hijau minimum penyeberangan (bernilai 0 pada versi ini).

**Syarat kelayakan:** $\sum lo_p \le G_{total} \le \sum hi_p$. Bila tidak, konfigurasi ditolak (`CONFIG_INFEASIBLE`).

**Kode:** `phaseBounds` di [`bounds.ts`](../../engine/ts/src/bounds.ts).

---

## R9. Batas keadilan

$$R_i = C - g_p - Y_p \qquad R_{base,i} = C - g_{base,p} - Y_p \qquad R_{max,i} = \kappa \cdot R_{base,i}$$

Syarat $R_i \le R_{max,i}$ ekuivalen dengan batas bawah hijau:

$$g_p \ \ge\ C - Y_p - \kappa R_{base,p}$$

Batas kedua (opsional): $g_p \ge f \cdot g_{base,p}$, dengan $f$ = `minGreenFraction`.

**Intuisi.** Karena siklus tetap, hijau yang bertambah di satu fase menambah merah di fase lain. Batas ini menetapkan seberapa jauh merah boleh bertambah.

**Fakta kelayakan.** Bila $\kappa \ge 1$, rencana baseline sendiri memenuhi batas, sehingga himpunan alokasi yang sah tidak pernah kosong. Untuk $\kappa < 1$ kelayakan tidak dijamin.

**Sensitivitas (penting).** Pada siklus dengan banyak fase, merah adalah porsi besar siklus, sehingga batas relatif mudah **tidak pernah mengikat**. Batas hanya mengikat bila $\kappa R_{base} < C - Y - g_{min}$.

**Contoh (dari kode).** `C` = 120 s, `Y` = 3 s, baseline 25 s → $R_{base}$ = 92 s, `g_min` = 10 s:

| κ | `C − Y − κ R_base` | `lo` fase | Mengikat? |
|---|---|---|---|
| 1,5 | −21 s | 10 s | Tidak |
| 1,15 | 11,2 s | **12 s** (dibulatkan ke atas) | Ya |
| 1,0 | 25 s | 25 s | Ya (hijau tak boleh turun dari baseline) |

Rentang κ yang bermakna di sini hanya sekitar 1,0 sampai 1,2. Karena itu `minGreenFraction` tetap ada sebagai batas yang langsung membatasi hijau.

**Kode:** `phaseBounds`. Detail keputusan: [`ODV.md` bagian 7](../ODV.md).

---

## R10. Alokasi `proportionalToNeed`

Tujuan: membagi `G_total` ke fase sehingga hijau sebanding dengan kebutuhan, tetapi tetap dalam `[lo, hi]`.

$$g_p = \operatorname{clamp}\big(s \cdot r_p,\ lo_p,\ hi_p\big) \qquad r_p = \max(g_{req,p},\ \varepsilon) \qquad \text{dengan } s \text{ sehingga } \sum_p g_p = G_{total}$$

**Algoritma:**

1. Hitung `lo` dan `hi` (R8). Periksa kelayakan.
2. **Tanpa informasi pembeda.** Bila `g_req,p ≤ lo_p` untuk **semua** fase, tidak ada yang butuh lebih dari minimumnya. Pakai bentuk baseline (jalankan langkah 3 sampai 5 dengan `r = g_base`, yang menghasilkan `s = 1` bila baseline sah).
3. Kebutuhan efektif `r_p = max(g_req,p, ε)`, `ε` = 1 ms (hanya agar tidak ada pembagian nol).
4. Cari `s` secara **eksak**. Fungsi $F(s) = \sum_p \operatorname{clamp}(s r_p, lo_p, hi_p)$ naik monoton dan linear sepotong-sepotong, dengan titik patah di $lo_p/r_p$ dan $hi_p/r_p$. Urutkan titik patah, telusuri sampai $F$ melewati `G_total`, lalu interpolasi linear di segmen itu.
5. `g_p = clamp(s r_p, lo_p, hi_p)`.
6. Bulatkan (R12).

**Intuisi.** `s` adalah rasio "hijau per kebutuhan" yang sama untuk semua fase yang tidak terkena batas. Artinya **derajat kejenuhan** (kebutuhan dibagi hijau) sama antar fase. Ini prinsip yang sama dengan Webster (`g ∝ y`), hanya memakai kebutuhan aktual.
- Anggaran lebih besar dari kebutuhan: `s > 1`, setiap fase mendapat margin sebanding.
- Anggaran kurang: `s < 1`, kekurangan ditanggung sebanding, dengan `lo` melindungi fase kecil.

**Contoh (dari kode).** `g_req` = 33, 19,4, 7,8, 5,2 s; `lo` = 10, `hi` = 45, `G_total` = 100 s → `s` = **1,654412**, `g` = 45; 32,096; 12,904; 10 → dibulatkan **45, 32, 13, 10**. Uraian lengkap di [03](03-step-by-step.md).

**Sifat yang dijamin (diuji acak 1.400 kali):**
- hasil kontinu terhadap `g_req`;
- menaikkan kebutuhan satu fase tidak pernah menurunkan hijaunya, dan tidak pernah menaikkan hijau fase lain;
- pada langkah 3 sampai 5 hanya kebutuhan **relatif** yang berpengaruh (skala semua `g_req` tidak mengubah hasil);
- jumlah selalu pas `G_total`, semua `g` dalam batas dan kelipatan kuantum.

**Sisa yang tidak tertampung.** Bila semua fase berkebutuhan sudah di `hi` dan anggaran masih sisa, sisa dibagi rata ke fase yang belum penuh (otomatis lewat `ε`).

**Kode:** `solveProportional`, `allocateGreens` di [`allocate.ts`](../../engine/ts/src/allocate.ts).

---

## R11. Aturan alokasi lama (`excessOverMinimum`)

$$e_p = \max(0,\ g_{req,p} - lo_p) \qquad g_p = lo_p + S \cdot \frac{e_p}{\sum e} \qquad S = G_{total} - \sum lo$$

dengan iterasi *water-filling* untuk fase yang melewati `hi`.

**Contoh (dari kode).** Kebutuhan yang sama pada R10 menghasilkan **45, 35, 10, 10**. Fase S mendapat 35 s untuk kebutuhan 19,4 s, sementara T hanya mendapat minimum walau butuh 7,8 s.

**Mengapa diganti.** Pembagian bergantung pada nilai `lo`, bukan hanya pada kebutuhan. Aturan ini dipertahankan sebagai pembanding (ablation A8). **Kode:** `allocateExcess`.

---

## R12. Pembulatan *largest remainder*

1. Bulatkan setiap `g_p` **ke bawah** ke kelipatan kuantum `q`.
2. Hitung sisa kuantum: $(G_{total} - \sum \lfloor g_p \rfloor_q)\,/\,q$.
3. Bagikan satu kuantum per fase, mulai dari fase dengan **pecahan terbesar**, selama belum melewati `hi`. Seri diputus menurut urutan fase di `order`.

**Contoh.** `45; 32,0956; 12,9044; 10` → batas bawah `45; 32; 12; 10` = 99 s. Sisa 1 kuantum → P3 (pecahan 0,9044) → **45, 32, 13, 10**.

**Mengapa.** Pembulatan biasa dapat membuat jumlah meleset dari anggaran. Cara ini menjaga jumlah tetap pas dan hasilnya deterministik antar implementasi. **Kode:** `roundLargestRemainder`.

---

## R13. Waktu merah

$$R_i = C - \sum_{p \in P_i} (g_p + Y_p)$$

Untuk kelompok yang dilayani satu fase: $R_i = C - g_p - Y_p$. **All-red dihitung sebagai merah**, jadi merah sebuah arah mencakup hijau semua arah lain, ditambah all-red.

**Contoh.** U: 120 − 45 − 3 = **72 s**. **Kode:** `buildPlan` di [`plan.ts`](../../engine/ts/src/plan.ts).

---

## R14. Mode kepadatan dan histeresis

$$N_{total} = \sum_i N_i \qquad \text{normal} \xrightarrow{\ N_{total} \ge \text{enterEkv}\ } \text{padat} \qquad \text{padat} \xrightarrow{\ N_{total} \le \text{exitEkv}\ } \text{normal}$$

Di antara kedua ambang, mode **tidak berubah** (histeresis). Mode dievaluasi **saat perencanaan** (awal siklus), jadi berpindah hanya di batas siklus.

**Catatan penting.** Mode hanya mengubah perilaku bila `greenMinDensityMs` atau `greenMaxDensityMs` diisi. Pada konfigurasi simulator, keduanya **tidak diisi**, sehingga mode padat tidak mengubah apa pun. Label "mode padat" di tampilan 2D hanya penanda bahwa total antrean sudah melewati ambang (60 ekv), bukan perubahan perilaku.

**Contoh (dari tes).** Ambang masuk 40 ekv, keluar 25 ekv: total 45 → padat; 30 → tetap padat; 20 → normal. **Kode:** `selectMode` di `demand.ts`.

---

## R15. Kualitas data dan fallback

Sebuah kelompok **tidak valid** pada suatu tick bila:
- Perception menandai `valid: false`, **atau**
- $|N_i - N_{i,\text{sampel terakhir}}| > \text{maxQueueJumpEkv}$ (lonjakan tidak masuk akal).

Celah waktu antar observasi lebih dari `staleAfterMs` juga memicu fallback (dan mengosongkan sampel).

Aturan fallback:
- **Aktif** begitu ada kelompok tidak valid (atau ada celah data).
- **Berhenti** bila semua kelompok valid terus-menerus selama `recoverMs` (10 s pada contoh).
- Perpindahan berlaku **hanya pada awal siklus berikutnya**. Rencana fallback = `baseGreenMs`, `mode = normal`.

Urutan waktu lengkap dengan contoh ada di [03, bagian 3.4](03-step-by-step.md). **Kode:** `ingest` di `state.ts`.

---

## R16. Metode Webster dan pembagian sama rata

Webster (1958) adalah rumus klasik menyetel lampu *fixed-time* untuk **arus rata-rata**. Di proyek ini ia dipakai sebagai baseline yang kuat (`B0b`).

$$y_p = \frac{q_p}{s_p} \qquad Y = \sum_p y_p \qquad l_p = L_{start} + Y_p + AR_p - e \qquad L = \sum_p l_p$$

$$C = \frac{1{,}5\,L + 5}{1 - Y}\ \ (\text{dalam detik}) \qquad g^{e}_p = (C - L)\,\frac{y_p}{Y} \qquad g_p = g^{e}_p + L_{start} - e$$

- `q_p`: arus kritis fase (ekv/jam). `s_p`: arus jenuh (ekv/jam), `3600 / h` per lajur.
- `e`: perpanjangan hijau efektif. `g^e`: hijau **efektif**. `g`: hijau **tampilan** (yang dinyalakan).
- Syarat $Y < 1$. Bila $Y \ge 0{,}95$, rumus tidak berlaku dan siklus dibatasi `maxCycleMs` (180 s). Bila hasil rumus melebihi 180 s, siklus juga dibatasi di 180 s (ini terjadi pada skenario `heavy`, `surge`, dan `shift`). Siklus juga tidak boleh di bawah batas minimum yang layak.

**Contoh (dari kode, ilustrasi arus).** `q` = 600, 450, 200, 150 ekv/jam, `s` = 1800, `l_p` = 4 s:

| Fase | `y` | Hijau efektif | Hijau tampilan |
|---|---|---|---|
| 1 | 0,333 | 49,3 s | 48 s |
| 2 | 0,250 | 37,0 s | 36 s |
| 3 | 0,111 | 16,4 s | 16 s |
| 4 | 0,083 | 12,3 s | 11 s |

`Y` = 0,778, `L` = 16 s, `C₀` = (1,5×16 + 5) / (1 − 0,778) = 130,5 s, dibulatkan menjadi **131 s**. Jumlah hijau tampilan = 131 − 4×5 = **111 s**.

**Pembagian sama rata (`B0a`)** hanya membagi `G_total` merata. Pada contoh di atas kapasitas fase 1 menjadi sekitar 394 ekv/jam padahal arusnya 600, sehingga antreannya menumpuk terus. Itu sebabnya `B0a` hanya pembanding lemah.

**Mengapa dipakai sebagai baseline.** Webster adalah jawaban terbaik yang bisa diberikan lampu fixed-time. Mengalahkan pembagian sama rata saja tidak membuktikan apa-apa. **Kode:** `websterPlan`, `equalGreens` di [`webster.ts`](../../simulator/src/webster.ts). Batas Webster (kedatangan acak stabil, tidak jenuh, mengoptimalkan rata-rata tunda, bukan keadilan) ada di [`ODV.md` bagian 15](../ODV.md).

---

## R17. Model antrean di simulator

Tiap kendaraan `k` punya: `reach` (saat tiba di ekor antrean), `h_k` (waktu pelepasan miliknya, ditarik saat kendaraan dibangkitkan), dan kelasnya.

$$\text{depart}_k = \max\big(\text{reach}_k,\ \text{depart}_{k-1} + h_k\big)$$

dan hanya terjadi di dalam **jendela layanan** kelompok:

$$\text{jendela} = \big[\,\text{awal hijau},\ \text{akhir hijau} + \min(e,\ Y + AR)\,\big)$$

Pada awal tiap jendela, $\text{depart}_{k-1}$ diatur ke `awal jendela + L_start`, sehingga kendaraan pertama baru lepas setelah waktu start-up.

- Kendaraan yang tiba saat jendela terbuka dan antrean kosong **lewat tanpa menunggu**, tetapi tetap dibatasi `h_k` terhadap kendaraan di depannya.
- Waktu tunggu: $W_k = \text{depart}_k - \text{reach}_k$.
- `reach = arrival + travelMs` (8 s). Waktu tempuh dari garis hulu **tidak** termasuk waktu tunggu.

**Contoh (dari tes).** 10 mobil sudah antre, jendela buka pada 10 s, `L_start` = 2 s, `h` = 2 s → lepas pada 14, 16, 18, ..., 32 s.

**Kode:** `advanceGroup` di [`traffic.ts`](../../simulator/src/traffic.ts). **Batas:** ini model antrean titik dengan headway, bukan car-following. Antrean tidak punya panjang fisik di dalam model.

---

## R18. Metrik kinerja dan keadilan

| Metrik | Definisi | ID ODV |
|---|---|---|
| Tunggu rata-rata | Rata-rata `W_k` kendaraan yang tiba setelah pemanasan **dan sudah dilepas** | `EV-01`, `EV-02` |
| P95 | Elemen ke-$\lceil 0{,}95\,n\rceil$ dari `W_k` yang diurutkan naik | |
| Terlama | `W_k` terbesar | `EV-03` |
| Berhenti per kendaraan | Bagian kendaraan dengan `W_k ≥ 1 s` | |
| Throughput | Kendaraan dilepas setelah pemanasan, dibagi lama pengukuran (jam) | `EV-05` |
| Antrean rata-rata | Rata-rata (tiap detik) jumlah kendaraan menunggu, dijumlah semua arah | `EV-04` |
| Sisa antrean (residual) | Antrean saat jendela layanan menutup | `EV-06` |
| Starvation | Jumlah siklus berturut-turut terpanjang dengan sisa antrean > 0 | `EV-15` |
| Merah maksimum | `R_i` terbesar yang diterapkan | `EV-13` |
| Belum terlayani | Kendaraan yang tiba setelah pemanasan dan belum dilepas saat akhir | |
| Selisih antar arah `ΔW` | $\max_i \bar W_i - \min_i \bar W_i$ | `EV-10` |
| Rasio | $\max_i \bar W_i\ /\ \min_i \bar W_i$ (kosong bila min = 0) | `EV-11` |
| Indeks Jain | $J = \dfrac{(\sum_i \bar W_i)^2}{n \sum_i \bar W_i^{\,2}}$ | `EV-12` |

**Contoh Jain.** Rata-rata tunggu antar arah 10, 10, 10, 10 s → $J = 1$. Rata-rata 40, 20, 10, 10 s → $J = 6400 / (4 \times 2200) = 0{,}727$.

**Peringatan.** Rata-rata hanya mencakup kendaraan yang **sudah lewat**. Pada antrean yang menumpuk, kendaraan yang paling lama menunggu justru belum masuk hitungan (penyensoran). Karena itu selalu baca bersama "Belum terlayani" dan "Antre sekarang". **Kode:** [`metrics.ts`](../../simulator/src/metrics.ts).

---

## R19. Statistik antar seed

Setiap kombinasi dijalankan pada beberapa seed. Untuk membandingkan kontroler `A` terhadap acuan `B0b`, dihitung selisih **per seed** (lalu lintas yang sama persis, berkat *common random numbers*):

$$d_j = \bar W^{A}_j - \bar W^{B0b}_j \qquad \bar d = \frac{1}{n}\sum_j d_j \qquad \text{setengah lebar SK} = t_{n-1,\,0{,}975}\cdot\frac{s_d}{\sqrt n}$$

- "Signifikan" bila $|\bar d| >$ setengah lebar SK (selang 95 persen tidak memuat nol).
- Perubahan relatif $= \bar d\ /\ \overline{\bar W^{B0b}}$.
- Untuk 10 seed, $t_{9,\,0{,}975} = 2{,}262$.

**Peringatan.** Uji tidak dikoreksi untuk perbandingan ganda. Dengan puluhan perbandingan, beberapa yang tampak signifikan bisa kebetulan. Hasil juga hanya sah untuk skenario dan asumsi yang dipakai. **Kode:** [`stats.ts`](../../simulator/src/stats.ts), `runExperiment` di [`experiment.ts`](../../simulator/src/experiment.ts).

---

## R20. Pembangkit kedatangan

Kedatangan dibangkitkan sebelum simulasi, sebagai proses Poisson tak homogen dengan *thinning*:

1. Laju skenario (ekv/jam) diubah ke kendaraan/jam: $\text{veh/jam} = \text{ekv/jam} \div \bar w$, dengan $\bar w$ = rata-rata ekv per kendaraan menurut pangsa kelas.
2. Bangkitkan kandidat dengan laju maksimum (selang eksponensial), terima tiap kandidat dengan peluang `laju(t) / laju maksimum`.
3. Kelas kendaraan dipilih menurut pangsa. `h_k` ditarik dari `rata-rata kelas × lognormal` (σ = 0,25, rata-rata 1, batas bawah 0,4).

**Contoh.** Pangsa 60 persen motor (0,3), 33 persen mobil (1), 7 persen berat (1,3) → $\bar w = 0{,}6\times0{,}3 + 0{,}33 + 0{,}07\times1{,}3 = 0{,}601$. Arus 500 ekv/jam ≈ **832 kendaraan/jam**.

**Mengapa di muka.** Karena kendaraan, waktu tiba, dan `h_k` ditentukan hanya oleh seed, semua kontroler menghadapi lalu lintas yang sama persis. Selisih hasil murni berasal dari keputusan lampu. **Kode:** `generateVehicles` di [`demand.ts`](../../simulator/src/demand.ts).

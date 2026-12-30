# Operational Definition of Variables (ODV)
## VROOO: Autonomous Adaptive Traffic Signal System, versi 2.4

Dokumen ini menggantikan daftar variabel luas di [BEGINNING.md](archive/BEGINNING.md) dengan definisi operasional yang mengikuti keputusan desain di [DEV.md](archive/DEV.md). Keduanya kini arsip: ODV adalah acuan yang berlaku. Penjelasan bertahap dengan contoh angka ada di [panduan](guide/README.md).

Status: **keputusan desain K1 sampai K13 sudah ditetapkan atau diterima (bagian 12).** Nilai parameter masih draf. Nilai bertanda `[TBD]` sengaja belum dikunci karena harus berasal dari baseline persimpangan dan eksperimen. Nilai bertanda `[usulan]` adalah titik awal yang boleh diubah.

---

## 0. Cara membaca dokumen

Variabel dibagi menjadi lima kelompok dengan awalan ID yang berbeda. Pemisahan ini adalah inti perubahan dari versi sebelumnya.

| Awalan | Kelompok | Peran |
|---|---|---|
| `DV` | Decision Variables | Input yang benar-benar dibaca decision engine |
| `PR` | Control Parameters | Konstanta konfigurasi dan hasil kalibrasi |
| `OV` | Output Variables | Keputusan yang dihasilkan decision engine |
| `EV` | Evaluation Variables | Hanya untuk mengukur kualitas sistem, tidak masuk ke keputusan |
| `SV` | Support Variables | Hasil sistem observasi (kamera), bukan input keputusan |

Aturan: variabel `EV` dan `SV` tidak boleh dibaca oleh decision engine. Jika ingin dipakai sebagai input, variabel itu harus dipindah ke `DV` dan dicatat sebagai perubahan desain.

---

## 1. Notasi dan konvensi

### 1.1. Indeks

| Simbol | Arti |
|---|---|
| `i` | Kelompok permintaan (*demand group*): satu antrean yang bisa dihitung, misalnya satu pendekatan penuh (`N`) atau satu pergerakan (`N-lurus`, `N-kanan`). Id ditentukan di `Config`, bukan tetap |
| `p` | Fase sinyal, didefinisikan di `Config`. Satu fase melayani satu atau lebih kelompok permintaan; himpunannya ditulis `A_p`. Himpunan fase yang melayani kelompok i ditulis `P_i` |
| `k` | Kendaraan (track ID) |
| `c` | Nomor siklus |
| `t` | Waktu (detik), dihitung dari awal siklus kecuali dinyatakan lain |

### 1.2. Perbaikan notasi dari DEV.md

DEV.md memakai `G_i` untuk dua hal berbeda. Di sini dipisah.

| DEV.md | ODV ini | Arti |
|---|---|---|
| `G_i` (growth rate) | `λ_i` | Arrival rate pendekatan i |
| `G_EMA_i` | `λ̂_i` | Arrival rate setelah EMA |
| `G_i` (durasi hijau) | `g_p` | Durasi hijau fase p |
| `G_min`, `G_max` | `g_min`, `g_max` | Batas hijau |

### 1.3. Satuan

Waktu dalam detik, jarak dalam meter, laju dalam kendaraan/detik, headway dalam detik/kendaraan. Konversi ke kendaraan/jam hanya dilakukan saat pelaporan.

### 1.4. Fase dan kelompok permintaan

Engine **tidak mengetahui** jumlah fase, urutannya, atau arah mata angin. Semuanya datang dari `Config` (`PR-22`), sehingga engine dapat disesuaikan ke persimpangan mana pun: simpang tiga, simpang empat, lima kaki, belok kanan terproteksi, dan seterusnya (keputusan K1).

Kata "pendekatan" yang masih tersisa di dokumen ini berarti **kelompok permintaan**, kecuali dinyatakan lain.

Konsekuensi untuk rumus:
- Kebutuhan fase ditentukan oleh kelompok dengan kebutuhan terbesar di dalam fase itu (*critical group*).
- Anggaran hijau `G_total = C − Σ_p(Y_p + AR_p)` berlaku untuk jumlah fase berapa pun.
- Waktu merah kelompok i: `R_i = C − Σ_{p∈P_i}(g_p + Y_p)`.
- Konflik antar-fase (fase mana yang tidak boleh hijau bersamaan) diperiksa oleh Controller + Safety, bukan engine. Engine menerima daftar fase yang sudah dinyatakan valid.
- Struktur fase tetap selama satu siklus. `Config` hanya boleh berganti di batas siklus.
- **Cakupan v1:** setiap kelompok dilayani tepat satu fase per siklus (`|P_i| = 1`). Kelompok yang dilayani lebih dari satu fase per siklus (misalnya belok kanan terproteksi) belum didukung oleh batas fairness (lihat 7.2), tetapi skema `Config` tidak melarangnya.

---

## 2. Definisi zona dan titik referensi

Semua pengukuran merujuk ke geometri ini. Koordinat piksel dipetakan ke meter lewat homography (lihat SV).

| ID | Zona/Titik | Definisi operasional | Ditentukan dengan |
|---|---|---|---|
| `Z1` | Garis deteksi hulu (arrival line) | Garis virtual melintang lajur pada jarak `d_arr` sebelum ekor antrean maksimum yang diharapkan. Kendaraan yang melewatinya dihitung sebagai kedatangan | Survei lapangan, posisi kamera |
| `Z2` | Queue zone | Poligon di antara garis `Z1` dan stop line. Hanya kendaraan di dalam poligon ini yang bisa dihitung sebagai antre | Survei, kalibrasi |
| `Z3` | Stop line | Garis berhenti. Acuan jarak dan penghitungan kendaraan terlayani | Survei |
| `Z4` | Exit zone | Area setelah persimpangan. Kendaraan terdeteksi di sini dihitung terlayani | Survei |

Pergerakan yang tidak memerlukan sinyal (misalnya belok kiri langsung bila diizinkan setempat) ditandai per lajur dan **dikeluarkan** dari `N_i` dan `λ_i`. Daftar lajur pengecualian adalah bagian dari konfigurasi persimpangan.

---

## 3. Variabel keputusan (DV)

Hanya dua besaran lalu lintas yang menjadi input. Selebihnya adalah parameter.

| ID | Simbol | Nama | Definisi operasional | Satuan | Cara memperoleh | Frekuensi |
|---|---|---|---|---|---|---|
| `DV-01` | `N_i(t)` | Jumlah kendaraan mengantre | Jumlah track ID unik pada pendekatan i yang memenuhi **semua**: (a) titik acuan kendaraan berada dalam `Z2`; (b) kecepatan lebih kecil dari `v_q` selama minimal `t_q` detik berturut-turut; (c) berada pada lajur/pergerakan yang memerlukan sinyal | Kendaraan | YOLO + tracker + homography | Setiap frame, dikuantisasi per `Δt_N` |
| `DV-02` | `A_i(t0,t1)` | Jumlah kedatangan | Jumlah track ID unik pada pendekatan i yang melintasi `Z1` searah pergerakan pada interval `[t0, t1)`. Setiap ID dihitung sekali | Kendaraan | YOLO + tracker + line crossing | Per interval |
| `DV-03` | `λ_i` | Arrival rate sesaat | `λ_i = A_i(t0,t1) / (t1 − t0)` | Kendaraan/detik | Dihitung | Per `Δt_λ` |
| `DV-04` | `λ̂_i` | Arrival rate terhaluskan | `λ̂_i(n) = α·λ_i(n) + (1−α)·λ̂_i(n−1)` dengan `α = 1 − exp(−Δt_λ / τ_λ)` | Kendaraan/detik | Dihitung | Per `Δt_λ` |
| `DV-05` | `T_p` | Waktu menuju hijau | Selisih waktu antara saat perencanaan `t_plan` dan awal hijau fase p. Pada perencanaan awal siklus, dihitung dari **rencana baseline** (jumlah `g_base + Y + AR` fase-fase sebelumnya menurut `order`), agar tidak melingkar dengan alokasi yang sedang disusun. Untuk fase yang sedang hijau pada titik keputusan, `T_p = 0` | Detik | Dihitung engine dari `Config` | Setiap perencanaan |
| `DV-06` | `s_cycle` | Status fase dan waktu berjalan | Fase aktif, status (hijau/kuning/all-red), dan waktu yang telah berlalu pada status itu | Kategori, detik | Controller | Setiap detik |
| `DV-07` | `q_data` | Status kualitas data | Biner valid/tidak valid per pendekatan, berdasarkan aturan di bagian 8 | Biner | Dihitung dari SV | Setiap detik |

Catatan desain:
- **Mengapa `λ_i` dihitung di garis hulu (`Z1`), bukan dari pertambahan antrean.** Saat hijau, kendaraan yang datang langsung lewat tanpa masuk antrean, dan saat jalan lengang antrean selalu nol. Menghitung pertambahan antrean menghasilkan nilai terlalu rendah tepat saat keputusan hybrid dibuat. Garis hulu tidak bergantung pada ada atau tidaknya antrean.
- **Mengapa `α` diturunkan dari `τ_λ`.** Nilai `α` yang sama berarti respons berbeda jika `Δt_λ` berubah. Konstanta waktu `τ_λ` lebih mudah ditafsirkan (kira-kira berapa detik riwayat yang "diingat").
- `N_i` pada saat `t_plan` ditulis `N_i(t_plan)`.
- **Bobot kelas kendaraan (ditambahkan di versi 2.1).** Kendaraan tidak membebani persimpangan dengan sama: motor, mobil, bus, dan truk membutuhkan waktu pelepasan yang berbeda. Maka semua `N_i`, `A_i`, `λ_i`, `λ̂_i` yang masuk rumus keputusan (bagian 6) dihitung dalam **ekuivalen kendaraan (ekv)**: `N_i = Σ_k w_c(k)`, dan `A_i` dihitung dengan bobot yang sama. Bobot `w_c` ada di `PR-21`. Hitungan kendaraan murni (unit) ditulis `N#_i` dan `A#_i`, dipakai untuk validasi dan evaluasi. Karena itu `h` (PR-09) bersatuan detik/ekv. Bobot di sini adalah bobot **waktu pelepasan**. Bobot untuk panjang antrean (ruang) berbeda dan hanya diperlukan jika kapasitas queue zone dihitung.

---

## 4. Parameter kontrol (PR)

| ID | Nama kode | Simbol | Arti | Satuan | Sumber penentuan | Nilai |
|---|---|---|---|---|---|---|
| `PR-01` | `tCycleLoop` | `C` | Durasi siklus tetap | Detik | Di simulator: dihitung dengan metode Webster pada skenario referensi (bagian 15). Di lokasi nyata: siklus yang berlaku | `[TBD]` |
| `PR-02` | `tYellow` | `Y_p` | Durasi kuning fase p | Detik | Standar setempat | `[TBD]` (umumnya sekitar 3 s, verifikasi) |
| `PR-03` | `tAllRed` | `AR_p` | All-red setelah fase p | Detik | Perhitungan clearance geometri | `[TBD]` |
| `PR-04` | `tGreenMin` | `g_min,p` | Hijau minimum, kondisi normal | Detik | Lihat 4.1 | `[TBD]` |
| `PR-05` | `tGreenMax` | `g_max,p` | Hijau maksimum, kondisi normal | Detik | Baseline dan `C` | `[TBD]` |
| `PR-06` | `tGreenMinDensity` | `g'_min,p` | Hijau minimum, kepadatan tinggi | Detik | Eksperimen | `[TBD]` |
| `PR-07` | `tGreenMaxDensity` | `g'_max,p` | Hijau maksimum, kepadatan tinggi | Detik | Eksperimen | `[TBD]` |
| `PR-08` | | `N_hi`, `N_lo` | Ambang kepadatan tinggi (masuk) dan normal (keluar). `N_hi > N_lo` memberi hysteresis | Kendaraan | Eksperimen | `[TBD]` |
| `PR-09` | | `h` | Headway keberangkatan antrean untuk 1 ekv (mobil penumpang) | Detik/ekv | Diukur di lokasi (selisih waktu antar kendaraan melewati stop line pada antrean jenuh). Nilai awal dari literatur sekitar 2 s untuk mobil | `[TBD]`, kalibrasi lokal |
| `PR-10` | | `L_start` | Start-up lost time | Detik | Diukur di lokasi | `[TBD]` |
| `PR-11` | | `τ_λ` | Konstanta waktu EMA | Detik | Eksperimen | `[TBD]` |
| `PR-12` | | `Δt_λ` | Interval hitung arrival rate | Detik | Eksperimen | `[usulan]` 10 s |
| `PR-13` | | `R_max,i` | Batas merah maksimum kelompok i: `R_max,i = κ · R_base,i`, dengan `R_base,i = C − Σ_{p∈P_i}(g_base,p + Y_p)`. Ditulis `R_max` bila tidak ambigu | Detik | Kebijakan fairness, ditetapkan lewat `κ` (`PR-23`) | Turunan dari `κ` |
| `PR-14` | | `δ_step` | Perubahan hijau maksimum per koreksi saat fase berjalan | Detik | Eksperimen | `[TBD]` |
| `PR-15` | | `Δt_dec` | Jarak antar titik keputusan dalam fase hijau | Detik | Eksperimen | `[usulan]` 5 s |
| `PR-16` | | `ε_dec` | Selisih minimum (hysteresis) agar koreksi dilakukan | Detik | Eksperimen | `[TBD]` |
| `PR-17` | | `τ_gap` | Durasi tanpa kendaraan agar hijau boleh diakhiri lebih awal | Detik | Eksperimen | `[TBD]` |
| `PR-18` | | `v_q`, `t_q` | Ambang kecepatan dan lama minimum agar kendaraan dihitung antre | m/s, detik | Pengamatan | `[TBD]` |
| `PR-19` | `g_base,p` | `g_base,p` | Rencana hijau baseline (fixed-time) per fase. Dipakai juga sebagai rencana fallback | Detik | Bagian 15 (Webster) untuk `B0b`, atau pembagian sama rata untuk `B0a` | `[TBD]` |
| `PR-20` | | `d_arr` | Jarak garis `Z1` dari stop line | Meter | Survei | `[TBD]` |
| `PR-21` | | `w_c` | Bobot ekv kelas c ∈ {motor, mobil, kendaraan berat}; bus dan truk digabung. Definisi: `w_c = h_c / h_mobil`, dengan `h_c` rata-rata (atau median) headway pelepasan kelas c. Mobil = 1 | Ekv/kendaraan | Kalibrasi lokal dari rekaman antrean jenuh. Nilai awal dari pedoman kapasitas jalan (PKJI/MKJI): motor sekitar 0,2 sampai 0,4 tergantung jenis pendekatan, kendaraan berat sekitar 1,3. Bobot konstan per kelas (rata-rata). Pengukuran waktu pelepasan per kendaraan hanya untuk kalibrasi offline, bukan input waktu nyata | `[TBD]`, verifikasi ke dokumen |
| `PR-22` | `phases` | `Φ` | Definisi fase: daftar fase, tiap fase memuat id, daftar kelompok permintaan yang dilayani, `g_min`, `g_max`, `Y`, `AR`; ditambah urutan fase dalam siklus | Struktur data | Survei geometri dan kebijakan setempat | Per lokasi |
| `PR-23` | | `κ` | Pengali batas merah: `R_max,i = κ · R_base,i`. Disapu dalam eksperimen (misalnya 1,2; 1,5; 2,0). Kelayakan dijamin bila `κ ≥ 1` (lihat 7.2) | Tanpa satuan | Eksperimen (sapuan) | `[TBD]`, disapu |
| `PR-24` | | `q_ref,i` | Arus referensi kelompok i untuk menyusun baseline Webster | Ekv/jam | Rata-rata permintaan skenario referensi (simulasi) atau hitungan lapangan | `[TBD]` |
| `PR-25` | | `s_i` | Arus jenuh kelompok i: `s_i = n_lajur,i · 3600 / h` | Ekv/jam | Dihitung dari `h` (`PR-09`) dan jumlah lajur | `[TBD]` |
| `PR-26` | | `e_p` | Perpanjangan hijau efektif ke dalam interval antar-hijau (kuning dan all-red) | Detik | Pengamatan. Literatur umumnya sekitar 2 s, verifikasi | `[TBD]` |

### 4.1. Hijau minimum yang efektif

Batas bawah hijau efektif menggabungkan empat syarat dan mengambil yang terbesar, lalu dibulatkan ke atas ke kelipatan `quantumMs`:

`g_eff,min,p = max( g_min,p ;  C − Y_p − R_max ;  f · g_base,p ;  g_ped,p )`

`f` adalah `minGreenFraction` di `Config.fairness` (opsional, 0 bila tidak diisi).

- `g_min,p` adalah hijau minimum operasional (PR-04 atau PR-06 sesuai kondisi).
- `C − Y_p − R_max` mengubah batas merah maksimum menjadi batas bawah hijau (lihat 6.3 dan bagian 7.2). Bila fase p melayani beberapa kelompok, ambil nilai terbesar di antara kelompoknya, memakai `R_max,i` masing-masing.
- `g_ped,p` adalah hijau minimum untuk penyeberangan, bila fase pedestrian bersamaan dengan hijau fase p: `g_ped,p = t_start_ped + d_cross / v_ped`, dengan `d_cross` jarak seberang (m) dan `v_ped` kecepatan jalan konservatif (m/s). Jika tidak ada penyeberangan, suku ini bernilai nol.

### 4.2. Mode normal dan kepadatan tinggi

Mode ditentukan dari kondisi aktual lalu lintas, bukan jam:

- Masuk mode kepadatan tinggi jika `N_total ≥ N_hi`.
- Kembali ke normal jika `N_total ≤ N_lo`.
- `N_total = Σ_i N_i`.

Mode menentukan pasangan batas yang dipakai: (`g_min`, `g_max`) atau (`g'_min`, `g'_max`). Dua ambang berbeda mencegah pergantian mode berulang di sekitar satu nilai batas.

---

## 5. Variabel keluaran (OV)

| ID | Simbol | Definisi | Satuan |
|---|---|---|---|
| `OV-01` | `g_p` | Durasi hijau fase p yang diputuskan untuk siklus berjalan | Detik |
| `OV-02` | `ΔG_p` | `g_p − g_base,p`. Redistribusi terhadap baseline | Detik |
| `OV-03` | `R_i` | Durasi merah kelompok i: `R_i = C − Σ_{p∈P_i}(g_p + Y_p)`. All-red dihitung sebagai merah. Bila kelompok dilayani satu fase menjadi `R_i = C − g_p − Y_p` | Detik |
| `OV-04` | `mode` | Normal atau kepadatan tinggi | Kategori |
| `OV-05` | `fallback` | Aktif/tidak aktif, bila aktif sistem memakai `g_base` | Biner |

---

## 6. Rumus keputusan

### 6.1. Anggaran hijau

Waktu transisi tidak bisa dialokasikan ulang. Anggaran hijau satu siklus tetap:

`G_total = C − Σ_p ( Y_p + AR_p )`

Batasan siklus: `Σ_p ( g_p + Y_p + AR_p ) = C`, setara dengan `Σ_p g_p = G_total`.

Konsekuensi untuk redistribusi: `Σ_p ΔG_p = 0`.

### 6.2. Estimasi kebutuhan hijau (menggantikan demand score abstrak)

Antrean yang diperkirakan ada ketika hijau fase p mulai:

`N̂_p = max_{i∈A_p} [ N_i(t_plan) + λ̂_i · T_p ]`

Kebutuhan hijau model v1 (sederhana):

`g_req,p = L_start + h · N̂_p`

Model v2 (varian untuk ablation) menambahkan kendaraan yang datang selama hijau, selama utilisasi `ρ_i = λ̂_i · h < ρ_max`:

`g_req,p = L_start + h · N̂_p / (1 − ρ_p)`, dengan `ρ_p = max_{i∈A_p} λ̂_i · h`

Jika `ρ_p ≥ ρ_max` (jenuh), maka `g_req,p = g_max,p`. Nilai `ρ_max` adalah `[TBD]`, tetapi harus lebih kecil dari 1.

Keuntungan dibanding demand score `D_i`: hasilnya berupa **detik**, sehingga langsung bisa dibandingkan dengan batas hijau dan anggaran. Peran `λ̂` juga jelas, yaitu memprediksi antrean saat hijau mulai.

`D_i` dari DEV.md tetap dipertahankan sebagai **pembanding (comparator)** dalam pengujian: `D_i = w_N·(N_i/N_ref) + w_G·(λ̂_i/λ_ref)`.

### 6.3. Alokasi hijau dengan batas dan anggaran tetap (keputusan K12)

Aturan default (`demand.allocationRule = proportionalToNeed`): hijau sebanding dengan kebutuhan, dibatasi `[lo_p, hi_p]`, dengan **satu pengali `s` yang sama** untuk semua fase. Langkah dijalankan pada setiap perencanaan (awal siklus dan tiap titik keputusan):

1. Tentukan batas efektif tiap fase: `lo_p = g_eff,min,p` dan `hi_p = g_max,p`. Untuk kelayakan harus berlaku `Σ lo_p ≤ G_total ≤ Σ hi_p`. Jika tidak, konfigurasi tidak valid (hentikan dan laporkan, jangan alokasi).
2. **Tanpa informasi pembeda.** Bila `g_req,p ≤ lo_p` untuk semua p (tidak ada fase yang membutuhkan lebih dari minimumnya), pakai `g_base,p` yang diklip ke `[lo_p, hi_p]`, lalu normalisasi ke `G_total`. Selesai.
3. **Kebutuhan efektif:** `r_p = max(g_req,p, ε)` dengan `ε = 1 ms`. Tujuannya hanya menghindari pembagian nol.
4. **Cari pengali tunggal `s ≥ 0`** sehingga `Σ_p clamp(s · r_p, lo_p, hi_p) = G_total`. Fungsi di sisi kiri naik monoton dan linear sepotong-sepotong, sehingga `s` ditemukan **secara eksak** dengan menelusuri titik patahnya (urutkan `lo_p / r_p` dan `hi_p / r_p`), bukan dengan iterasi bertoleransi. Ini penting agar TypeScript dan Rust menghasilkan hasil yang sama.
5. `g_p = clamp(s · r_p, lo_p, hi_p)`.
6. **Pembulatan** ke kelipatan `quantumMs` dengan *largest remainder*: bulatkan ke bawah, lalu bagikan sisa kuantum satu per satu ke fase dengan sisa pecahan terbesar yang belum mencapai `hi_p`. Seri diputus berdasarkan urutan `order`.
7. Verifikasi akhir: `Σ g_p = G_total` dan `lo_p ≤ g_p ≤ hi_p` untuk semua p.

**Maknanya.** `s` adalah rasio "hijau per kebutuhan" yang sama untuk semua fase yang tidak terkena batas. Artinya derajat kejenuhan (kebutuhan dibagi hijau) sama antar fase, prinsip yang sama dengan metode Webster (`g ∝ y`, bagian 15), hanya memakai kebutuhan aktual. Satu rumus menangani dua kondisi:
- **Anggaran lebih** (`s > 1`): semua fase mendapat margin sebanding dengan kebutuhannya.
- **Anggaran kurang** (`s < 1`): kekurangan ditanggung sebanding, dan `lo_p` (termasuk batas fairness) melindungi fase kecil.

**Sifat yang dijamin.** Hasil kontinu terhadap `g_req`. Menaikkan kebutuhan satu fase tidak pernah menurunkan hijaunya, dan tidak pernah menaikkan hijau fase lain. Pada langkah 3 sampai 5, hanya kebutuhan relatif yang berpengaruh. Pengecualiannya adalah uji pada langkah 2, yang memakai nilai mutlak.

**Sisa yang tidak tertampung.** Bila semua fase berkebutuhan sudah di `hi_p` dan anggaran masih tersisa, sisa dibagi rata di antara fase yang belum mencapai `hi_p`. Ini terjadi otomatis lewat `ε` pada langkah 3.

**Aturan pembanding `excessOverMinimum`** (aturan lama, dipertahankan untuk ablation `A8`): `e_p = max(0, g_req,p − lo_p)`, `S = G_total − Σ lo_p`, `g_p = lo_p + S · e_p / Σ e_p`, dengan iterasi water-filling untuk fase yang melewati `hi_p`. Kelemahannya: pembagian surplus bergantung pada `lo_p` dan bukan hanya pada kebutuhan.

**Contoh ilustrasi** (bukan pengukuran): `g_req = [33, 19,4; 7,8; 5,2]` detik, `lo = 10`, `hi = 45`, `G_total = 100`. Aturan `proportionalToNeed` memberi `s ≈ 1,654` dan hijau `45; 32,1; 12,9; 10`, dibulatkan menjadi `45; 32; 13; 10`. Aturan lama memberi `45; 35; 10; 10`, yaitu fase kedua mendapat 35 detik untuk kebutuhan 19,4 sementara fase ketiga hanya dapat minimum.

Karena siklus tetap, seluruh anggaran selalu terpakai. Fase dengan kebutuhan rendah bisa menerima lebih dari `g_req`, dan ini wajar. Alternatifnya (menghentikan hijau lebih awal) ditangani oleh aturan gap-out di 6.4. Pilihan lain yang ditunda: meminimalkan estimasi tundaan total (model Webster) sebagai ablation berikutnya.

### 6.4. Koreksi saat fase berjalan (hybrid)

Titik keputusan: setelah `g_min,p` terpenuhi, lalu setiap `Δt_dec`.

Pada titik keputusan fase aktif `c`, dengan `τ_e` hijau yang sudah berjalan dan `U` himpunan fase yang belum dilayani pada siklus ini:

1. Sisa anggaran hijau:
   `B_rem = G_total − Σ_{q selesai} g_q`
   (jumlah hijau fase yang sudah selesai dikurangkan dari anggaran siklus).
2. Hitung `g_req` untuk fase `c` dan semua fase di `U` (rumus 6.2 dengan `t_plan = sekarang`; untuk fase `c`, `T_c = 0` dan `N` adalah kondisi terkini).
3. Jalankan alokasi 6.3 atas fase `{c} ∪ U` dengan anggaran `B_rem`, dengan batas tambahan untuk fase aktif: `lo_c = max(lo_c, τ_e)` (hijau yang sudah lewat tidak bisa ditarik kembali).
4. Terapkan pembatas perubahan: `g_c ← clip( g_c, g_c(sebelumnya) − δ_step, g_c(sebelumnya) + δ_step )`.
5. Hysteresis: jika `| g_c(baru) − g_c(sebelumnya) | < ε_dec`, pertahankan nilai sebelumnya.
6. Fase di `U` mengambil sisa anggaran sesuai hasil alokasi ulang; fase yang sudah selesai tidak berubah.

**Gap-out (opsional, diaktifkan lewat ablation):** setelah `g_min,p`, bila `N_i = 0` dan `λ̂_i` rendah selama `τ_gap`, hijau fase p boleh diakhiri lebih awal. Waktu yang dihemat dialokasikan ke fase di `U` memakai langkah 3 di atas, sehingga siklus tetap.

**Keterbatasan yang diketahui:** fase pertama dalam siklus mengambil keputusan dengan informasi paling sedikit tentang fase berikutnya. Koreksi 6.4 mengurangi, bukan menghilangkan, efek ini.

---

## 7. Fairness: definisi operasional

### 7.1. Hubungan siklus tetap dan waktu merah

Karena `R_i = C − g_p − Y_p` (untuk `|P_i| = 1`) dengan `C` dan `Y_p` tetap, maka `ΔR_i = −ΔG_p`. Tambahan hijau pada satu fase selalu menambah merah di fase lain. Fairness bukan hasil otomatis dari siklus tetap, sehingga perlu batas eksplisit.

### 7.2. Batas fairness

Dua batas dapat dipakai. **Keputusan K4: v1 hanya memakai batas merah maksimum.** Batas penyimpangan dari baseline dicatat sebagai alternatif dan ditunda karena fungsinya tumpang tindih. Keduanya diterjemahkan menjadi batas bawah hijau:

| Batas | Rumus | Setara dengan |
|---|---|---|
| Merah maksimum (dipakai v1) | `R_i ≤ R_max,i` | `g_p ≥ C − Y_p − R_max,i` |
| Penyimpangan dari baseline | `|ΔG_p| ≤ δ_base · g_base,p` | `g_p ≥ (1 − δ_base)·g_base,p` (dan batas atas serupa) |

Batas bawah yang dihasilkan dimasukkan ke `lo_p` pada 6.3. Dengan demikian pelanggaran fairness tidak mungkin terjadi pada alokasi yang valid, dan tidak perlu mekanisme koreksi terpisah.

`R_max,i = κ · R_base,i` (`PR-13`, `PR-23`). Nilai `κ` tidak dikunci pada satu angka, melainkan **disapu** dalam eksperimen. Hasilnya dilaporkan sebagai kurva efisiensi terhadap fairness (rata-rata tunggu terhadap tunggu terlama).

**Kelayakan.** Bila `κ ≥ 1` dan `g_base` memenuhi batas min dan max serta `Σ g_base,p = G_total`, maka `g_base` sendiri memenuhi semua batas merah. Jadi himpunan alokasi yang valid tidak pernah kosong. Untuk `κ < 1` kelayakan tidak dijamin, dan engine harus menolak konfigurasi tak layak (6.3 langkah 1).

**Catatan sensitivitas (ditemukan saat menulis kontrak).** Pada siklus dengan banyak fase, merah adalah porsi besar siklus, sehingga batas relatif `κ · R_base` mudah tidak pernah mengikat. Contoh: 4 fase, `C = 120 s`, `Y = 3 s`, `g_base = 25 s` memberi `R_base = 92 s`. Batas baru mengikat hanya bila `κ · R_base < C − Y − g_min`, yakni `κ < 1,16` untuk `g_min = 10 s`. Maka `κ = 1,5` tidak membatasi apa pun, dan rentang sapuan yang bermakna sempit (sekitar 1,0 sampai 1,2). Karena itu `minGreenFraction` (ex `δ_base`) **dipertahankan sebagai batas opsional**: ia langsung membatasi hijau, bukan merah, jadi lebih peka. Keputusan K4 diperbarui di bagian 12.

---

## 8. Kualitas data dan fallback

| ID | Aturan | Definisi operasional | Nilai |
|---|---|---|---|
| `QC-01` | Kehilangan frame | Frame tidak diterima lebih lama dari `t_frame_loss` | `[TBD]` |
| `QC-02` | Kehilangan deteksi | Tidak ada deteksi sama sekali pada pendekatan i selama `t_no_det`, sementara pendekatan lain masih mendeteksi kendaraan (indikasi kamera atau jalur deteksi gagal, bukan jalan kosong) | `[TBD]` |
| `QC-03` | Lonjakan tidak masuk akal | `N_i` berubah lebih dari `ΔN_max` dalam satu `Δt_N` | `[TBD]` |
| `QC-04` | Kepercayaan rendah | Rata-rata confidence deteksi di bawah `conf_min` selama `t_conf` | `[TBD]` |
| `QC-05` | Kesalahan hitung terukur | `MAE_N` dari validasi terhadap ground truth manual melebihi batas | `[TBD]`, validasi offline |

Jika salah satu `QC` terpenuhi untuk pendekatan i, `q_data = 0` untuk pendekatan itu. Bila `q_data = 0` pada **salah satu** pendekatan, sistem masuk `fallback`: memakai `g_base` untuk siklus berikutnya dan kembali ke mode adaptif setelah `q_data = 1` stabil selama `t_recover`. Perpindahan dilakukan hanya pada batas siklus, bukan di tengah fase hijau, kecuali kegagalan terjadi pada fase aktif. Dalam kasus itu fase aktif diselesaikan sesuai `g_base` sisa.

---

## 9. Variabel evaluasi (EV)

Tidak dibaca oleh decision engine. Diukur sama persis pada sistem fixed-time dan adaptif.

### 9.1. Efisiensi

| ID | Variabel | Definisi operasional | Satuan |
|---|---|---|---|
| `EV-01` | `W_k` waktu tunggu kendaraan | Total waktu kendaraan k berada dalam `Z2` dengan kecepatan di bawah `v_q`, dari awal bergerak lambat hingga melewati stop line. Tidak sama dengan travel time | Detik |
| `EV-02` | `W̄_i` | Rata-rata `W_k` kendaraan pendekatan i dalam periode uji | Detik |
| `EV-03` | `W_max,i` | Nilai `W_k` terbesar pendekatan i dalam periode uji | Detik |
| `EV-04` | `Q̄_i`, `Q_max,i` | Rata-rata dan maksimum `N_i(t)` (dari ground truth atau simulasi, bukan dari output decision engine) | Kendaraan |
| `EV-05` | `Served_c` | Kendaraan yang melewati stop line pada siklus c | Kendaraan |
| `EV-06` | `Residual_i,c` | `N_i` pada akhir hijau pendekatan i di siklus c | Kendaraan |
| `EV-07` | `TT_k` travel time | Waktu k dari `Z1` hingga masuk `Z4` | Detik |
| `EV-08` | `C_actual,c` | Durasi siklus aktual, dipakai memeriksa kepatuhan: `|C_actual − C| ≤ ε_C` | Detik |
| `EV-09` | `g_p,c` | Hijau fase p pada siklus c, untuk distribusi (rata-rata, simpangan baku, min, max) | Detik |

### 9.2. Fairness

Fairness adalah objektif 2, sehingga diukur secara eksplisit.

| ID | Variabel | Rumus | Catatan |
|---|---|---|---|
| `EV-10` | Selisih waktu tunggu | `ΔW = max_i W̄_i − min_i W̄_i` | Semakin kecil semakin seimbang |
| `EV-11` | Rasio waktu tunggu | `ρ_W = max_i W̄_i / min_i W̄_i` | Hindari nilai penyebut nol |
| `EV-12` | Indeks Jain | `J = (Σ_i W̄_i)² / ( n · Σ_i W̄_i² )` | `J = 1` berarti setara; catatan: indeks Jain dirancang untuk manfaat, di sini dipakai sebagai ukuran sebaran |
| `EV-13` | Merah maksimum teramati | `max_{i,c} R_i,c` | Harus `≤ R_max` |
| `EV-14` | Hitungan pelanggaran | Jumlah siklus dengan `R_i > R_max` atau `g_p < lo_p` | Harus nol |
| `EV-15` | Indikator starvation | Jumlah siklus berturut-turut dengan `Residual_i > 0` pada pendekatan i | Rentang berturut-turut maksimum dilaporkan |

### 9.3. Validasi pengukuran

| ID | Variabel | Definisi | Satuan |
|---|---|---|---|
| `EV-16` | `MAE_N` | Rata-rata selisih mutlak antara `N_i` sistem dan hitungan manual pada sampel waktu | Kendaraan |
| `EV-17` | `MAE_λ` | Rata-rata selisih mutlak antara `λ_i` sistem dan hitungan manual | Kendaraan/detik |
| `EV-18` | `IDSW` | Jumlah pergantian ID pada kendaraan yang sama | Kejadian |

### 9.4. Rancangan perbandingan dan ablation

| Konfigurasi | Tujuan |
|---|---|
| `B0a` | Fixed-time, hijau dibagi sama rata, siklus `C` (pembanding lemah) |
| `B0b` | Fixed-time, `C` dan `g_base` dari metode Webster untuk permintaan rata-rata (pembanding utama; bagian 15) |
| `B0c` | Rencana fixed-time yang benar-benar berlaku di lokasi nyata (hanya bila data lapangan tersedia) |
| `B0d` | Fixed-time berjadwal: satu rencana Webster per setengah jam pada siklus `C` yang sama, dengan arus tiap setengah jam yang diketahui tepat |
| `B0e` | `B0d` yang jadwalnya berganti 10 menit terlambat |
| `A1` | Adaptif, `N` saja (`g_req = L_start + h·N`) |
| `A2` | Adaptif, `N + λ̂` model v1 |
| `A3` | Adaptif, model v2 (dengan utilisasi) |
| `A4` | A2 dengan koreksi hybrid dan tanpa gap-out |
| `A5` | A4 dengan gap-out |
| `A6` | A2 dengan demand score `D_i` (pembanding DEV.md) |
| `A7` | A2 dengan bobot seragam (`w_c = 1`), untuk mengukur nilai tambah pembobotan kelas |
| `A8` | A2 dengan aturan alokasi `excessOverMinimum`, untuk membandingkan aturan alokasi (K12) |
| `A9` | A2 dengan `minGreenFraction` 0,25 (bukan 0,5) |
| `A10` | A3 dengan `minGreenFraction` 0,25; konfigurasi yang disarankan |

Klaim keunggulan VROOO dinilai terhadap `B0b` (atau `B0c` bila ada); `B0a` hanya pembanding lemah. Untuk arus yang berpindah menurut jam, sebutkan juga hasilnya terhadap `B0d`. Konfigurasi yang dipilih dari sejumlah seed harus dikonfirmasi pada seed lain. Semua konfigurasi adaptif memakai `C` yang sama dengan baseline, sehingga selisih hasil berasal dari alokasi hijau. Skenario uji mengikuti DEV.md bagian 9 (normal, padat, tidak merata, lonjakan, satu arah jauh lebih padat, perubahan di tengah fase). Setiap konfigurasi dijalankan pada permintaan lalu lintas yang identik (seed yang sama dalam simulasi) dengan beberapa replikasi. Ukuran sampel dan uji statistik `[TBD]`.

---

## 10. Variabel pendukung (SV)

Dihasilkan oleh sistem observasi. Tidak menjadi input keputusan, tetapi diperlukan untuk menghasilkan `DV`.

| ID | Variabel | Peran |
|---|---|---|
| `SV-01` | Bounding box (x, y, w, h) | Posisi objek dalam citra |
| `SV-02` | Kelas objek | Motor, mobil, bus, truk, pedestrian (untuk analisis dan ablation `A7`) |
| `SV-03` | Confidence deteksi | Masukan `QC-04` |
| `SV-04` | Track ID | Kunci penghitungan unik |
| `SV-05` | Matriks homography `H` | Pemetaan piksel ke bidang jalan; harus didokumentasikan titik kalibrasinya |
| `SV-06` | Posisi dunia nyata (X, Y) | Untuk menghitung kecepatan dan keanggotaan zona |
| `SV-07` | Kecepatan kendaraan | Dasar kriteria antre (`v_q`) |
| `SV-08` | Timestamp frame | Dasar semua laju. Gunakan satu jam sistem |
| `SV-09` | Posisi kamera dan resolusi | Dokumentasi kalibrasi |
| `SV-10` | Jumlah pedestrian (opsional) | Hanya bila fase pedestrian diaktifkan |

---

## 11. Pemetaan dari BEGINNING.md

| Variabel di BEGINNING.md | Status di ODV ini |
|---|---|
| Jumlah kendaraan per arah, queue count | `DV-01` |
| Arrival rate, queue growth rate | `DV-03`, `DV-04` (definisi diperbaiki) |
| Queue discharge headway | `PR-09` (parameter kalibrasi) |
| Start-up time | `PR-10` |
| Min/max green, cycle, yellow, intergreen | `PR-01` sampai `PR-07` |
| Phase priority | Digantikan alokasi 6.3 |
| Pedestrian crossing, kecepatan, jarak | Hanya `g_ped` pada 4.1 |
| Queue waiting time, average waiting time | `EV-01` sampai `EV-03` |
| Throughput, residual queue | `EV-05`, `EV-06` |
| Queue length, max queue | `EV-04` |
| Vehicle type | `SV-02`, dan menentukan bobot `w_c` (`PR-21`) yang masuk `DV` |
| Speed, position | `SV` |
| Reaction time, acceleration, panjang dan lebar kendaraan | Ditunda. Tidak dipakai sampai ada kebutuhan yang terbukti dari hasil ablation |
| Jumlah lajur, lebar jalan, kapasitas, area konflik | Dicatat sebagai dokumentasi lokasi, bukan variabel keputusan |
| Cuaca, pencahayaan, waktu, hari | Dicatat sebagai metadata tiap sesi pengamatan |
| Fuel, CO₂, prediksi, kendaraan darurat | Pengembangan lanjutan |

---

## 12. Keputusan desain

Status **Disepakati** berarti dijawab langsung dalam diskusi. **Diterima** berarti diajukan sebagai usulan dan tidak ada keberatan; masih boleh diubah.

| ID | Keputusan | Hasil | Status |
|---|---|---|---|
| `K1` | Struktur fase | Fase bukan ketetapan. Didefinisikan di `Config` (`PR-22`), dan engine generik atas himpunan kelompok permintaan. Cakupan v1: `\|P_i\| = 1` | Disepakati |
| `K2` | Titik ukur `N_i` | `N_i(t_plan)` = median hitungan per frame dalam jendela pendek sebelum `t_plan` (usulan 3 s) | Diterima |
| `K3` | Lokasi `Z1` dan `d_arr` | Ditunda ke tahap lapangan. `d_arr` dan poligon zona menjadi parameter `Config`. Di simulator, kedatangan dibangkitkan di garis hulu | Diterima |
| `K4` | Batas fairness | `R_max,i = κ · R_base,i`, dengan `κ` disapu (rentang bermakna sempit, lihat 7.2). `δ_base` dipertahankan sebagai batas opsional `minGreenFraction` | Disepakati (diperbarui) |
| `K5` | Titik keputusan hybrid | Bertahap. v1: perencanaan awal siklus saja (`A2`). v2: titik keputusan `Δt_dec = 5 s` (`A4`). Gap-out belakangan (`A5`) | Diterima |
| `K6` | Jalur pengujian pertama | Simulation core headless dulu, lalu renderer web (2D, kemudian 3D), lapangan menyusul | Diterima |
| `K7` | Baseline | Dua baseline di simulator: `B0a` (sama rata) dan `B0b` (Webster, bagian 15), memakai skenario referensi. Di lokasi nyata ditambah `B0c` | Disepakati |
| `K8` | Kelas dan bobot | 3 kelas (motor, mobil, kendaraan berat). Bobot simulator tidak boleh identik dengan bobot engine, untuk menghindari uji melingkar: simulator memakai distribusi headway sendiri, engine diuji dengan galat bobot (misalnya ±20 persen) | Diterima |
| `K9` | Pedestrian di v1 | Tanpa fase pedestrian di simulasi v1. `g_ped = 0`, tetapi tetap ada di `Config` | Diterima |
| `K10` | Satuan waktu dan frekuensi | Semua durasi bilangan bulat milidetik. Engine dipanggil 1 Hz untuk keputusan, sedangkan waktu lampu dihitung controller | Diterima |
| `K11` | Belok kiri langsung | Ditandai per lajur di `Config` (`signalFree`). Simulator v1 boleh mengabaikannya dulu | Diterima |
| `K12` | Aturan alokasi hijau saat surplus atau defisit | `proportionalToNeed` (bagian 6.3). Aturan lama `excessOverMinimum` tetap tersedia lewat `demand.allocationRule` untuk ablation `A8`. Meminimalkan estimasi tundaan ditunda | Diputuskan atas permintaan "putuskan surplus dulu"; dapat diubah |
| `K13` | Penerapan lapangan multi-perangkat | Satu perangkat per lengan (persepsi, lampu, jadwal baseline lokal) dan satu perangkat keputusan yang menjalankan engine untuk seluruh persimpangan. Keselamatan bertumpu pada jadwal berbasis waktu dan fallback lokal, bukan pada pesan jaringan. Koordinasi antar-persimpangan di luar lingkup. Rincian: [`deployment.md`](deployment.md) | Disepakati |

---

## 13. Skema rekaman data (usulan)

Satu baris `observation` per kendaraan per frame (hanya untuk `SV` dan validasi):

```json
{
  "intersection_id": "I01",
  "frame_id": 10234,
  "timestamp": "[waktu sistem]",
  "track_id": 57,
  "approach": "north",
  "lane_id": "N2",
  "class": "motorcycle",
  "confidence": 0.87,
  "world_xy": [1.8, 14.2],
  "speed_mps": 0.3,
  "zone": "Z2"
}
```

Satu baris `plan_decision` per titik perencanaan:

```json
{
  "intersection_id": "I01",
  "cycle": 120,
  "t_plan": 0,
  "mode": "normal",
  "N": {"N": 12, "S": 9, "E": 4, "W": 3},
  "lambda_hat": {"N": 0.31, "S": 0.22, "E": 0.10, "W": 0.08},
  "T": {"N": 0, "S": 25, "E": 50, "W": 75},
  "g_req": {"N": 0, "S": 0, "E": 0, "W": 0},
  "g": {"N": 0, "S": 0, "E": 0, "W": 0},
  "fallback": false
}
```

Nilai-nilai di atas hanya ilustrasi format. Semua bidang `g_req` dan `g` diisi oleh algoritma pada saat berjalan.

Kunci `N`, `S`, `E`, `W` hanyalah contoh id kelompok permintaan. Id sebenarnya ditentukan di `Config`, dan bidang `approach` pada observation berarti `group_id`.

---

## 14. Riwayat perubahan

| Versi | Perubahan |
|---|---|
| 1 (BEGINNING.md) | Daftar variabel luas, tanpa pemisahan peran |
| 2.4 | Menambah keputusan `K13`: penerapan lapangan multi-perangkat (satu perangkat per lengan dan satu perangkat keputusan), rincian di [deployment.md](deployment.md). Menyelaraskan judul dan baris status dengan riwayat (judul sebelumnya masih 2.2 dan status K1 sampai K11) |
| 2.3 | Aturan alokasi hijau diganti menjadi `proportionalToNeed` dengan pengali tunggal dan pembulatan largest remainder (6.3, K12). Aturan lama dipertahankan sebagai pembanding `A8`. Menambah `A8` dan `demand.allocationRule` di kontrak |
| 2.2 | Nama project VROOO. Fase dan kelompok permintaan menjadi data di `Config` (`PR-22`). Keputusan K1 sampai K11 ditetapkan (bagian 12). Fairness memakai `R_max,i = κ · R_base,i` dengan sapuan `κ`. Baseline menjadi `B0a`, `B0b` (Webster), dan `B0c`. Menambah bagian 15 (metode Webster dan referensi). Kelas kendaraan disederhanakan menjadi 3 |
| 2.1 | Kelas kendaraan menjadi bobot ekv pada semua input keputusan (`PR-21`), sesuai koreksi bahwa motor, mobil, bus, dan truk memengaruhi keputusan secara berbeda |
| 2 | Memisahkan DV/PR/OV/EV/SV. Memindahkan penghitungan growth ke arrival line. Mengganti demand score abstrak dengan estimasi kebutuhan hijau berdimensi detik. Menyatukan fairness menjadi batas bawah hijau. Memperbaiki bentrok notasi `G_i`. Menetapkan `R_i = C − g_i − Y_i` |

---

## 15. Baseline fixed-time: metode Webster

### 15.1. Tujuan

Baseline utama (`B0b`) harus berupa lampu fixed-time yang **disetel dengan baik**. Mengalahkan pembagian hijau sama rata tidak membuktikan apa-apa, karena rencana semacam itu hampir pasti buruk bila arus tiap fase berbeda. Metode Webster memberi siklus dan pembagian hijau yang meminimalkan rata-rata penundaan untuk permintaan rata-rata. Keunggulan VROOO yang diharapkan ada pada fluktuasi di sekitar rata-rata itu, yang tidak bisa ditanggapi fixed-time.

### 15.2. Masukan

| Masukan | Sumber |
|---|---|
| Fase dan kelompok permintaan | `PR-22` |
| `q_ref,i` arus referensi | `PR-24` |
| `s_i` arus jenuh | `PR-25`, dihitung dari `h` (`PR-09`) |
| `L_start`, `Y_p`, `AR_p`, `e_p` | `PR-10`, `PR-02`, `PR-03`, `PR-26` |

Semua arus dalam ekv/jam, konsisten dengan bobot kelas `w_c` (`PR-21`).

### 15.3. Rumus

1. Rasio arus kritis tiap fase: `y_p = max_{i∈A_p} ( q_ref,i / s_i )`.
2. Jumlah rasio: `Y = Σ_p y_p`. Syarat `Y < 1`.
3. Waktu hilang tiap fase: `l_p = L_start + (Y_p + AR_p) − e_p`, dan `L = Σ_p l_p`.
4. Siklus optimum Webster: `C = ( 1,5 · L + 5 ) / ( 1 − Y )`. Bulatkan ke detik. Hasil ini menjadi `PR-01` untuk skenario referensi.
5. Hijau efektif: `g^e_p = ( C − L ) · y_p / Y`.
6. Hijau tampilan (yang dinyalakan): `g_base,p = g^e_p + l_p − Y_p − AR_p = g^e_p + L_start − e_p`.
7. Bulatkan ke detik, lalu koreksi sisa pembulatan (ke fase dengan `y_p` terbesar) agar `Σ_p g_base,p = G_total` (6.1). Periksa `g_min,p ≤ g_base,p ≤ g_max,p`. Bila tidak terpenuhi, laporkan dan jangan diam-diam diklip.

Pemeriksaan konsistensi: `Σ_p g_base,p = (C − L) + Σ_p (L_start − e_p) = C − Σ_p (Y_p + AR_p) = G_total`.

### 15.4. Contoh ilustrasi

Angka berikut hanya ilustrasi, **bukan hasil pengukuran**. Empat fase, tiap fase satu kelompok, `s_i = 1800` ekv/jam, dan `l_p = 4 s` untuk semua fase (`L = 16 s`).

| Fase | `q_ref` (ekv/jam) | `y_p` | Hijau efektif Webster | Hijau efektif sama rata |
|---|---|---|---|---|
| 1 | 600 | 0,333 | sekitar 49 s | 28,6 s |
| 2 | 450 | 0,250 | sekitar 37 s | 28,6 s |
| 3 | 200 | 0,111 | sekitar 16 s | 28,6 s |
| 4 | 150 | 0,083 | sekitar 12 s | 28,6 s |

Di sini `Y = 0,778` dan `C ≈ 130 s`. Dengan pembagian sama rata, kapasitas fase 1 hanya sekitar `1800 · 28,6 / 130 ≈ 394` ekv/jam, padahal permintaannya 600. Antrean fase 1 akan terus menumpuk. Itu sebabnya `B0a` hanya pembanding lemah.

### 15.5. Asumsi dan batas

- Kedatangan acak, stabil sepanjang waktu, dan tidak jenuh (`Y < 1`).
- Dioptimalkan untuk permintaan **rata-rata**. Tidak merespons fluktuasi, dan di situlah VROOO diuji.
- Meminimalkan rata-rata penundaan. Tidak menjamin fairness atau waktu tunggu terlama yang kecil.
- Bila `Y` mendekati atau melebihi 1, rumus tidak berlaku. Tetapkan `C` secara manual dan catat alasannya.
- Koefisien 1,5 dan 5 berasal dari kalibrasi Webster pada kondisi tertentu. Pedoman lokal (PKJI/MKJI) memakai bentuk yang serupa, tetapi koefisien dan nilai ekr lokal perlu diverifikasi.
- Di lokasi nyata, rencana yang benar-benar berlaku ditambahkan sebagai `B0c`. Webster tidak menggantikannya.

### 15.6. Referensi

Daftar ini ditulis dari pengetahuan umum dan **belum diverifikasi ke sumber primer**. Periksa sitasi dan edisi sebelum dikutip dalam laporan.

- Webster, F. V. (1958). *Traffic Signal Settings*. Road Research Technical Paper No. 39. Her Majesty's Stationery Office, London.
- Pedoman Kapasitas Jalan Indonesia (PKJI) dan Manual Kapasitas Jalan Indonesia (MKJI): bagian simpang bersinyal, termasuk nilai ekuivalen kendaraan.
- Highway Capacity Manual (Transportation Research Board): arus jenuh, waktu hilang, dan simpang bersinyal.

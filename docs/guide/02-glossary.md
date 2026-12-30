# 2. Istilah dan notasi

Bagian ini adalah kamus. Bacalah sekilas lebih dulu, lalu kembali ke sini bila menemukan istilah asing di bagian lain. Kolom terakhir menunjuk ke nama di kode atau ID di [`ODV.md`](../ODV.md).

## 2.1 Persimpangan dan sinyal

| Istilah | Arti | Di kode / ODV |
|---|---|---|
| **Pendekatan** (*approach*) | Satu lengan jalan yang menuju persimpangan, misalnya dari utara | `ODV 1.1` |
| **Kelompok permintaan** (*demand group*) | Satu antrean yang bisa dihitung: satu pendekatan penuh (`N`) atau satu pergerakan (`N-lurus`). Id-nya ditentukan di konfigurasi, bukan tetap | `Config.groups` |
| **Fase** | Selang waktu ketika satu atau lebih kelompok mendapat hijau bersamaan. Definisinya data di konfigurasi | `Config.phases`, `PR-22` |
| **Siklus** (*cycle*) | Satu putaran lengkap semua fase. Durasinya `C` | `cycleMs`, `PR-01` |
| **Hijau** (*green*) | Waktu sebuah fase boleh jalan | `greenMs`, `g_p` |
| **Kuning** (*yellow*) | Peringatan setelah hijau. Tidak diubah engine | `yellowMs`, `PR-02` |
| **All-red** | Selang ketika semua arah merah setelah kuning, untuk mengosongkan persimpangan | `allRedMs`, `PR-03` |
| **Antar-hijau** (*intergreen*) | Kuning ditambah all-red | `Y_p + AR_p` |
| **Merah** | Sisa siklus sebuah arah. Di panduan ini all-red dihitung merah | `groupRedMs`, `R_i` |
| **Garis berhenti** (*stop line*) | Garis tempat kendaraan menunggu. Acuan semua jarak | `Z3` |
| **Zona Z1 sampai Z4** | Z1 garis hulu tempat kedatangan dihitung, Z2 zona antrean, Z3 garis berhenti, Z4 zona keluar | `ODV bagian 2` |
| **Fixed-time** | Lampu dengan rencana tetap sepanjang waktu | baseline `B0a`, `B0b` |
| **Adaptif** | Lampu yang durasinya menyesuaikan kondisi terdeteksi | engine VROOO |
| **Anggaran hijau** | Total hijau yang bisa dibagi: `C − Σ(kuning + all-red)` | `greenBudget()`, `G_total` |
| **Rencana (Plan)** | Keputusan engine untuk satu siklus: hijau, kuning, all-red tiap fase | `Plan` |
| **Rencana baseline** | Hijau acuan per fase. Dipakai sebagai cadangan (fallback) | `baseGreenMs`, `PR-19` |

## 2.2 Lalu lintas

| Istilah | Arti | Di kode / ODV |
|---|---|---|
| **Antrean** | Kendaraan yang sedang menunggu di garis berhenti. Hanya yang berada di zona antrean dan memenuhi kriteria menunggu | `N_i`, `DV-01` |
| **Kelas kendaraan** | Pengelompokan menurut perilaku pelepasan: motor, mobil, kendaraan berat (bus dan truk digabung) | `Config.classes` |
| **ekv** (ekuivalen kendaraan) | Satuan beban terhadap mobil. 1 mobil = 1 ekv. Motor sekitar 0,3, kendaraan berat sekitar 1,3 pada contoh. Bobot = headway kelas ÷ headway mobil | `w_c`, `PR-21` |
| **Headway pelepasan** | Selang waktu antara dua kendaraan berurutan melewati garis berhenti saat antrean dilepas | `headwayMs` (`h`), `PR-09` |
| **Arus jenuh** (*saturation flow*) | Jumlah ekv maksimum yang bisa lewat per jam bila hijau terus-menerus dan antrean tidak habis. `s = 3600 ÷ h` untuk satu lajur | `PR-25` |
| **Start-up lost time** | Waktu yang terbuang di awal hijau sebelum pelepasan mencapai laju penuh | `startLostMs`, `L_start`, `PR-10` |
| **Perpanjangan hijau efektif** | Bagian kuning dan all-red yang masih dimanfaatkan kendaraan untuk lewat | `extensionMs`, `e`, `PR-26` |
| **Waktu hilang** (*lost time*) per fase | `l_p = L_start + kuning + all-red − e`. Waktu dalam satu fase yang tidak produktif | `ODV bagian 15` |
| **Laju kedatangan** | Kendaraan (dalam ekv) yang tiba per detik di garis hulu Z1 | `λ_i`, `DV-03` |
| **Rasio arus** `y` | Arus kritis fase dibagi arus jenuh. Ukuran seberapa padat fase itu | `ODV bagian 15` |
| **Derajat kejenuhan** | Kebutuhan dibagi kapasitas hijau. Di VROOO alokasi menyamakannya antar fase (lihat [04](04-formulas.md)) | |
| **Utilisasi** `ρ` | `λ̂ × h`. Bagian waktu pelepasan yang dihabiskan melayani kedatangan baru | model V2 |
| **Residual queue** | Kendaraan yang masih tersisa setelah hijau berakhir | `EV-06` |
| **Throughput** | Jumlah kendaraan yang lewat per jam | `EV-05` |
| **Waktu tunggu** | Dari tiba di ekor antrean sampai dilepas. **Bukan** waktu tempuh dari garis hulu | `EV-01` |
| **Waktu tempuh** | Dari garis hulu sampai keluar persimpangan. Berbeda dari waktu tunggu | `EV-07` |
| **Berhenti** (*stop*) | Kendaraan dihitung berhenti bila waktu tunggunya sedikitnya 1 detik | `stopThresholdMs` |

## 2.3 Algoritma

| Istilah | Arti | Di kode / ODV |
|---|---|---|
| **Kebutuhan hijau** `g_req` | Perkiraan detik hijau yang dibutuhkan sebuah fase | `requiredGreenMs()`, `ODV 6.2` |
| **Batas efektif** `lo`, `hi` | Hijau minimum dan maksimum yang boleh dialokasikan ke sebuah fase, sudah memasukkan batas keadilan | `phaseBounds()` |
| **Pengali** `s` | Satu angka bersama yang mengalikan kebutuhan semua fase pada alokasi `proportionalToNeed` | `solveProportional()` |
| **`proportionalToNeed`** | Aturan alokasi bawaan: hijau sebanding kebutuhan, dibatasi `[lo, hi]`, total pas dengan anggaran | `ODV 6.3`, `K12` |
| **`excessOverMinimum`** | Aturan alokasi lama (pembanding ablation A8) | `allocateExcess()` |
| **Bentuk baseline** | Hasil alokasi bila tidak ada fase yang butuh lebih dari minimumnya: pembagian mengikuti rencana baseline | `baselineShape` |
| **Kuantum** | Kelipatan pembulatan durasi hijau, bawaan 1000 ms | `quantumMs` |
| ***Largest remainder*** | Cara membulatkan sambil menjaga jumlah tetap pas | `roundLargestRemainder()` |
| **Median** | Nilai tengah. Dipakai untuk `N_i` agar tahan terhadap deteksi yang berkedip | `median()` |
| **EMA** (*exponential moving average*) | Rata-rata bergerak yang bobotnya menurun menurut usia data | `emaAlpha()` |
| **Konstanta waktu** `τ` | Seberapa lama EMA "mengingat". `τ` besar berarti lambat bereaksi | `arrival.tauMs`, `PR-11` |
| **Histeresis** | Dua ambang berbeda untuk masuk dan keluar suatu mode, agar tidak berpindah-pindah | `density.enterEkv`, `exitEkv` |
| **Mode kepadatan tinggi** | Mode yang aktif bila total antrean melewati ambang. Memakai batas hijau khusus bila diisi | `Mode` |
| **Fallback** | Kembali ke rencana baseline karena data tidak layak | `Plan.fallback`, `ODV bagian 8` |
| **Hybrid** | Koreksi durasi hijau di tengah fase. **Belum diimplementasikan** | `FEATURE_NOT_IMPLEMENTED` |
| **Gap-out** | Mengakhiri hijau lebih awal bila antrean habis. **Belum diimplementasikan** | `ODV 6.4` |

## 2.4 Keadilan

| Istilah | Arti | Di kode / ODV |
|---|---|---|
| **Fairness** | Keseimbangan waktu tunggu antar arah | tujuan 2 |
| **Starvation** | Satu arah terus-menerus diabaikan | `EV-15` |
| **Batas merah** `R_max,i` | Waktu merah terbesar yang diizinkan bagi kelompok `i`: `κ × R_base,i` | `PR-13` |
| **κ** (kappa) | Pengali batas merah. `κ = 1` berarti merah tidak boleh melebihi merah pada baseline | `fairness.kappa`, `PR-23` |
| **`minGreenFraction`** | Hijau fase tidak boleh kurang dari pecahan ini dari hijau baseline | `fairness.minGreenFraction` |
| **Indeks Jain** | Ukuran keseragaman. 1 berarti semua arah sama. Makin kecil makin timpang | `EV-12` |
| **Selisih tunggu antar arah** `ΔW` | Rata-rata tunggu terbesar dikurangi terkecil antar arah | `EV-10` |

## 2.5 Data dan kontrak

| Istilah | Arti |
|---|---|
| **Config** | Konfigurasi persimpangan: fase, kelompok, bobot, batas, parameter. Berganti hanya di batas siklus |
| **Observation** | Keluaran Perception tiap detik: antrean dan kedatangan per kelompok per kelas, serta penanda valid |
| **Signal** | Status dari Controller: fase aktif, tahap (hijau, kuning, all-red), waktu berjalan |
| **State** | Ingatan engine antar panggilan. Hanya engine yang menulisnya, pemanggil menyimpannya |
| **Plan** | Keputusan engine untuk satu siklus |
| **Diagnostics** | Rincian perhitungan untuk log, tidak dibaca Controller |
| **Ditolak** (*rejected*) | Engine menolak masukan dan mengembalikan kode kesalahan. Controller memakai baseline (`safeAction: useBasePlan`) |
| **Fungsi murni** | Hasil hanya bergantung pada argumen. Tanpa jam, berkas, atau jaringan |
| **Golden vector** | Pasangan `request` dan `response` JSON hasil engine referensi, dipakai untuk menguji implementasi lain |
| **Semver** | Penomoran versi `mayor.minor.patch` yang dipakai kontrak |
| **Cold start** | Panggilan pertama tanpa State (`state = null`). Engine memulai dari keadaan kosong (`initState()`) |
| **SR dan PL** | Aturan semantik konfigurasi (SR-01 sampai SR-12) dan invarian rencana (PL-01 sampai PL-09) |

## 2.6 Eksperimen

| Istilah | Arti |
|---|---|
| **Seed** | Bilangan awal pembangkit acak. Seed yang sama menghasilkan lalu lintas yang sama persis |
| **Common random numbers (CRN)** | Semua kontroler pada seed yang sama menghadapi kendaraan yang identik, termasuk headway pelepasan tiap kendaraan |
| **Baseline** | Pembanding: `B0a` sama rata, `B0b` Webster, `B0c` rencana nyata di lokasi, `B0d` dan `B0e` dua jadwal Webster |
| **Ablation** | Mengubah satu komponen untuk melihat pengaruhnya: A1 sampai A10 |
| **Pemanasan** (*warm-up*) | Bagian awal simulasi yang dikeluarkan dari statistik (5 menit pada eksperimen, 0 pada tampilan 2D) |
| **P95** | Persentil ke-95: 95 persen kendaraan menunggu tidak lebih lama dari angka ini |
| **Selang kepercayaan 95 persen** | Rentang tempat rata-rata sebenarnya berada dengan keyakinan 95 persen, menurut variasi antar seed |
| **Perbandingan berpasangan** | Selisih dihitung per seed (lalu lintas yang sama), bukan selisih dua rata-rata |
| **Belum terlayani** | Kendaraan yang masih menunggu saat simulasi berakhir. Tidak masuk rata-rata tunggu |
| **Penyensoran** (*censoring*) | Hanya kendaraan yang sudah lewat yang dihitung, sehingga rata-rata tunggu bisa tampak lebih kecil dari kenyataan saat antrean menumpuk |

## 2.7 Tabel simbol

| Simbol | Arti | Satuan | Di kode (`Config` atau fungsi) | ID ODV |
|---|---|---|---|---|
| `C` | Durasi siklus | ms | `cycleMs` | `PR-01` |
| `Y_p` | Kuning fase `p` | ms | `phases[].yellowMs` | `PR-02` |
| `AR_p` | All-red setelah fase `p` | ms | `phases[].allRedMs` | `PR-03` |
| `G_total` | Anggaran hijau satu siklus | ms | `greenBudget()` | `ODV 6.1` |
| `g_min,p`, `g_max,p` | Batas hijau fase | ms | `greenMinMs`, `greenMaxMs` | `PR-04`, `PR-05` |
| `g_base,p` | Hijau baseline | ms | `baseGreenMs` | `PR-19` |
| `g_p` | Hijau hasil keputusan | ms | `Plan.phases[].greenMs` | `OV-01` |
| `N_i` | Antrean kelompok `i` | ekv | `groupQueueEkv()` | `DV-01` |
| `λ_i`, `λ̂_i` | Laju kedatangan, dan versi terhaluskan | ekv/s | `lambdaHatEkvPerS` | `DV-03`, `DV-04` |
| `T_p` | Waktu menuju hijau fase `p` | ms | `toGreen` di `adaptiveDecision()` | `DV-05` |
| `N̂_p` | Perkiraan antrean saat hijau mulai | ekv | di `requiredGreenMs()` | `ODV 6.2` |
| `g_req,p` | Kebutuhan hijau | ms | `requiredGreenMs()` | `ODV 6.2` |
| `lo_p`, `hi_p` | Batas efektif | ms | `phaseBounds()` | `ODV 4.1` |
| `s` | Pengali alokasi | tanpa satuan | `solveProportional()` | `ODV 6.3` |
| `h` | Headway pelepasan 1 ekv | ms/ekv | `saturation.headwayMs` | `PR-09` |
| `L_start` | Start-up lost time | ms | `saturation.startLostMs` | `PR-10` |
| `w_c` | Bobot ekv kelas `c` | ekv/kendaraan | `classes[].weight` | `PR-21` |
| `ρ` | Utilisasi `λ̂ × h` | tanpa satuan | model V2 | |
| `ρ_max` | Batas utilisasi model V2 | tanpa satuan | `demand.rhoMax` | |
| `κ` | Pengali batas merah | tanpa satuan | `fairness.kappa` | `PR-23` |
| `f` | Pecahan hijau minimum | tanpa satuan | `fairness.minGreenFraction` | |
| `α` | Faktor EMA | tanpa satuan | `emaAlpha()` | |
| `τ` | Konstanta waktu EMA | ms | `arrival.tauMs` | `PR-11` |
| `R_i` | Merah kelompok `i` | ms | `Plan.groupRedMs` | `OV-03` |
| `ε` | Kebutuhan minimum agar pembagian tidak nol | ms | `NEED_EPSILON_MS` = 1 | |
| `q` | Kuantum pembulatan | ms | `quantumMs` | |

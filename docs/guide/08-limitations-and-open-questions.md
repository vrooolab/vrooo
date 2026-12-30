# 8. Batasan dan pertanyaan terbuka

Bagian ini jujur tentang apa yang **belum** ada, apa yang bisa membuat hasil menyesatkan, dan ke mana proyek dapat berkembang. Gunakan sebagai daftar periksa sebelum mengutip hasil proyek.

## 8.1 Yang belum diimplementasikan

| Hal | Keadaan | Catatan |
|---|---|---|
| **Hybrid** (koreksi hijau di tengah fase) | Ditolak `FEATURE_NOT_IMPLEMENTED` | Rancangan di [`ODV.md` 6.4](../ODV.md). Engine hanya merencanakan di awal siklus |
| **Gap-out** (akhiri hijau lebih awal) | Ditolak | Bagian dari rancangan yang sama |
| **Persimpangan multi-lajur** | Belum benar | `lanes` di `Config` belum dipakai pada kebutuhan hijau (satu `h` global). Simulator memakai satu lajur ekuivalen per arah untuk menghindarinya |
| **Kelompok dilayani lebih dari satu fase** | Ditolak (SR-02) | Mis. belok kanan terproteksi. Skema tidak melarangnya, batas keadilannya belum didefinisikan |
| **Fase pedestrian** | Belum ada | Bidang `pedestrianGreenMinMs` sudah ikut batas bawah (bernilai 0) |
| **Belok kiri langsung** | Belum dimodelkan | Ditandai per lajur di konfigurasi, simulator mengabaikannya |
| **Persepsi nyata** (kamera, YOLO, tracker) | Belum ada | Simulator hanya meniru keluarannya |
| **Controller dan perangkat keras** | Belum ada | Prototipe Controller + Safety hanya di simulator |
| **Komunikasi antar-perangkat dalam satu persimpangan** (satu perangkat per lengan, satu perangkat keputusan) dan **penyimpanan data** | Belum ada | Rancangan di [`../deployment.md`](../deployment.md) |
| **Komunikasi antar-persimpangan** (koordinasi, platoon) dan daya surya | Belum ada | Di luar lingkup tahap ini |
| **Situs publik** | Belum ada | Halaman depan serta tampilan 2D dan 3D sudah ada, baru dijalankan lokal |
| **Implementasi engine kedua (Rust)** | Belum dimulai | Golden vectors dan tes sifat sudah siap sebagai ukuran kesesuaian |

## 8.2 Batas model simulator

1. **Model antrean titik dengan headway**, bukan car-following. Kendaraan tidak punya posisi fisik di dalam model, dan antrean tidak punya panjang fisik. Tampilan 2D dan 3D menggambar posisi dari waktu.
2. **Satu lajur ekuivalen per arah**, semua kendaraan lurus, tanpa pejalan kaki, tanpa gangguan seperti kendaraan mogok atau kecelakaan.
3. **Perilaku motor** (menyelip, berkelompok di depan antrean) tidak dimodelkan. Yang ada hanya headway pelepasannya.
4. **Parameter asumsi.** Headway, bobot kelas, start-up lost time, perpanjangan hijau, dan skenario arus belum dikalibrasi ke lokasi nyata.
5. **Persepsi sempurna** pada eksperimen berseed. Derau dicoba terpisah, tidak dalam laporan.
6. **Kedatangan Poisson.** Lalu lintas nyata sering bergerombol karena lampu di hulu (platoon).

## 8.3 Ancaman terhadap validitas hasil

| Ancaman | Penjelasan | Penanganan sekarang |
|---|---|---|
| **Penyensoran** | Rata-rata tunggu hanya dari kendaraan yang sudah lewat | Kolom "Belum terlayani", grafik antrean tidak disensor |
| **Perbandingan ganda** | Banyak uji, tanpa koreksi | Dicatat sebagai peringatan. Belum ada koreksi |
| **Baseline lemah** | Mengalahkan pembagian sama rata tidak berarti apa-apa | Baseline utama Webster dengan arus rata-rata yang diketahui tepat |
| **Pengetahuan baseline** | Webster mengetahui arus rata-rata dengan tepat, sesuatu yang tidak selalu ada di lapangan | Dinyatakan di laporan. Membuat baseline kuat |
| **Uji bobot kelas tidak sah** | Campuran kelas sama di semua arah | Dicatat. Perlu skenario campuran berbeda per arah |
| **Sirkularitas bobot** | Bila simulator dan engine memakai bobot yang sama persis, engine "tahu kebenaran" | Opsi `engineWeightError` tersedia, belum dipakai dalam laporan |
| **Satu jenis simulator** | Hasil belum diperiksa dengan simulator independen (mis. SUMO) | Belum dilakukan |
| **Model sendiri** | Penulis model sama dengan penulis kontroler | Perlu pembanding dari data lapangan |

## 8.4 Celah teknis yang diketahui

1. **`T_p` dari rencana baseline.** Waktu menuju hijau dihitung dari baseline, bukan rencana yang sedang disusun. Itu perkiraan kasar.
2. **`κ` hampir tidak pernah mengikat** pada siklus banyak fase. `minGreenFraction` lebih peka. Pemilihan batas keadilan yang tepat masih terbuka.
3. **Alokasi menggunakan semua anggaran.** Karena siklus tetap, fase berkebutuhan rendah tetap bisa menerima lebih dari kebutuhannya, dan sisa yang tidak tertampung dibagi rata. Ini konsekuensi siklus tetap, dan gap-out dimaksudkan menjadi jawabannya.
4. **Aturan fallback sederhana.** Satu kelompok tidak valid memaksa seluruh persimpangan ke baseline. Belum ada fallback per arah.
5. **Bobot kelas tetap**, tidak belajar dari data lokasi. Kalibrasi `h` dan `w_c` dari rekaman nyata belum dilakukan.

## 8.5 Pertanyaan riset yang terbuka

1. **Mengapa `A2` kalah rata-rata pada `uneven`** sementara `A1`, `A3`, dan `A10` menang? Hipotesis di [06, bagian 6.6](06-experiments-and-results.md) belum diuji.
2. **Apakah bobot kelas benar-benar membantu** bila arah memiliki campuran kendaraan berbeda? Butuh skenario dan ablation baru.
3. **Seberapa sensitif keputusan terhadap galat bobot dan derau persepsi?** `engineWeightError` dan persepsi berderau tersedia, tetapi belum dijalankan berseed.
4. **Apakah meminimalkan estimasi tunda total** (model tunda Webster) lebih baik daripada menyamakan derajat kejenuhan? Ide ablation berikutnya.
5. **Berapa nilai `minGreenFraction` dan `κ` yang masuk akal?** Dua titik sudah diuji, 0,5 dan 0,25, dan 0,25 jauh lebih baik pada `shift`. Kurva lengkap efisiensi terhadap keadilan belum dibuat, dan nilai untuk lokasi nyata harus mempertimbangkan pejalan kaki.
6. **Apakah hybrid dan gap-out menambah manfaat** dibanding perencanaan di awal siklus saja (ablation A4 dan A5 di ODV)? Keduanya mengubah hijau yang sedang berjalan, jadi tidak cocok dengan papan hitung mundur: angkanya akan melompat. Di simpang yang sudah punya papan itu, papannya dimatikan atau koreksinya berhenti sebelum hitungan mulai tampil.
7. **Seberapa baik hasil bertahan di data nyata?** Perlu video lapangan untuk validasi persepsi dan kalibrasi `h` dan `w_c`.

## 8.6 Jalur pengembangan yang diusulkan

Urutan di bawah mengikuti ketergantungan, bukan jadwal:

1. **Skenario campuran kelas** dan eksperimen ketahanan (galat bobot, derau persepsi).
2. **Perbaiki `lanes`** pada kebutuhan hijau agar persimpangan multi-lajur benar.
3. **Hybrid dan gap-out**, lalu ablation A4 dan A5.
4. **Persepsi offline** pada video lapangan: ukur kesalahan hitung antrean dan kelas, kalibrasi `h` dan `w_c`, dan jadikan data sebagai masukan simulator.
5. **Controller dan Safety** pada perangkat nyata (mikrokontroler terpisah sebagai pengawas), lampu LED di maket, uji injeksi kegagalan. Rancangan penerapan multi-perangkat (satu perangkat per lengan dan satu perangkat keputusan) ada di [`../deployment.md`](../deployment.md).
6. **Migrasi engine ke Rust** dengan golden vectors yang sama.
7. **Situs publik** untuk edukasi, dengan label bahwa itu simulasi.

## 8.7 Bacaan lanjut

Daftar ini berasal dari pengetahuan umum dan **belum diverifikasi ke sumber primer**. Periksa sitasi dan edisinya sebelum dikutip.

- Webster, F. V. (1958). *Traffic Signal Settings*. Road Research Technical Paper No. 39. HMSO, London.
- Pedoman Kapasitas Jalan Indonesia (PKJI) dan Manual Kapasitas Jalan Indonesia (MKJI): bagian simpang bersinyal, termasuk nilai ekuivalen kendaraan.
- *Highway Capacity Manual* (Transportation Research Board): arus jenuh, waktu hilang, simpang bersinyal.
- Konsep yang layak dipelajari: *saturation flow*, teori antrean, *actuated signal control*, *max-pressure control*.

Dokumen formal proyek: [`ODV.md`](../ODV.md). Catatan sejarah: [`../archive/`](../archive/).

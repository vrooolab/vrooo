# Catatan Awal: Variabel Penelitian VROOO

> **Status dokumen (arsip).** Catatan awal berisi daftar variabel penelitian dari tahap pertama, sebelum ruang lingkup dipersempit. Cakupannya luas, dan sebagian besar variabel tidak dipakai sebagai input keputusan. Yang berlaku sekarang: [DEV.md](DEV.md) (keputusan desain, juga arsip) dan [ODV.md](../ODV.md) (definisi variabel dan rumus). Peta dari variabel di sini ke ODV ada di ODV bagian 11. Gaya tulisan diubah menjadi gaya catatan dan tautan eksternal yang ikut tersalin dihapus. Substansi tidak diubah.

Daftar ini mencakup variabel untuk proyek **Autonomous Adaptive Traffic Light Signal System**. Variabel yang diteliti tidak terbatas pada karakteristik kendaraan, tetapi juga mencakup **kondisi lalu lintas, perilaku kendaraan, kapasitas persimpangan, dan performa sistem pengambilan keputusan lampu lalu lintas**.

Karena sistem bersifat *adaptive*, tujuan akhirnya bukan sekadar mengetahui berapa lama kendaraan membutuhkan waktu untuk melewati persimpangan, melainkan menentukan **kapan lampu harus berubah, berapa lama durasi hijau yang ideal, dan jalur mana yang diprioritaskan berdasarkan kondisi aktual**.

Variabel dibagi ke dalam beberapa kelompok agar dapat dipakai sebagai dasar penelitian, pengumpulan dataset, perancangan algoritma, dan pengujian prototipe.

## 1. Variabel karakteristik kendaraan

Kelompok ini berkaitan dengan karakteristik fisik dan pergerakan kendaraan. Sebagian besar dapat diperoleh melalui YOLO dan object tracking.

| Variabel                     | Satuan   | Kegunaan                                                        |
| ---------------------------- | -------- | --------------------------------------------------------------- |
| Jenis kendaraan              | Kategori | Motor, mobil, bus, truck, dan lainnya                           |
| Jumlah kendaraan             | Unit     | Menghitung volume kendaraan                                     |
| Jarak kendaraan ke stop line | Meter    | Mengetahui posisi kendaraan terhadap persimpangan               |
| Kecepatan kendaraan          | km/jam   | Mengukur kecepatan aktual                                       |
| Percepatan kendaraan         | m/s²     | Mengetahui perubahan kecepatan                                  |
| Panjang kendaraan            | Meter    | Memperkirakan ruang yang digunakan                              |
| Lebar kendaraan              | Meter    | Memperkirakan kebutuhan ruang jalan                             |
| Waktu kedatangan             | Detik    | Mengetahui kapan kendaraan tiba di antrean                      |
| Waktu berhenti               | Detik    | Mengukur durasi kendaraan menunggu                              |
| Waktu melintasi persimpangan | Detik    | Mengukur waktu yang dibutuhkan untuk melewati area persimpangan |

**Catatan:** Jarak kendaraan diukur terhadap *stop line*, bukan terhadap posisi lampu lalu lintas. Stop line adalah titik referensi yang lebih relevan dalam pengaturan lalu lintas.

## 2. Variabel akselerasi dan pergerakan kendaraan

Kelompok ini berkaitan dengan akselerasi dan waktu respons kendaraan. Beberapa jenis waktu perlu dipisahkan:

| Variabel                | Penjelasan                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------ |
| Reaction time           | Waktu sejak lampu berubah hijau hingga kendaraan mulai bergerak                      |
| Start-up time           | Waktu yang dibutuhkan kendaraan untuk mulai bergerak dari kondisi berhenti           |
| Acceleration time       | Waktu untuk mencapai kecepatan tertentu                                              |
| Crossing time           | Waktu dari stop line hingga kendaraan meninggalkan area persimpangan                 |
| Queue discharge headway | Interval waktu antara kendaraan yang berurutan melewati stop line                    |
| Clearance time          | Waktu yang diperlukan agar kendaraan terakhir meninggalkan area konflik persimpangan |

Jenis kendaraan dapat dikelompokkan sebagai berikut:

| Kategori      | Subkategori                             |
| ------------- | --------------------------------------- |
| Motorcycle    | Motor                                   |
| Passenger car | Mobil kecil, mobil sedang, mobil besar  |
| Bus           | Bus kecil, bus besar                    |
| Truck         | Truck ringan, truck sedang, truck berat |

*Reaction time* dan *acceleration time* adalah dua besaran yang berbeda.

Contoh:

- Detik ke-0: Lampu berubah hijau.
- Detik ke-1,5: Pengemudi mulai bergerak.
- Detik ke-4: Kendaraan mencapai kecepatan 20 km/jam.

Hasil:

- Reaction time = 1,5 detik.
- Acceleration time = 2,5 detik.

Keduanya memberikan informasi yang berbeda untuk algoritma pengaturan lampu.

## 3. Variabel kondisi antrean (traffic queue)

Kelompok ini adalah salah satu yang paling penting untuk sistem.

| Variabel               | Satuan          | Kegunaan                                                  |
| ---------------------- | --------------- | --------------------------------------------------------- |
| Queue length           | Meter           | Panjang antrean kendaraan                                 |
| Queue count            | Unit            | Jumlah kendaraan yang mengantre                           |
| Queue density          | Kendaraan/km    | Kepadatan kendaraan pada ruas jalan                       |
| Queue waiting time     | Detik           | Total waktu tunggu kendaraan                              |
| Average waiting time   | Detik           | Rata-rata waktu tunggu kendaraan                          |
| Queue discharge rate   | Kendaraan/detik | Kecepatan pengurangan antrean ketika lampu hijau          |
| Queue growth rate      | Kendaraan/detik | Kecepatan pertambahan antrean                             |
| Maximum queue capacity | Unit            | Perkiraan kapasitas antrean ruas jalan                    |
| Residual queue         | Unit            | Kendaraan yang masih tersisa setelah lampu hijau berakhir |

**Pentingnya residual queue**

Contoh: jalur utara memiliki 20 kendaraan. Lampu hijau diberikan selama 25 detik, tetapi hanya 15 kendaraan yang berhasil melewati persimpangan. Terdapat 5 kendaraan yang tertinggal.

Jika sistem hanya mempertimbangkan jumlah kendaraan pada awal siklus, sistem tidak mengetahui bahwa antrean sebelumnya belum selesai. Residual queue mencegah kondisi tersebut.

## 4. Variabel karakteristik persimpangan dan ruas jalan

Karakteristik jalan memengaruhi keputusan sistem. Dua persimpangan dengan jumlah kendaraan yang sama belum tentu membutuhkan durasi lampu hijau yang sama.

| Variabel                  | Satuan        | Kegunaan                                            |
| ------------------------- | ------------- | --------------------------------------------------- |
| Jumlah lajur              | Lajur         | Mengetahui kapasitas jalur                          |
| Lebar jalan               | Meter         | Mengetahui kapasitas fisik jalan                    |
| Panjang ruas jalan        | Meter         | Menentukan area pemantauan kamera                   |
| Jarak kamera ke stop line | Meter         | Kalibrasi pengukuran                                |
| Sudut persimpangan        | Derajat       | Mengidentifikasi konfigurasi persimpangan           |
| Kapasitas jalan           | Kendaraan/jam | Mengestimasi kemampuan jalan menampung kendaraan    |
| Area konflik              | Meter persegi | Mengidentifikasi area perpotongan arus kendaraan    |
| Lebar penyeberangan       | Meter         | Menghitung kebutuhan waktu penyeberangan pedestrian |

Variabel tambahan yang penting adalah **jumlah jalur masuk (approach)** dan **jumlah jalur keluar (departure)**.

Untuk persimpangan empat arah, pemetaan minimal mencakup:

- Northbound
- Southbound
- Eastbound
- Westbound

Masing-masing arah dapat memiliki volume kendaraan dan antrean yang berbeda.

## 5. Variabel pedestrian (pejalan kaki)

Kecepatan rata-rata pejalan kaki saat melintasi lampu lalu lintas termasuk variabel yang perlu dicatat.

Variabel yang dapat diteliti:

| Variabel                  | Satuan | Kegunaan                                                     |
| ------------------------- | ------ | ------------------------------------------------------------ |
| Pedestrian count          | Orang  | Jumlah pejalan kaki                                          |
| Pedestrian walking speed  | m/s    | Kecepatan berjalan                                           |
| Crossing distance         | Meter  | Jarak penyeberangan                                          |
| Pedestrian crossing time  | Detik  | Waktu yang diperlukan untuk menyeberang                      |
| Pedestrian waiting time   | Detik  | Waktu tunggu pejalan kaki                                    |
| Pedestrian queue length   | Orang  | Jumlah orang yang menunggu                                   |
| Pedestrian clearance time | Detik  | Waktu yang dibutuhkan untuk memastikan penyeberangan selesai |

Kecepatan berjalan tidak sama untuk setiap orang. Anak-anak, orang lanjut usia, dan pengguna kursi roda dapat memiliki kecepatan yang berbeda.

Pada tahap penelitian awal, kecepatan pedestrian diukur dari observasi lapangan, dan nilai konservatif ditentukan untuk kebutuhan keselamatan.

## 6. Variabel pengaturan lampu lalu lintas (traffic signal control)

Kelompok ini adalah inti penelitian. Sistem tidak cukup hanya mengidentifikasi kendaraan: sistem harus menerjemahkan data kendaraan menjadi keputusan pengaturan lampu.

| Variabel              | Satuan     | Kegunaan                                              |
| --------------------- | ---------- | ----------------------------------------------------- |
| Current signal phase  | Kategori   | Fase lampu yang sedang aktif                          |
| Green time            | Detik      | Durasi lampu hijau                                    |
| Yellow time           | Detik      | Durasi lampu kuning                                   |
| Red time              | Detik      | Durasi lampu merah                                    |
| Cycle length          | Detik      | Total durasi satu siklus                              |
| Minimum green time    | Detik      | Batas minimum lampu hijau                             |
| Maximum green time    | Detik      | Batas maksimum lampu hijau                            |
| Intergreen time       | Detik      | Interval pergantian fase untuk keselamatan            |
| Phase transition time | Detik      | Waktu transisi antarfase                              |
| Green extension       | Detik      | Tambahan waktu hijau ketika kondisi masih membutuhkan |
| Phase priority        | Nilai/skor | Prioritas setiap arah persimpangan                    |

Tiga konsep utama yang perlu dipelajari:

**A. Cycle Length**

Total waktu yang dibutuhkan untuk menyelesaikan satu putaran fase lampu lalu lintas.

**B. Green Split**

Pembagian durasi lampu hijau untuk setiap arah atau fase.

**C. Saturation Flow**

Jumlah kendaraan maksimum yang secara teoritis dapat melewati stop line per satuan waktu ketika arus kendaraan berada dalam kondisi jenuh dan lampu hijau.

Ketiganya berkaitan langsung dengan cara sistem mengalokasikan waktu hijau.

Contoh:

- Utara: antrean 20 kendaraan.
- Selatan: antrean 15 kendaraan.
- Timur: antrean 5 kendaraan.
- Barat: antrean 3 kendaraan.

Sistem tidak harus memberikan durasi hijau yang sama untuk keempat arah. Jumlah kendaraan saja juga tidak cukup untuk menentukan alokasi waktu. Alokasi perlu mempertimbangkan waktu tunggu, kapasitas lajur, dan karakteristik kendaraan.

## 7. Variabel performa dan efektivitas sistem

Kelompok ini digunakan untuk membuktikan bahwa sistem benar-benar lebih baik dibandingkan lampu lalu lintas konvensional.

| Variabel                     | Satuan         | Kegunaan                                                      |
| ---------------------------- | -------------- | ------------------------------------------------------------- |
| Average vehicle waiting time | Detik          | Mengukur rata-rata waktu tunggu                               |
| Total intersection delay     | Detik          | Mengukur total keterlambatan                                  |
| Average travel time          | Detik          | Mengukur waktu perjalanan                                     |
| Vehicle throughput           | Kendaraan/jam  | Mengukur jumlah kendaraan yang berhasil melewati persimpangan |
| Maximum queue length         | Meter          | Mengukur antrean terpanjang                                   |
| Average queue length         | Meter          | Mengukur rata-rata panjang antrean                            |
| Number of stops              | Kali/kendaraan | Mengukur frekuensi kendaraan berhenti                         |
| Traffic flow rate            | Kendaraan/jam  | Mengukur volume arus lalu lintas                              |
| Fuel consumption             | Liter          | Estimasi konsumsi bahan bakar                                 |
| CO₂ emission                 | Gram           | Estimasi emisi berdasarkan model konsumsi bahan bakar         |

Pengujian disarankan menggunakan dua skenario:

1. **Conventional Fixed-Time Traffic Light:** Durasi lampu ditentukan sebelumnya dan tidak berubah berdasarkan kondisi kendaraan.
2. **Autonomous Adaptive Traffic Light:** Durasi lampu menyesuaikan kondisi aktual yang terdeteksi kamera.

Dengan begitu tersedia baseline untuk membandingkan hasil penelitian.

## 8. Variabel lingkungan dan kondisi eksternal

Faktor eksternal yang dapat memengaruhi kondisi lalu lintas:

| Variabel                | Satuan   | Kegunaan                                       |
| ----------------------- | -------- | ---------------------------------------------- |
| Waktu pengamatan        | Jam      | Mengidentifikasi pola lalu lintas              |
| Hari pengamatan         | Hari     | Membandingkan hari kerja dan libur             |
| Kondisi cuaca           | Kategori | Cerah, hujan, berkabut                         |
| Kondisi pencahayaan     | Kategori | Siang, malam                                   |
| Kondisi permukaan jalan | Kategori | Kering, basah                                  |
| Kejadian khusus         | Kategori | Kecelakaan, kendaraan mogok, kegiatan tertentu |

Contoh: volume kendaraan pada pukul 07.00 dapat jauh lebih tinggi daripada pukul 13.00. Sistem perlu mampu menghadapi variasi tersebut.

## 9. Rekomendasi variabel prioritas penelitian

Seluruh variabel di atas tidak disarankan untuk diukur sekaligus. Terlalu banyak variabel dapat membuat pengumpulan dataset dan pengembangan algoritma sulit dikendalikan.

Prioritas dibagi menjadi tiga tingkat.

### Prioritas 1 - Wajib

| Variabel                    | Cara memperoleh                      |
| --------------------------- | ------------------------------------ |
| Vehicle count per direction | YOLO                                 |
| Vehicle classification      | YOLO                                 |
| Vehicle position            | Object tracking + camera calibration |
| Vehicle speed               | Object tracking                      |
| Queue length                | Object detection + tracking          |
| Queue waiting time          | Tracking                             |
| Pedestrian count            | Object detection                     |
| Pedestrian crossing time    | Object tracking                      |
| Current signal phase        | Controller                           |
| Green duration              | Controller                           |
| Vehicle throughput          | Object tracking                      |

### Prioritas 2 - Sangat disarankan

| Variabel                   | Cara memperoleh                 |
| -------------------------- | ------------------------------- |
| Vehicle acceleration       | Perubahan kecepatan             |
| Reaction time              | Tracking + perubahan fase lampu |
| Queue discharge rate       | Tracking                        |
| Residual queue             | Object tracking                 |
| Vehicle arrival rate       | Tracking                        |
| Road capacity              | Observasi dan perhitungan       |
| Pedestrian walking speed   | Object tracking                 |
| Average intersection delay | Perhitungan                     |

### Prioritas 3 - Pengembangan lanjutan

- Fuel consumption.
- CO₂ emission.
- Vehicle occupancy.
- Prediksi volume kendaraan.
- Deteksi kendaraan darurat.
- Prioritas kendaraan berdasarkan kondisi tertentu.
- Analisis perilaku pengemudi.

## 10. Hal teknis yang perlu diperhatikan saat mengumpulkan data

Beberapa hal teknis penting sebelum observasi lapangan dimulai.

**A. Object detection tidak otomatis menghasilkan jarak dan kecepatan aktual.**

YOLO menghasilkan bounding box dan kelas kendaraan. Untuk mendapatkan jarak dalam meter dan kecepatan dalam km/jam, diperlukan:

1. Kalibrasi kamera.
2. Transformasi perspektif atau homography.
3. Object tracking untuk mempertahankan identitas kendaraan antar-frame.
4. Timestamp setiap pengamatan.

Contoh kombinasi: YOLO + ByteTrack atau YOLO + BoT-SORT.

**B. Waktu perjalanan dan waktu tunggu adalah dua hal berbeda.**

Contoh: kendaraan membutuhkan 30 detik dari titik pengamatan hingga melewati persimpangan. Rinciannya:

- 10 detik bergerak menuju antrean.
- 15 detik berhenti menunggu lampu merah.
- 5 detik melewati persimpangan.

Total travel time adalah 30 detik, sedangkan waiting time adalah 15 detik.

Keduanya tidak boleh dianggap sebagai variabel yang sama.

**C. Titik pengamatan harus konsisten.**

Zona yang ditentukan:

- Detection zone: area pertama kali kendaraan terdeteksi.
- Queue zone: area kendaraan mengantre.
- Stop line: garis tempat kendaraan berhenti.
- Conflict zone: area kendaraan dari berbagai arah berpotensi berkonflik.
- Exit zone: area setelah kendaraan meninggalkan persimpangan.

Dengan begitu, pengukuran setiap kendaraan menjadi lebih konsisten.

## 11. Penggunaan variabel dalam algoritma

Contoh sederhana penggunaan data hasil pengumpulan untuk mengambil keputusan.

Contoh pengamatan pada persimpangan empat arah:

| Parameter            | Utara | Selatan | Timur | Barat |
| -------------------- | ----- | ------- | ----- | ----- |
| Motor                | 12    | 8       | 3     | 2     |
| Mobil                | 8     | 5       | 2     | 1     |
| Bus                  | 1     | 0       | 0     | 0     |
| Truck                | 2     | 1       | 0     | 0     |
| Total kendaraan      | 23    | 14      | 5     | 3     |
| Average waiting time | 45s   | 30s     | 15s   | 10s   |

Sistem menghitung prioritas masing-masing arah berdasarkan beberapa faktor:

- Jumlah kendaraan.
- Waktu tunggu.
- Panjang antrean.
- Komposisi kendaraan.
- Kapasitas pelepasan kendaraan.
- Kondisi pedestrian.

Sebagai ilustrasi, fungsi penilaian dapat dirumuskan sebagai:

$$
Priority_i = w_1Q_i+w_2W_i+w_3D_i
$$

Keterangan:

- $Q_i$ = jumlah kendaraan pada arah ke-i.
- $W_i$ = rata-rata waktu tunggu.
- $D_i$ = panjang antrean.
- $w_1,w_2,w_3$ = bobot masing-masing variabel.

Nilai prioritas menjadi salah satu input untuk menentukan arah yang memperoleh lampu hijau.

Algoritma tetap harus memiliki batas minimum dan maksimum green time, aturan pergantian fase, serta perlindungan agar suatu arah tidak terus-menerus diabaikan (*starvation prevention*). Keselamatan pedestrian dan intergreen tidak boleh dikorbankan demi throughput.

## 12. Rekomendasi struktur dataset penelitian

Agar hasil pengamatan dapat dipakai untuk analisis dan pengembangan algoritma, dataset disarankan dipisahkan menjadi beberapa kelompok.

| Dataset              | Isi                                                    |
| -------------------- | ------------------------------------------------------ |
| Vehicle Dataset      | ID, jenis kendaraan, arah, posisi, kecepatan           |
| Queue Dataset        | Jumlah kendaraan, panjang antrean, waiting time        |
| Pedestrian Dataset   | Jumlah pedestrian, kecepatan, crossing time            |
| Signal Dataset       | Current phase, green time, yellow time, red time       |
| Intersection Dataset | Lebar jalan, jumlah lajur, stop line, conflict zone    |
| Performance Dataset  | Throughput, average delay, travel time, residual queue |

Contoh struktur satu record pengamatan kendaraan:

```
{
  "vehicle_id": "V001",
  "vehicle_type": "motorcycle",
  "direction": "north",
  "distance_to_stop_line": 12.5,
  "speed": 15.2,
  "acceleration": 0.8,
  "waiting_time": 25.4,
  "signal_phase": "red",
  "timestamp": "2026-11-02T08:00:00"
}
```

Data tersebut hanya ilustrasi format, bukan hasil pengukuran aktual.

## Kesimpulan dan saran

Tiga kelompok variabel yang paling menentukan keberhasilan proyek:

1. **Traffic Characteristics:** Karakteristik kendaraan, jumlah kendaraan, kecepatan, jarak, dan komposisi lalu lintas.
2. **Traffic Dynamics:** Pergerakan kendaraan, akselerasi, waktu tunggu, panjang antrean, dan arus kendaraan.
3. **Traffic Signal Optimization:** Durasi lampu hijau, pembagian fase, prioritas arah, dan performa persimpangan.

Rekomendasi tambahan: mempelajari konsep *Webster's Traffic Signal Timing*, *Saturation Flow*, *Queue Theory*, dan *Actuated Traffic Signal Control* untuk membangun landasan ilmiah, bukan sekadar algoritma berdasarkan asumsi sendiri.

**Langkah penelitian berikutnya: menyusun Operational Definition of Variables (ODV).** Dokumen ini menentukan definisi setiap variabel, satuan pengukuran, metode pengambilan data, alat yang digunakan, dan cara variabel dihitung.

Status: ODV sudah disusun di [ODV.md](../ODV.md), mencakup rumus perhitungan, definisi zona pengamatan kamera, serta variabel input dan output algoritma.

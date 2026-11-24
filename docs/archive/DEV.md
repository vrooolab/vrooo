# AUTONOMOUS ADAPTIVE TRAFFIC SIGNAL SYSTEM
**Laporan Evolusi Desain, Keputusan Sistem, dan Rancangan Algoritma**

> **Status dokumen (arsip).** Laporan evolusi desain dari tahap awal. Bagian 1 sampai 10 memuat keputusan desain yang menjadi dasar proyek. Bagian 11 dan 12 adalah catatan peninjauan. Rumus dan notasi yang berlaku sekarang ada di [ODV.md](../ODV.md), dan kontrak datanya di [contracts](../../contracts/README.md). Perbedaan notasi: di dokumen ini `G_i` berarti *growth rate* (bagian 5.2 dan 6.2) sekaligus durasi hijau (bagian 6.4); ODV memisahkannya menjadi `λ_i` dan `g_p`. Gaya tulisan bagian 11 dan 12 diubah menjadi gaya catatan. Substansi tidak diubah.

---

## 1. Pendahuluan

Autonomous Adaptive Traffic Signal System merupakan sistem pengendalian lampu lalu lintas adaptif yang dirancang untuk menyesuaikan alokasi durasi lampu hijau berdasarkan kondisi aktual antrean kendaraan pada setiap pendekatan persimpangan.

Berbeda dengan sistem lampu lalu lintas konvensional yang menggunakan pembagian waktu relatif tetap, sistem ini memanfaatkan informasi lalu lintas aktual sebagai dasar pengambilan keputusan.

Pengembangan sistem berorientasi pada dua tujuan utama:

1. Meningkatkan efisiensi pergerakan kendaraan melalui alokasi durasi lampu hijau berdasarkan kebutuhan aktual.
2. Menjaga keseimbangan waktu tunggu antararus lalu lintas agar peningkatan efisiensi pada satu arah tidak menyebabkan penundaan yang tidak proporsional pada arah lainnya.

Sistem direncanakan menggunakan kamera statis, computer vision, dan object detection untuk mengidentifikasi serta menghitung kendaraan yang sedang mengantre pada setiap pendekatan persimpangan.

## 2. Evolusi Pemikiran dan Pengambilan Keputusan

Dalam proses perancangan, terdapat tiga fase pemikiran yang memengaruhi pendekatan akhir pengembangan sistem.

### 2.1. Fase 1: Eager

Fase awal ditandai dengan antusiasme tinggi terhadap pengembangan teknologi dan keinginan untuk menghadirkan sistem lampu lalu lintas adaptif sebagai bagian dari konsep Smart City.

Fokus awal pengembangan mencakup:
- Penerapan object detection menggunakan YOLO.
- Identifikasi jenis kendaraan.
- Pengukuran posisi dan jarak kendaraan.
- Pengembangan sistem pengendalian lampu lalu lintas otomatis.
- Optimalisasi durasi lampu hijau berdasarkan kondisi jalan.

Pada tahap ini, perhatian utama masih tertuju pada kemungkinan teknologi dan fitur yang dapat dikembangkan.

### 2.2. Fase 2: Overthinking

Setelah memahami lebih jauh kompleksitas kondisi lalu lintas di lapangan, muncul kebutuhan untuk mempertimbangkan berbagai variabel yang berpotensi memengaruhi pengambilan keputusan.

Beberapa variabel yang sempat dipertimbangkan antara lain:

**Karakteristik kendaraan**
- Vehicle type.
- Average acceleration.
- Vehicle movement pattern.

**Karakteristik jalan**
- Lane count.
- Lane width.
- Detection range.

**Pengukuran objek dan geometri kamera**
- Object position (x, y, width, height).
- Camera position.
- Homography transformation.
- Real-world distance.
- Distance, velocity, dan time relationship.

**Kondisi lalu lintas**
- Irregular vehicle movement.
- Undetected objects.
- Overloaded queue density.
- Perbedaan karakteristik kendaraan.

Banyaknya variabel tersebut menyebabkan ruang lingkup sistem berkembang semakin luas. Setiap kemungkinan kondisi seolah membutuhkan variabel dan mekanisme penanganannya sendiri.

Pada akhirnya, proses perancangan mulai kehilangan fokus terhadap permasalahan utama yang sebenarnya ingin diselesaikan.

Fase ini memberikan pemahaman bahwa tidak semua informasi yang dapat diperoleh dari kamera harus dijadikan input utama algoritma pengendalian lampu lalu lintas.

### 2.3. Fase 3: Understanding the Truth

Fase ketiga merupakan perubahan pendekatan yang paling signifikan.

Fokus pengembangan mulai bergeser dari mengumpulkan sebanyak mungkin variabel menjadi mengidentifikasi informasi minimum yang benar-benar diperlukan untuk menghasilkan keputusan yang tepat.

Salah satu pemahaman terpenting diperoleh melalui perspektif pengendara yang sedang menunggu lampu merah.

Pada awalnya, perhatian lebih banyak diberikan kepada kendaraan yang sedang mendapatkan lampu hijau. Padahal, kondisi kendaraan yang menunggu pada pendekatan lain juga merupakan faktor penting dalam menentukan alokasi waktu hijau.

Sistem adaptif tidak seharusnya hanya berusaha mempercepat kendaraan yang sedang bergerak, tetapi juga mempertimbangkan kendaraan yang sedang menunggu.

Dari pemahaman tersebut, muncul prinsip desain:

**An adaptive traffic signal must optimize traffic movement without disproportionately increasing the waiting time of other approaches.**

Pendekatan akhir kemudian difokuskan pada:
- Durasi satu siklus persimpangan.
- Batas minimum dan maksimum durasi lampu hijau.
- Jumlah kendaraan yang mengantre pada setiap pendekatan.
- Traffic growth rate.
- Redistribusi durasi lampu hijau berdasarkan kebutuhan aktual.

## 3. Keputusan Final dan Ruang Lingkup Sistem

### 3.1. Pendekatan utama

Sistem akan menggunakan pendekatan hybrid adaptive green-time control.

Artinya, sistem tidak hanya menentukan durasi lampu hijau sebelum fase dimulai, tetapi juga dapat mengevaluasi dan menyesuaikan alokasi waktu ketika fase hijau sedang berlangsung.

Penyesuaian tersebut tetap harus mematuhi batas waktu operasional dan keselamatan yang telah ditentukan.

### 3.2. Prinsip fixed cycle duration

Durasi satu siklus persimpangan (`tCycleLoop`) dipertahankan berdasarkan durasi siklus yang dijadikan baseline dari sistem konvensional.

Perubahan kondisi lalu lintas tidak secara otomatis memperpanjang keseluruhan siklus.

Jika suatu pendekatan membutuhkan tambahan waktu hijau, tambahan tersebut diperoleh melalui redistribusi alokasi waktu dari pendekatan lain yang memiliki kebutuhan lebih rendah.

Dengan demikian:

- Total durasi siklus dipertahankan.
- Durasi hijau dapat berbeda pada setiap siklus.
- Penambahan waktu hijau pada suatu fase harus diimbangi pengurangan alokasi waktu fase lain.
- Setiap fase tetap harus memenuhi minimum green time dan kebutuhan transisi keselamatan.

### 3.3. Queue-based vehicle counting

Jumlah kendaraan yang digunakan algoritma bukan jumlah seluruh kendaraan yang terlihat oleh kamera.

Penghitungan difokuskan pada kendaraan yang sedang mengantre dan menunggu lampu hijau.

Kendaraan yang hanya melintas atau menggunakan jalur belok yang tidak memerlukan antrean berdasarkan pengaturan lalu lintas setempat tidak dimasukkan ke dalam queue count.

Dengan pendekatan ini, sistem mengukur kebutuhan pelayanan antrean, bukan sekadar volume kendaraan yang melintasi area kamera.

### 3.4. Pemisahan antara variabel keputusan dan variabel pendukung

Tidak semua variabel yang diperlukan dalam proses computer vision harus menjadi input algoritma pengendalian lampu lalu lintas.

Sebagai contoh:

- Bounding box YOLO digunakan untuk identifikasi dan pelacakan objek.
- Homography digunakan jika diperlukan untuk pemetaan posisi kendaraan pada bidang jalan.
- Camera position digunakan dalam proses kalibrasi.
- Vehicle classification digunakan untuk analisis dan evaluasi apabila dibutuhkan.

Variabel-variabel tersebut merupakan bagian dari sistem observasi dan pengolahan data. Tidak semuanya harus masuk ke dalam decision engine.

## 4. Pembagian Objektif Sistem

Pengembangan algoritma dibagi menjadi dua objektif utama.

### 4.1. Objective 1 - Traffic Efficiency

Mengoptimalkan distribusi durasi lampu hijau berdasarkan kebutuhan antrean kendaraan.

Sistem harus mampu:
- Mengidentifikasi pendekatan dengan kebutuhan pelayanan lebih tinggi.
- Mengamati perubahan jumlah kendaraan yang mengantre.
- Mempertimbangkan laju pertambahan kendaraan ke dalam antrean.
- Mengalokasikan durasi hijau secara proporsional.
- Menghindari pemberian waktu hijau berlebihan kepada pendekatan dengan kebutuhan rendah.

### 4.2. Objective 2 - Waiting Time Fairness

Menjaga agar redistribusi durasi hijau tidak menyebabkan satu pendekatan mengalami penundaan yang tidak proporsional.

Sistem harus:
- Mempertahankan durasi siklus berdasarkan baseline.
- Mempertimbangkan waktu merah maksimum setiap pendekatan.
- Menjamin setiap pendekatan memperoleh kesempatan pelayanan.
- Mematuhi batas minimum dan maksimum durasi hijau.
- Menghindari starvation pada pendekatan dengan volume kendaraan rendah.

Kedua objektif ini saling berkaitan. Traffic efficiency menentukan bagaimana waktu dialokasikan, sedangkan waiting time fairness membatasi seberapa jauh suatu pendekatan boleh dirugikan oleh alokasi tersebut.

## 5. Variabel dan Parameter Sistem

### 5.1. Cycle Management

| Variabel | Keterangan | Satuan |
|---|---|---|
| `tCycleLoop` | Durasi satu siklus lengkap persimpangan | Detik |
| `tGreenMin` | Durasi minimum hijau kondisi normal | Detik |
| `tGreenMax` | Durasi maksimum hijau kondisi normal | Detik |
| `tGreenMinDensity` | Durasi minimum hijau kondisi kepadatan tinggi | Detik |
| `tGreenMaxDensity` | Durasi maksimum hijau kondisi kepadatan tinggi | Detik |
| `tYellow` | Durasi lampu kuning | Detik |
| `tAllRed` | Durasi clearance seluruh arah merah | Detik |

`tGreenMinDensity` dan `tGreenMaxDensity` merupakan batas khusus yang digunakan ketika kondisi kepadatan melewati threshold yang telah ditentukan.

Kondisi normal dan kepadatan tinggi tidak harus menggunakan batas waktu yang sama.

Penentuan kondisi operasional didasarkan pada kondisi aktual lalu lintas, bukan semata-mata jam atau periode waktu.

### 5.2. Traffic Measurement

| Variabel | Keterangan |
|---|---|
| `N_i` | Jumlah kendaraan yang mengantre pada pendekatan i |
| `N_total` | Total kendaraan yang mengantre pada seluruh pendekatan |
| `G_i` | Traffic growth rate pendekatan i |
| `G_EMA_i` | Nilai growth rate setelah smoothing |

Untuk empat pendekatan:

N_total = N_N + N_S + N_E + N_W

### 5.3. Variabel pendukung

Variabel berikut digunakan oleh sistem observasi dan pengolahan data, bukan sebagai input wajib decision engine:

- Vehicle type.
- Bounding box coordinates.
- Object tracking ID.
- Camera position.
- Homography matrix.
- Real-world object position.
- Detection confidence.

Penggunaan variabel pendukung dapat dikembangkan sesuai kebutuhan validasi dan pengujian.

## 6. Rancangan Algoritma

### 6.1. Layer 1 - Traffic Observation

Kamera melakukan pengamatan terhadap kondisi lalu lintas pada setiap pendekatan.

YOLO digunakan untuk mendeteksi dan mengklasifikasikan kendaraan.

Object tracking digunakan untuk mempertahankan identitas kendaraan antar-frame agar kendaraan yang sama tidak dihitung berulang kali.

Sistem menentukan apakah kendaraan berada dalam area antrean dan apakah kendaraan tersebut termasuk kendaraan yang membutuhkan pelayanan lampu lalu lintas.

Output utama:

N_i = jumlah kendaraan yang mengantre pada pendekatan i.

### 6.2. Layer 2 - Traffic Growth Rate Calculation

Sistem mengamati pertambahan kendaraan yang masuk ke antrean dalam interval waktu tertentu.

Growth rate dihitung menggunakan jumlah kendaraan baru yang memasuki antrean, bukan perubahan jumlah seluruh kendaraan yang terlihat dalam frame.

G_i(t) = ΔA_i / Δt

Keterangan:

- G_i(t) = arrival growth rate pendekatan i.
- ΔA_i = jumlah kendaraan baru yang masuk antrean selama interval pengamatan.
- Δt = interval pengamatan.

Satuan: kendaraan per detik.

Contoh:

Dalam 10 detik, terdapat 10 kendaraan baru yang masuk ke antrean.

G_i = 10 / 10 = 1 kendaraan/detik.

Untuk mengurangi fluktuasi akibat kesalahan deteksi atau perubahan kondisi sesaat, nilai growth rate dapat dihaluskan menggunakan Exponential Moving Average (EMA).

G_EMA_i(t) = α × G_i(t) + (1 - α) × G_EMA_i(t-1)

Dengan:

- α = smoothing factor, dengan nilai antara 0 dan 1.
- G_i(t) = growth rate saat ini.
- G_EMA_i(t-1) = nilai EMA sebelumnya.

Nilai α yang lebih besar memberikan respons lebih cepat terhadap perubahan, sedangkan nilai yang lebih kecil menghasilkan respons lebih halus.

### 6.3. Layer 3 - Traffic Demand Evaluation

Sistem menggabungkan jumlah antrean dan pertambahan kendaraan untuk memperkirakan kebutuhan pelayanan setiap pendekatan.

Sebagai rancangan awal, dapat digunakan demand score:

D_i = w_N × (N_i / N_ref) + w_G × (G_EMA_i / G_ref)

Keterangan:

- D_i = demand score pendekatan i.
- N_i = jumlah kendaraan yang mengantre.
- N_ref = nilai referensi jumlah kendaraan.
- G_EMA_i = growth rate yang telah dihaluskan.
- G_ref = nilai referensi growth rate.
- w_N = bobot jumlah antrean.
- w_G = bobot growth rate.

Dengan ketentuan:

w_N + w_G = 1

Nilai referensi dan bobot ditentukan melalui eksperimen dan pengujian.

Demand score merupakan usulan metode penggabungan variabel, bukan keputusan final yang sudah tervalidasi.

### 6.4. Layer 4 - Green-Time Allocation

Sistem menentukan alokasi waktu hijau berdasarkan demand score setiap pendekatan.

Prinsip alokasi:

1. Setiap pendekatan memperoleh minimum green time.
2. Sisa anggaran waktu hijau dialokasikan berdasarkan kebutuhan relatif.
3. Alokasi tidak boleh melebihi maximum green time.
4. Total alokasi waktu hijau dan waktu transisi harus tetap memenuhi durasi siklus.
5. Apabila suatu pendekatan memperoleh tambahan waktu, pendekatan lain harus menyesuaikan alokasinya.

Untuk persimpangan dengan fase yang tidak tumpang tindih:

tCycleLoop = Σ(G_i + Y_i + AR_i)

Keterangan:

- G_i = durasi hijau fase i.
- Y_i = durasi kuning fase i.
- AR_i = durasi all-red clearance setelah fase i.

Untuk persimpangan yang menggabungkan beberapa pendekatan dalam satu fase, perhitungan dilakukan berdasarkan fase, bukan menghitung setiap pendekatan sebagai fase terpisah.

### 6.5. Layer 5 - Hybrid Dynamic Adjustment

Sistem tidak berhenti melakukan evaluasi setelah lampu hijau aktif.

Selama fase hijau berlangsung, sistem terus memperbarui:

- Jumlah kendaraan yang masih mengantre.
- Pertambahan kendaraan baru yang memasuki antrean.
- Demand score.
- Sisa waktu yang dapat dialokasikan.

Jika kebutuhan pendekatan meningkat, sistem dapat mengusulkan penyesuaian durasi hijau.

Namun, penyesuaian tersebut hanya dapat dilakukan apabila:

- Batas maksimum green time belum tercapai.
- Fase lain masih dapat memperoleh minimum green time.
- Durasi siklus tetap dapat dipertahankan.
- Waktu transisi dan keselamatan tetap terpenuhi.

Dengan pendekatan ini, durasi hijau bersifat dinamis, tetapi keseluruhan sistem tetap memiliki batas waktu yang terkontrol.

## 7. Rancangan Rumus dan Batasan Matematis

### 7.1. Total kendaraan

N_total = Σ N_i

Digunakan untuk mengetahui total kendaraan yang sedang mengantre pada seluruh pendekatan.

### 7.2. Arrival Growth Rate

G_i(t) = ΔA_i / Δt

Mengukur pertambahan kendaraan baru yang memasuki antrean.

### 7.3. Exponential Moving Average

G_EMA_i(t) = αG_i(t) + (1 - α)G_EMA_i(t-1)

Digunakan untuk menghasilkan estimasi growth rate yang lebih stabil.

### 7.4. Demand Score

D_i = w_N(N_i/N_ref) + w_G(G_EMA_i/G_ref)

Menggabungkan kondisi antrean aktual dan laju pertambahan antrean.

### 7.5. Fixed Cycle Constraint

Σ(G_i + Y_i + AR_i) = tCycleLoop

Total waktu seluruh fase harus sama dengan durasi siklus yang telah ditentukan.

### 7.6. Green-Time Bounds

G_min,i ≤ G_i ≤ G_max,i

Batas minimum dan maksimum dipilih sesuai kondisi operasional normal atau kepadatan tinggi.

### 7.7. Green-Time Redistribution

G_i = G_i,base + ΔG_i

Dengan:

Σ ΔG_i = 0

Artinya, perubahan alokasi green time harus saling mengimbangi selama keseluruhan siklus tetap.

Persamaan ini berlaku pada alokasi akhir satu siklus. Dalam penyesuaian saat fase sedang berjalan, sistem harus menghitung ulang sisa anggaran waktu seluruh fase yang belum dilayani.

### 7.8. Red-Time Calculation

Untuk fase yang berjalan secara berurutan dan tidak tumpang tindih:

R_i = tCycleLoop - G_i

Persamaan ini menggunakan asumsi bahwa setiap pendekatan memiliki satu interval hijau dalam satu siklus dan waktu merah dihitung sejak akhir hijau hingga awal hijau berikutnya.

Jika terdapat beberapa fase yang melayani pendekatan yang sama, perhitungan harus mengikuti urutan fase aktual.

## 8. Pertimbangan Keselamatan dan Batasan Sistem

Optimasi durasi lampu hijau tidak boleh mengesampingkan aspek keselamatan.

Beberapa batasan yang harus dipertahankan:

1. Minimum green time.
2. Yellow interval.
3. All-red clearance interval.
4. Pemisahan pergerakan kendaraan yang saling berkonflik.
5. Perlindungan terhadap pergerakan pejalan kaki.
6. Batas maksimum durasi hijau.
7. Penanganan kegagalan deteksi dan kehilangan data.

Sistem juga perlu memiliki mekanisme fallback apabila kamera atau proses deteksi mengalami gangguan. Dalam kondisi tersebut, pengendalian harus kembali ke konfigurasi sinyal aman yang telah ditentukan.

## 9. Rancangan Pengujian dan Evaluasi

Untuk membuktikan efektivitas sistem, pengujian dilakukan dengan membandingkan sistem konvensional dan sistem adaptif menggunakan kondisi lalu lintas yang setara.

Parameter evaluasi:

| Parameter | Tujuan |
|---|---|
| Average Waiting Time | Mengukur rata-rata waktu tunggu kendaraan |
| Maximum Waiting Time | Mengukur waktu tunggu terlama |
| Average Queue Length | Mengukur rata-rata panjang antrean |
| Maximum Queue Length | Mengukur antrean maksimum |
| Total Vehicles Served | Mengukur jumlah kendaraan yang berhasil dilayani |
| Cycle Duration | Memastikan durasi siklus sesuai ketentuan |
| Green-Time Distribution | Mengevaluasi distribusi waktu hijau antarfase |

Pengujian dilakukan pada beberapa skenario:

- Kondisi lalu lintas normal.
- Kondisi kepadatan tinggi.
- Distribusi kendaraan yang tidak merata.
- Pertambahan kendaraan secara tiba-tiba.
- Salah satu pendekatan memiliki antrean jauh lebih besar.
- Kondisi lalu lintas yang berubah ketika fase hijau sedang berlangsung.

Hasil pengujian digunakan untuk mengevaluasi apakah sistem mampu meningkatkan efisiensi tanpa menyebabkan penundaan yang tidak proporsional pada pendekatan lain.

## 10. Kesimpulan

Pengembangan Autonomous Adaptive Traffic Signal System mengalami perubahan pendekatan dari eksplorasi teknologi yang luas menuju rancangan algoritma yang lebih terfokus pada kebutuhan operasional persimpangan.

Keputusan akhir menempatkan jumlah kendaraan yang mengantre, traffic growth rate, dan batas durasi siklus sebagai komponen utama pengambilan keputusan.

Sistem menggunakan pendekatan hybrid adaptive green-time control, di mana alokasi waktu hijau dapat dievaluasi secara berkelanjutan, termasuk ketika suatu fase sedang berlangsung.

Prinsip utama pengendalian adalah redistribusi durasi lampu hijau berdasarkan kebutuhan aktual, dengan tetap mempertahankan batas waktu siklus, minimum dan maksimum green time, serta persyaratan keselamatan.

Pada akhirnya, tujuan sistem bukan sekadar memberikan lampu hijau lebih lama kepada arah yang lebih padat, melainkan mengoptimalkan pelayanan seluruh pendekatan persimpangan secara terukur dan seimbang.

**The objective is not merely to make traffic signals adaptive, but to make intersection traffic management more efficient, responsive, and fair.**

---

## 11. Catatan penting sebelum implementasi

Tiga keputusan matematis perlu divalidasi sebelum algoritma dikunci.

1. Fixed cycle dan waiting-time fairness bukan constraint yang sama.

    Jika total siklus tetap, tetapi green time suatu pendekatan bertambah, pendekatan lain pasti kehilangan sebagian alokasi waktu. Akibatnya, waktu merah pendekatan tersebut dapat bertambah.

    Secara matematis, jika:
    $$ R_i=C-G_i $$

    dan $C$ tetap, maka:
    $$ \Delta R_i=-\Delta G_i $$

    Konsekuensinya, toleransi pertambahan waktu merah yang dapat diterima perlu ditentukan. Tidak mungkin melakukan redistribusi positif untuk satu arah tanpa meningkatkan waktu merah setidaknya pada satu arah lain, jika semua fase memiliki struktur siklus yang sama.

2. Demand score masih perlu diuji.

    Penggabungan jumlah antrean dan growth rate merupakan rancangan awal. Bobot keduanya belum tentu sama. Perlu diuji apakah growth rate benar-benar meningkatkan keputusan dibandingkan hanya menggunakan jumlah antrean.

3. Perlu menentukan mekanisme pengambilan keputusan saat fase berlangsung.

    Karena sistem bersifat hybrid, algoritma harus mampu menghitung ulang sisa anggaran waktu dalam siklus berjalan, bukan sekadar mengulang alokasi dari awal.

> **Status di [ODV.md](../ODV.md).** (1) Fairness pada siklus tetap kini punya batas eksplisit: `R_max,i = κ · R_base,i` dan batas opsional `minGreenFraction` (ODV bagian 7). (2) Demand score digantikan estimasi kebutuhan hijau berdimensi detik (ODV 6.2). `D_i` dipertahankan sebagai pembanding `A6` (belum diimplementasikan), sedangkan perbandingan hanya antrean melawan antrean ditambah kedatangan sudah ada sebagai `A1` dan `A2` di [research/results](../../research/results/baseline-vs-adaptive.md). (3) Mekanisme saat fase berlangsung ada di ODV 6.4. Engine versi 0.1.0 belum mengimplementasikannya.

## 12. Rekomendasi tahapan implementasi

Urutan berikut disarankan agar pengembangan tidak kembali melebar ke terlalu banyak variabel.

| Tahap | Fokus |
|---|---|
| 1 | Fixed cycle dan phase management |
| 2 | Vehicle detection dan tracking |
| 3 | Queue-based vehicle counting |
| 4 | Traffic growth rate |
| 5 | Demand score |
| 6 | Green-time redistribution |
| 7 | Hybrid dynamic adjustment |
| 8 | Simulation dan comparative testing |

Kesimpulan peninjauan: rancangan ini cukup kuat sebagai fondasi teknis proyek PBL. Prioritas berikutnya bukan menambah variabel, melainkan membuktikan bahwa kombinasi $N_i$, $G_i$, dan batas waktu siklus benar-benar menghasilkan keputusan yang lebih baik.

Angka threshold, bobot, dan durasi final sengaja belum ditetapkan karena sebaiknya diperoleh dari baseline persimpangan dan hasil eksperimen, bukan ditentukan secara arbitrer.

# 5. Membaca simulator 2D

Tampilan 2D membandingkan dua persimpangan pada **lalu lintas yang sama persis**. Bagian ini menjelaskan setiap elemen layar, cara membaca angka dan grafik, kesalahan baca yang umum, dan latihan untuk dicoba sendiri.

## 5.1 Membuka dan menjalankan

Dari folder `web/2d/`:

```bash
npm start
```

Perintah itu membangun kode lalu melayani di `http://127.0.0.1:5173/`. Halaman memuat modul ES, jadi **tidak bisa** dibuka dengan klik dua kali pada `index.html` (`file://`).

Keadaan awal: skenario `shift`, kiri `B0b` (fixed-time Webster), kanan `A2` (engine adaptif), seed 1, kecepatan 30×.

Dua hal yang perlu diketahui:
- **Setiap perubahan pilihan memulai ulang** simulasi dari kosong.
- Bila tab browser tersembunyi, browser membatasi animasi sehingga simulasi tampak lambat. Itu perilaku browser, bukan beban aplikasi. Tampilkan tab-nya.

## 5.2 Tata letak layar

```
┌─ Kontrol ─────────────────────────────────────────────────────────────────┐
│ Skenario · Kiri · Kanan · Persepsi · Seed · Kecepatan      [Jeda] [Ulang] │
└────────────────────────────────────────────────────────────────────────────┘
 deskripsi skenario
 Waktu simulasi 12:30 / 60:00
 legenda warna kendaraan
┌─ Kiri: B0b ────────────────────┐  ┌─ Kanan: A2 ─────────────────────────┐
│ ┌────────────────────────────┐ │  │ ┌─────────────────────────────────┐ │
│ │  kanvas persimpangan       │ │  │ │  kanvas persimpangan            │ │
│ └────────────────────────────┘ │  │ └─────────────────────────────────┘ │
│ Siklus 3 · 74 / 180 s          │  │ Siklus 3 · 74 / 180 s · adaptif     │
│ [batang rencana + kursor]      │  │ [batang rencana + kursor]           │
│ [6 kotak metrik] + per arah    │  │ [6 kotak metrik] + per arah         │
└────────────────────────────────┘  └─────────────────────────────────────┘
┌─ Perbandingan ─────────────────────────────────────────────────────────────┐
│ Kalimat perbandingan kanan terhadap kiri                                   │
│ [grafik rata-rata tunggu kumulatif]      [grafik antrean total]            │
└────────────────────────────────────────────────────────────────────────────┘
```

## 5.3 Kontrol

| Kontrol | Pilihan | Arti |
|---|---|---|
| **Skenario** | `normal`, `heavy`, `uneven`, `surge`, `fluctuating`, `shift` | Pola arus lalu lintas (lihat 5.9 dan [06](06-experiments-and-results.md)) |
| **Kiri (pembanding)** | `B0a` sama rata, `B0b` Webster, `B0d` Webster dua jadwal, `B0e` dua jadwal telat 10 menit | Lampu fixed-time yang menjadi pembanding |
| **Kanan (adaptif)** | `A1`, `A2`, `A3`, `A7` sampai `A10` | Varian engine: A1 hanya antrean, A2 antrean + kedatangan (bawaan), A3 model V2, A7 tanpa bobot kelas, A8 aturan alokasi lama, A9 dan A10 hijau minimum 25 persen (A10 disarankan) |
| **Persepsi** | Sempurna, Berderau | Berderau: 15 persen kendaraan tidak terdeteksi, 30 persen kendaraan berat terbaca sebagai mobil, 2 persen peluang sebuah arah melapor tidak valid tiap detik. Hanya memengaruhi sisi **kanan** (kontroler fixed tidak memakai persepsi) |
| **Seed** | Bilangan 1 sampai 9999 | Mengganti lalu lintas acak. Seed yang sama menghasilkan lalu lintas yang sama persis |
| **Kecepatan** | 1×, 4×, 10×, 30×, 60×, 120× | Berapa kali lebih cepat dari waktu nyata |
| **Jeda / Lanjut / Selesai** | tombol, atau tombol spasi | Menghentikan dan melanjutkan. Menjadi "Selesai" saat simulasi 60 menit habis |
| **Ulang** | tombol | Mulai dari nol dengan pilihan yang sama |

## 5.4 Kanvas persimpangan

Kanvas adalah pandangan dari atas: **utara di atas**. Empat lengan diberi label dengan huruf dan jumlah antrean.

| Elemen | Arti |
|---|---|
| **U, S, T, B** | Utara, Selatan, Timur, Barat. Setiap label memuat warna arah yang sama dengan batang rencana |
| **"U 79 antre"** | Jumlah kendaraan yang sedang menunggu di garis berhenti arah itu |
| **"(+62 di luar layar)"** | Dari antrean itu, 62 kendaraan berada di luar pandangan (lengan yang tampak hanya 85 m). **Angka antre tetap benar** |
| **Persegi panjang berwarna** | Kendaraan: **oranye** motor, **biru** mobil, **ungu** kendaraan berat. Bagian depan diberi tanda gelap |
| **Lingkaran dekat garis berhenti** | Lampu arah itu: hijau, kuning, atau merah. All-red tampak merah |
| **Garis putih tebal** | Garis berhenti pada lajur masuk |
| **Lalu lintas kiri** | Kendaraan memakai sisi kiri pengemudi, seperti di Indonesia. Arah U (menuju selatan) memakai lajur sisi timur |

Yang **tidak** ada di layar: kendaraan belok, pejalan kaki, dan lajur ganda. Tiap arah adalah **satu lajur ekuivalen**.

### Cara kendaraan bergerak

Model simulasi tidak punya posisi spasial. Gerak di layar diturunkan dari waktu tiap kendaraan:

| Keadaan | Yang digambar |
|---|---|
| **Mendekat** | Bergerak dari tepi layar ke ekor antrean dalam 8 detik |
| **Menunggu** | Berbaris dari garis berhenti menurut urutan tiba |
| **Dilepas** | Bergerak melewati persimpangan selama sekitar 5 detik, lalu menghilang |

Karena itu gerak halus di layar adalah **visualisasi**. Yang benar-benar dihitung adalah kapan tiap kendaraan tiba dan kapan dilepas. Lebar kendaraan sedikit dilebihkan agar motor terlihat.

## 5.5 Info siklus dan batang rencana

### Baris info

Contoh: **`Siklus 3 · 74 / 180 s · mode padat`**

| Bagian | Arti |
|---|---|
| `Siklus 3` | Siklus ke-3 (dihitung mulai 1) |
| `74 / 180 s` | Detik ke-74 dari siklus berdurasi 180 s |
| `adaptif` | Sisi engine memakai keputusan adaptif |
| `mode padat` | Total antrean sedang di atas ambang kepadatan (60 ekv). **Hanya penanda**: pada konfigurasi simulator mode ini tidak mengubah batas hijau (lihat [04, R14](04-formulas.md)) |
| `rencana fallback (baseline)` | Engine sedang memakai rencana baseline karena data tidak layak (khusus persepsi berderau) |

Sisi kiri (fixed-time) hanya menampilkan siklus dan waktu.

### Batang rencana

Batang menggambarkan **satu siklus penuh**, dari kiri (awal siklus) ke kanan (akhir).

```
 ┌───────────────┬──┬──────────┬──┬────────┬──┬──────┬──┐
 │  U 68s  +24   │//│  S 51s   │//│ T 20s  │//│B 21s │//│
 └───────────────┴──┴──────────┴──┴────────┴──┴──────┴──┘
        ▲ kursor = posisi sekarang dalam siklus
```

| Elemen | Arti |
|---|---|
| **Segmen berwarna** | Hijau satu fase. **Lebarnya sebanding durasi hijau**. Label: huruf arah dan detik, misalnya `U 68s` |
| **Segmen bergaris miring (abu-abu)** | Kuning ditambah all-red fase itu. Lebarnya tetap |
| **Angka kecil** (`+24`, `−19`) | Selisih hijau dalam detik terhadap **rencana Webster**. Tidak muncul bila selisihnya nol |
| **Segmen terang** | Arah itu sedang tidak merah (hijau atau kuning). Segmen lain tampak redup |
| **Garis vertikal** | Posisi saat ini dalam siklus |

**Cara memakainya.** Bandingkan batang kiri dan kanan:
- Pada sisi kiri (`B0b`), batang **selalu sama** di tiap siklus (rencana tetap).
- Pada sisi kanan, batang **berubah tiap siklus**. Segmen yang membesar adalah arah yang antreannya dinilai membutuhkan hijau lebih. Selisih `+24` pada U berarti engine memberi U 24 detik lebih banyak daripada Webster, yang diambil dari fase lain (angka negatif).
- Jumlah semua selisih selalu **nol**, karena total siklus tetap.

Bila sisi kiri diganti ke `B0a`, batangnya menampilkan selisih terhadap Webster (karena `B0a` membagi sama rata), bukan nol.

## 5.6 Panel metrik

Enam kotak, ditambah satu baris rata-rata tunggu per arah. **Semua angka bersifat kumulatif sejak detik 0** (tanpa pemanasan), dan dihitung hanya dari kendaraan yang **sudah dilepas**.

| Kotak | Definisi | Hal yang perlu diingat |
|---|---|---|
| **Tunggu rata-rata** | Rata-rata waktu dari tiba di ekor antrean sampai dilepas | Tidak memuat kendaraan yang masih menunggu (penyensoran). Pada antrean menumpuk, angka tampak lebih kecil dari kenyataan |
| **P95** | 95 persen kendaraan menunggu tidak lebih lama dari angka ini | Menangkap ekor yang rata-rata sembunyikan. Pembanding yang baik untuk keadilan |
| **Terlama** | Waktu tunggu terbesar | Satu kendaraan saja, jadi berisik. Gunakan sebagai petunjuk, bukan kesimpulan |
| **Antre sekarang** | Kendaraan yang sedang menunggu di garis berhenti, jumlah semua arah | Keadaan **saat ini**, bukan riwayat. Tidak disensor |
| **Sudah lewat** | Jumlah kendaraan yang sudah dilepas | Dua sisi sama-sama menerima kendaraan yang sama, jadi selisihnya mencerminkan siapa yang lebih banyak melayani |
| **Selisih antar arah** | Rata-rata tunggu terbesar dikurangi terkecil antar empat arah | Ukuran keadilan: makin kecil makin seimbang |
| **Rata-rata tunggu per arah** | Rata-rata tunggu tiap arah (detik, dibulatkan) | Sumber dari "Selisih antar arah". Warna chip sama dengan warna arah |

Waktu tunggu dihitung **dari tiba di ekor antrean**, bukan dari garis hulu. Waktu 8 detik mendekat tidak dihitung.

## 5.7 Kalimat perbandingan

Kalimat di atas grafik, contoh:

> Kanan terhadap kiri: rata-rata tunggu **−15,8%**, P95 **−33,0%**, selisih antar arah 51,8 s dibanding 109,5 s.

| Bagian | Arti |
|---|---|
| `rata-rata tunggu −15,8%` | Rata-rata tunggu sisi kanan 15,8 persen **lebih kecil** daripada sisi kiri (hijau = lebih baik, merah = lebih buruk, lebih dari 1 persen) |
| `P95 −33,0%` | Hal yang sama untuk persentil ke-95 |
| `selisih antar arah 51,8 s dibanding 109,5 s` | Keseimbangan antar arah: kanan dibanding kiri |

Kalimat ini baru muncul setelah **sedikitnya 30 kendaraan** lewat di kedua sisi, dan memuat catatan bahwa itu **satu proses acak**. Ganti seed sebelum menyimpulkan.

## 5.8 Membaca grafik

Ada dua grafik. Sumbu x adalah waktu simulasi (menit 0 sampai 60). Sampel dicatat **setiap 5 detik waktu simulasi**. Garis **abu-abu** adalah sisi kiri, garis **magenta** sisi kanan.

### Grafik 1: rata-rata tunggu kumulatif (detik)

Nilai pada waktu `t` adalah rata-rata tunggu **seluruh kendaraan yang sudah dilepas sampai saat itu**.

| Pola | Artinya |
|---|---|
| Naik di awal | Simulasi mulai dari persimpangan kosong, lalu antrean terbentuk |
| Mendatar | Keadaan stabil |
| **Terus naik tanpa mendatar** | Antrean menumpuk dan belum mencapai keadaan stabil. Persimpangan jenuh |
| Jarak antar garis | Selisih rata-rata **kumulatif**, bukan selisih keadaan saat itu |
| Garis berubah lambat | Karena kumulatif, perubahan kondisi baru terlihat tertunda. Contoh: setelah menit 30 pada `shift`, garis baru bergerak pelan walau keadaan sudah berubah |

**Jebakan:** garis yang tampak lebih rendah bisa saja karena kendaraan terlamanya belum dilepas (penyensoran). Periksa grafik kedua.

### Grafik 2: antrean total (kendaraan)

Nilai pada waktu `t` adalah jumlah kendaraan yang sedang menunggu di garis berhenti, **dijumlah semua arah**.

| Pola | Artinya |
|---|---|
| **Bergerigi** | Antrean naik saat merah dan turun saat hijau. Karena sampel tiap 5 detik sedangkan siklus 120 sampai 180 detik, gerigi tampak tidak beraturan |
| **Lantai** (nilai terendah tiap gerigi) naik | Backlog bertambah: hijau tidak menghabiskan antrean |
| **Lantai** turun atau mendatar | Antrean berhasil dikosongkan tiap siklus |
| **Luas di bawah garis** | Jumlah kendaraan-detik menunggu, **termasuk yang belum lewat**. Tidak disensor |

**Tips.** Untuk menilai mana yang lebih baik, bandingkan **luas di bawah garis** grafik 2, atau bandingkan nilai akhirnya. Grafik 1 bisa tampak menguntungkan sisi yang menumpuk antrean, karena kendaraan yang paling lama menunggu tidak ikut dihitung.

## 5.9 Skenario dan hal yang dicari

| Skenario | Pola arus | Yang bisa diamati |
|---|---|---|
| `normal` | Stabil 500/400/300/200 ekv/jam (U/S/T/B) | Kedua sisi hampir sama. Sisi kanan biasanya lebih seimbang antar arah |
| `heavy` | Normal × 1,12 | Antrean menumpuk di kedua sisi. Siklus Webster dibatasi 180 s |
| `uneven` | 800/250/150/100 | U jauh lebih padat. Batang kanan memberi U hijau lebih. Rata-rata tunggu kanan bisa lebih buruk, tetapi P95 dan keseimbangan lebih baik |
| `surge` | Normal, U × 1,8 pada menit 20 sampai 30 | Pada menit 20 sampai 30 segmen U di batang kanan membesar, lalu kembali |
| `fluctuating` | Tiap arah berosilasi ±50 persen, periode 6 sampai 10 menit | Batang kanan berubah halus dari siklus ke siklus |
| `shift` | N/S padat 30 menit pertama, E/W padat 30 menit kedua | Pada menit 30 dominasi pindah. Batang kanan **berbalik** (T dan B membesar), batang kiri tidak berubah |

Rincian angka tiap skenario ada di [06](06-experiments-and-results.md).

## 5.10 Kesalahan baca yang umum

1. **Menyimpulkan dari satu seed.** Satu proses acak belum mewakili. Coba beberapa seed, atau baca laporan 10 seed di [06](06-experiments-and-results.md).
2. **Menyimpulkan dari tunggu rata-rata saja.** Angka itu hanya dari kendaraan yang sudah lewat. Lihat juga "Antre sekarang", grafik antrean, dan P95.
3. **Mengira "mode padat" berarti engine berganti strategi.** Pada simulator ini hanya penanda ambang.
4. **Mengira gerak kendaraan adalah fisika.** Itu visualisasi dari model waktu tunggu.
5. **Membandingkan angka layar dengan angka laporan.** Layar tanpa pemanasan, satu seed; laporan memakai pemanasan 5 menit dan rata-rata 10 seed.
6. **Mengira persepsi berderau memengaruhi kedua sisi.** Hanya sisi engine.
7. **Mengira `B0a` pembanding yang adil.** Pembagian sama rata sengaja lemah. Pembanding utama adalah `B0b`.
8. **Membaca selisih `+24` sebagai tambahan total.** Total tetap. Itu perpindahan dari fase lain.

## 5.11 Latihan

Setiap latihan menyebut apa yang dilakukan dan apa yang diamati. Hasil bergantung pada seed, jadi yang dicari adalah **pola**, bukan angka persis.

**Latihan 1: membaca satu siklus.** Pilih `normal`, kecepatan 1×. Amati urutan lampu U, S, T, B, kursor bergerak di batang, dan hijau terang berpindah antar segmen. Hitung sendiri detik kuning dan all-red di antara fase.

**Latihan 2: melihat adaptasi.** Pilih `shift`, kecepatan 30×. Sebelum menit 30, bandingkan batang kiri dan kanan: batang kanan memberi U dan S lebih banyak hijau. Setelah menit 30, lihat batang kanan berbalik sementara batang kiri tetap.

**Latihan 3: efek keadilan.** Pilih `uneven`. Bandingkan "Tunggu rata-rata" (kanan mungkin lebih buruk), "P95", dan "Selisih antar arah" (kanan jauh lebih kecil). Ini contoh pertukaran antara rata-rata dan keseimbangan.

**Latihan 4: derau persepsi.** Pilih `Berderau` dan jalankan `surge`. Perhatikan baris info sisi kanan: **rencana fallback (baseline)** akan sering muncul, karena peluang gangguan 2 persen per arah per detik membuat fallback cepat aktif dan baru pulih setelah 10 detik data valid terus-menerus. Pada siklus itu batang kanan sama dengan rencana Webster. Bandingkan hasilnya dengan persepsi sempurna.

**Latihan 5: pembanding yang lemah.** Ganti kiri ke `B0a`. Antrean menumpuk pada arah padat. Batang kiri menampilkan selisih besar terhadap Webster.

**Latihan 6: variasi seed.** Jalankan `normal` pada seed 1 sampai 5 dan catat kalimat perbandingan tiap kali. Perhatikan seberapa besar variasinya. Itulah alasan eksperimen memakai banyak seed.

**Latihan 7: kontribusi komponen.** Ganti kanan antara `A1`, `A2`, dan `A3` pada `uneven`. Bandingkan kalimat perbandingan. Itu ablation versi kecil.

## 5.12 Mengapa angka layar berbeda dari laporan eksperimen

| Hal | Tampilan 2D | Laporan eksperimen |
|---|---|---|
| Seed | Satu (bisa diganti) | 10 seed, dirata-rata |
| Pemanasan | 0 (dihitung dari detik 0) | 5 menit pertama dikeluarkan |
| Durasi | 60 menit | 60 menit |
| Selisih | Satu proses acak | Selisih berpasangan per seed dengan selang kepercayaan |
| Definisi waktu tunggu | Sama | Sama |

Definisi metriknya identik karena kode yang menghitungnya sama. Yang berbeda hanya cara pengambilan dan pengolahannya.

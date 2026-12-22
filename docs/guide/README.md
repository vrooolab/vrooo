# Panduan VROOO

Panduan ini menjelaskan **cara berpikir, istilah, rumus, dan cara membaca alat-alat** pada proyek VROOO (Autonomous Adaptive Traffic Signal System), dari dasar sampai detail kode. Tujuannya agar siapa pun di tim dapat memahami fondasinya tanpa harus menebak dari kode.

## Posisi panduan di antara dokumen lain

| Dokumen | Fungsi | Kapan dibaca |
|---|---|---|
| **Panduan ini** | Penjelasan bertahap, contoh angka, cara membaca | Saat belajar atau menjelaskan ke orang lain |
| [`../ODV.md`](../ODV.md) | Definisi formal variabel, parameter, rumus, dan keputusan desain (K1 sampai K13). **Acuan yang berlaku** | Saat butuh definisi yang tepat |
| [`../deployment.md`](../deployment.md) | Rancangan penerapan multi-perangkat (draf): peran perangkat, keselamatan, aliran data, penyimpanan, dashboard | Saat merencanakan perangkat keras dan jaringan |
| [`../../contracts/README.md`](../../contracts/README.md) | Kontrak data (skema, aturan SR dan PL, versi) | Saat menyentuh format pesan |
| README tiap modul ([`engine`](../../engine/ts/README.md), [`simulator`](../../simulator/README.md), [`web`](../../web/README.md)) | Cara menjalankan dan isi berkas | Saat bekerja di modul itu |
| [`../archive/`](../archive/) | Catatan awal dan keputusan desain dari tahap pertama | Hanya untuk sejarah |

Bila panduan dan ODV berbeda, **ODV yang benar**. Beri tahu agar panduan diperbaiki.

## Jalur baca menurut peran

| Peran | Urutan yang disarankan |
|---|---|
| Anggota baru, ingin paham gambaran besar | 01, lalu 02 (sekilas), lalu 05 sambil membuka simulator |
| Peneliti atau penulis laporan | 01, 02, 04, 06, 08 |
| Pengembang engine atau simulator | 01, 03, 04, 07, 09, 08 |
| Perangkat keras dan persepsi (kamera) | 01, 03 (bagian fallback), 07 (kontrak), 08 |
| Hanya ingin menilai hasil simulasi 2D | 05, lalu 06 |

## Daftar isi

1. [Gambaran umum](01-overview.md): masalah, ide VROOO, komponen, peta repositori, status.
2. [Istilah dan notasi](02-glossary.md): glosarium dan tabel simbol (simbol, ID ODV, nama di kode).
3. [Langkah demi langkah](03-step-by-step.md): apa yang terjadi dalam satu panggilan engine, satu siklus, saat data buruk, dan saat konfigurasi salah, lengkap dengan contoh angka.
4. [Rumus dan penjelasannya](04-formulas.md): semua rumus dengan arti simbol, intuisi, contoh angka, lokasi di kode, dan batasnya.
5. [Membaca simulator 2D](05-reading-the-2d-simulator.md): tiap elemen layar, cara membaca metrik dan grafik, kesalahan baca yang umum, dan latihan.
6. [Eksperimen dan hasil](06-experiments-and-results.md): desain eksperimen, baseline dan ablation, cara membaca laporan, ringkasan hasil, dan batas kesimpulan.
7. [Peta kode dan kontrak](07-code-map-and-contract.md): modul, alur data, cara mengubah atau menambah sesuatu, pengujian.
8. [Batasan dan pertanyaan terbuka](08-limitations-and-open-questions.md): apa yang belum ada, ancaman terhadap validitas, dan ide lanjutan.
9. [Pilihan simulasi di dalam kode](09-options-in-code.md): apa yang berbeda di kode ketika skenario, kontroler adaptif (A1 sampai A8), persepsi, dan seed diubah.

## Konvensi penulisan

- **Satuan.** Durasi di engine dan kontrak adalah **bilangan bulat milidetik** (ms). Di panduan, contoh angka sering ditulis dalam detik agar mudah dibaca, dan satuannya selalu disebut.
- **ekv** berarti ekuivalen kendaraan: satu mobil = 1 ekv (lihat [02](02-glossary.md)).
- **Kode tebal bertanda tanda petik balik**, seperti `queueArrivalV1`, adalah nama persis di kode atau konfigurasi.
- **ID ODV** seperti `DV-01`, `PR-09`, `EV-10` menunjuk baris di [`ODV.md`](../ODV.md).
- Contoh angka bertanda **(ilustrasi)** adalah angka buatan untuk menjelaskan. Contoh yang dihitung dari kode disebut **(dari kode)**.

## Versi yang dirujuk

Panduan ini mengacu pada engine **0.1.0**, kontrak **1.0.0**, dan ODV **2.3**. Jika salah satunya berubah, periksa ulang bagian yang menyebut angka versi, parameter bawaan, dan hasil eksperimen.

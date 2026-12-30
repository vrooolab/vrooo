# 1. Gambaran umum

## 1.1 Masalah yang ingin diselesaikan

Lampu lalu lintas konvensional (*fixed-time*) menjalankan rencana yang tetap: setiap arah mendapat hijau dengan durasi yang sama pada tiap siklus, berapa pun kendaraan yang sedang menunggu. Rencana seperti itu dapat disetel dengan baik untuk **arus rata-rata** (metode Webster, lihat [04](04-formulas.md)), tetapi lalu lintas berubah-ubah: jam sibuk berpindah arah, ada lonjakan sesaat, arus berosilasi.

Saat arus menyimpang dari rata-rata, terjadi dua kerugian sekaligus: satu arah menumpuk antrean, sementara arah lain mendapat hijau untuk antrean yang hampir kosong.

## 1.2 Ide VROOO

VROOO mengubah **pembagian** waktu hijau, bukan **total** waktunya.

1. **Siklus tetap.** Durasi satu siklus lengkap sama dengan lampu konvensional. Perbandingan menjadi adil, dan kapasitas total persimpangan tidak diubah.
2. **Redistribusi hijau.** Pada awal tiap siklus, engine memperkirakan berapa detik hijau yang dibutuhkan tiap fase berdasarkan antrean yang ada dan laju kedatangan kendaraan, lalu membagi anggaran hijau sesuai kebutuhan itu.
3. **Batas keadilan.** Hijau tiap fase dibatasi minimum, maksimum, dan (opsional) pecahan minimum dari rencana baseline. Satu arah tidak boleh dikorbankan sepenuhnya demi arah lain.
4. **Keselamatan lebih dulu.** Kuning dan all-red tidak pernah diubah. Jika data kamera tidak layak, sistem kembali ke rencana baseline. Rencana dari engine diperiksa ulang sebelum dipakai.

Prinsip yang menyatukan semuanya: **optimalkan pergerakan tanpa menaikkan waktu tunggu arah lain secara tidak proporsional.**

## 1.3 Tiga komponen

```
  Kamera / Simulator          Decision Engine             Controller + Safety
 ┌─────────────────┐ Observation ┌──────────────────┐ Plan ┌──────────────────┐
 │   Perception    │ ──────────▶ │  step(config,    │ ───▶ │ periksa rencana  │ ──▶ lampu
 │ (hitung antrean │             │  state, obs,     │      │ jalankan fase    │
 │  dan kedatangan)│             │  signal)         │      │ fallback bila    │
 └─────────────────┘             │  fungsi murni    │      │ perlu            │
          ▲                      └──────────────────┘      └────────┬─────────┘
          │                         ▲        │ State'                │ Signal
      kendaraan                     └────────┘ (disimpan pemanggil)  │ (fase, waktu berjalan)
                                       ▲                             │
                                       └─────────────────────────────┘
```

| Komponen | Tugas | Yang **tidak** dilakukan |
|---|---|---|
| **Perception** | Mengubah pandangan kamera (atau keadaan simulasi) menjadi jumlah antrean dan kedatangan per kelompok dan per kelas kendaraan | Tidak memutuskan durasi lampu |
| **Decision Engine** | Menghitung rencana hijau untuk satu siklus dari data yang masuk | Tidak menyalakan lampu, tidak membaca jam, tidak membuka berkas atau jaringan |
| **Controller + Safety** | Menjalankan fase, memeriksa bahwa rencana memenuhi invarian keselamatan, dan memakai baseline bila rencana atau data bermasalah | Tidak menghitung kebutuhan hijau |

Engine **hanya mengusulkan**. Pemisahan ini disengaja: bila engine salah menghitung, lampu tetap berada pada keadaan aman.

## 1.4 Satu siklus, dalam gambar

Contoh **(dari kode)**: siklus 120 s, empat fase satu arah per fase (U, S, T, B), kuning 3 s dan all-red 2 s untuk tiap fase. Hasil alokasi untuk antrean awal pada contoh di [03](03-step-by-step.md):

```
detik:  0        45 48 50        82 85 87     100 103 105     115 118 120
        ├─────────┼──┼──┼─────────┼──┼──┼───────┼──┼──┼───────┼──┼──┤
        │ U hijau │K │AR│ S hijau │K │AR│T hijau│K │AR│B hijau│K │AR│
        │   45 s  │  │  │  32 s   │  │  │ 13 s  │  │  │ 10 s  │  │  │
```

K = kuning (3 s), AR = all-red (2 s). Waktu merah sebuah arah adalah sisa siklusnya, **dengan all-red dihitung sebagai merah**:

| Arah | Hijau | Kuning | Merah (= 120 − hijau − kuning) |
|---|---|---|---|
| U | 45 s | 3 s | 72 s |
| S | 32 s | 3 s | 85 s |
| T | 13 s | 3 s | 104 s |
| B | 10 s | 3 s | 107 s |

Anggaran hijau satu siklus adalah `120 − 4×(3+2) = 100 s`. Menambah hijau satu fase **selalu** mengurangi hijau fase lain, karena total siklus tetap. Itu sebabnya batas keadilan diperlukan.

## 1.5 Mengapa engine, simulator, dan tampilan dipisah

- **Engine independen.** Satu implementasi yang sama dipakai di simulator, tampilan web, dan nanti di perangkat. Tidak ada versi kedua yang bisa menyimpang.
- **Simulator headless** menggantikan kamera dan lampu fisik dengan model lalu lintas. Karena tanpa tampilan, ia bisa menjalankan ratusan simulasi untuk eksperimen.
- **Tampilan 2D dan 3D** memakai kelas yang sama (`LiveSimulation`) dan hanya menggambar. Yang terlihat di layar adalah engine dan simulator yang sama dengan eksperimen.
- **Kontrak data berversi** (JSON Schema) mendefinisikan pesan antar komponen, sehingga engine dapat ditulis ulang di bahasa lain (rencana: Rust) dan tetap diuji dengan golden vectors yang sama.

## 1.6 Peta repositori

| Folder | Isi |
|---|---|
| [`docs/`](../ODV.md) | ODV (acuan), panduan ini, dan arsip catatan awal |
| [`contracts/`](../../contracts/README.md) | Skema JSON, contoh, golden test vectors, validator Python |
| [`engine/ts/`](../../engine/ts/README.md) | Decision engine (TypeScript) dan tesnya |
| [`simulator/`](../../simulator/README.md) | Model lalu lintas, emulator persepsi, baseline, runner eksperimen |
| [`web/`](../../web/README.md) | Tampilan [2D](../../web/2d/README.md) dan [3D](../../web/3d/README.md) |
| [`research/results/`](../../research/results/baseline-vs-adaptive.md) | Laporan dan data eksperimen |

Folder yang direncanakan tetapi belum ada: `perception/` (kamera dan YOLO), `controller/` dan `hardware/` (perangkat lapangan).

## 1.7 Status saat ini

**Sudah ada:**
- Kontrak data 1.0.0 dengan golden vectors.
- Engine 0.1.0: perencanaan di awal siklus, alokasi `proportionalToNeed`, batas keadilan, mode kepadatan, deteksi data buruk dan fallback.
- Simulator headless, enam skenario, baseline Webster dan sama rata, ablation A1 sampai A8, runner eksperimen.
- Tampilan 2D dan 3D dua persimpangan berdampingan.
- Hasil eksperimen pertama (10 seed).

**Belum ada:** koreksi hijau di tengah fase (hybrid) dan gap-out, persimpangan multi-lajur, fase pedestrian, belok, rantai kamera nyata, controller dan perangkat keras, komunikasi antar-perangkat dan penyimpanan data (rancangan: [`../deployment.md`](../deployment.md)). Rinciannya di [08](08-limitations-and-open-questions.md).

## 1.8 Asumsi utama yang perlu diingat

1. Setiap **kelompok permintaan** (antrean) dilayani oleh **tepat satu fase** per siklus.
2. Di simulator, tiap arah adalah **satu lajur ekuivalen**, semua kendaraan **lurus**, tanpa pejalan kaki.
3. Hasil simulasi bergantung pada **asumsi parameter** (headway, bobot kelas, skenario) yang belum dikalibrasi ke lokasi nyata. Ia bukan bukti kinerja di dunia nyata.
4. Persepsi di simulator **meniru** keluaran kamera, bukan rantai kamera dan YOLO yang sesungguhnya.
5. Waktu tunggu di laporan dihitung dari **tiba di ekor antrean sampai dilepas**, dan hanya untuk kendaraan yang sudah dilepas (lihat [05](05-reading-the-2d-simulator.md) untuk akibatnya).

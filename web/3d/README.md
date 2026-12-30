# @vrooo/web-3d

Halaman depan dan tampilan 3D VROOO, tiga halaman dalam satu proyek Vite:

| Halaman | Alamat | Isi |
|---|---|---|
| Halaman depan | `/` | Kota dengan simulasi yang sedang berjalan, demo pembagian hijau, cara kerja, hasil riset, dan status proyek |
| Playground | `/playground/` | Dua persimpangan yang berjalan langsung. Pengunjung memasukkan sendiri kendaraannya, dan **kendaraan yang sama** masuk ke lampu tetap dan lampu adaptif |
| Simulasi | `/simulation/` | Satu kota, dua persimpangan berdampingan, **lalu lintas yang sama persis** |

Di halaman simulasi, secara bawaan kiri memakai lampu fixed-time (Webster) dan kanan memakai engine adaptif.

Seperti [tampilan 2D](../2d/README.md), semuanya memakai [`engine/ts`](../../engine/ts/README.md) dan [`simulator`](../../simulator/README.md) lewat `LiveSimulation`. Tidak ada logika lalu lintas atau lampu yang ditulis ulang di sini.

## Menjalankan

Butuh Node 24, dan `npm install` di `engine/ts` (TypeScript diambil dari sana) serta di folder ini (Three.js, Vite, dan font Plus Jakarta Sans).

```bash
cd web/3d
npm install
npm run dev      # pengembangan, http://127.0.0.1:5174/
npm start        # typecheck, build ke dist/, lalu layani di port yang sama
npm test
```

Isi `dist/` memakai path relatif, jadi dapat ditaruh di hosting statis mana pun.

## Cara memakai playground

- **Klik jalan** di gambar, atau tombol arah di bawah, untuk memasukkan kendaraan. Jenis dan jumlah per klik dipilih di bilah alat. Seret tetap memutar kamera.
- Jalan yang antreannya sudah sampai ujung menolak kendaraan baru di kedua sisi, supaya lalu lintasnya tetap sama.
- **Arus otomatis** menambah kendaraan acak yang sama rata di semua arah. Bawaannya mati.
- **Atur lampu tetap** mengubah detik hijau tiap arah dan memulai dari jalan kosong. Panjang siklus lampu adaptif selalu mengikuti lampu tetap, jadi yang diadu hanya pembagian hijaunya.
- Di siklus pertama kedua sisi sama, karena rencana adaptif baru ditetapkan di awal siklus berikutnya.
- Angka tunggunya menghitung semua kendaraan yang sudah sampai di antrean, termasuk yang masih menunggu. Halaman simulasi hanya menghitung yang sudah lewat.

## Cara memakai simulasi

- **Linimasa** di bawah adalah grafik sekaligus penggeser waktu. Klik atau seret untuk melompat ke menit mana pun, atau pakai tombol panah (5 detik) dan Page Up/Down (1 menit). Spasi menjeda dan melanjutkan.
- **Klik satu kendaraan** untuk melihat waktu tunggunya di kedua sisi. "Ikuti" membuat kamera tiap sisi mengikuti kendaraan yang sama.
- Seret untuk memutar kamera, gulir untuk mendekat, klik kanan dan seret untuk menggeser. Kedua sisi selalu memakai sudut yang sama.
- Mengganti lampu di satu sisi tidak mengubah menit yang sedang dilihat. Mengganti skenario atau seed memulai ulang di menit ke-4, saat jalan sudah terisi.
- Tiang lampunya sengaja tanpa hitung mundur. Hijau sekarang terkunci sejak awal siklus, tetapi koreksi di tengah hijau sudah direncanakan (ODV 6.4), dan angka yang melompat akan dibaca pengendara sebagai lampu rusak. Sisa waktu tetap terbaca di pita siklus.

## Cara kerja

```
worker (satu per sisi)                          halaman
LiveSimulation, 1 jam penuh  ->  Recording  ->  replay.ts: keadaan pada waktu t
buildPaths (trajectory.ts)                      scene/: gambar, timeline.ts: linimasa
```

Simulasi dijalankan sampai selesai lebih dulu (kurang dari satu detik per sisi di Node), lalu diputar ulang. Karena itu waktu bisa digeser maju dan mundur.

### Gerak kendaraan

Simulator hanya menetapkan kapan kendaraan tiba (`reachMs`) dan lepas (`departMs`), tanpa posisi. `trajectory.ts` menyusun gerak di antaranya dengan aturan pengikut Newell: tiap kendaraan meniru lintasan kendaraan di depannya, digeser waktu dan jarak. Geseran waktunya dipilih supaya bumper belakang melewati garis berhenti tepat pada `departMs`. Motor boleh berdampingan dua-dua di dalam lajur, urutannya tetap FIFO.

Tes memeriksa keenam skenario: kendaraan tidak mundur, tidak bertumpuk, tidak masuk simpang saat merah, dan kurang dari 2 persen yang meleset lebih dari 4 m dari garis pada `departMs`.

### Playground

`live-world.ts` menjalankan dua `LiveSimulation` dengan skenario kosong, lalu menyalin tiap kendaraan baru ke keduanya dengan waktu datang dan headway yang sama. Gambarnya memakai adegan yang sama dengan halaman lain.

Simulator berjalan 1,4 detik di depan gambar. Rencana hijau tetap sepanjang satu siklus dan antrean FIFO, jadi waktu lepas di siklus berjalan bisa dihitung pasti. Kendaraan yang belum kebagian giliran disusun ulang lintasannya di awal siklus berikutnya, dan perubahan itu selalu jatuh sesudah waktu yang tampil. `test/live-world.test.ts` memeriksanya dengan klik acak: tidak ada lompatan, tabrakan, atau yang menerobos merah, dan waktu lepasnya sama persis dengan simulator.

Kendaraan di playground bisa berbelok (`scene/routes.ts`), tetapi itu hanya tampilan. Tiap arah punya fase sendiri, dan model antrean tidak membedakan tujuan.

## Halaman depan

- **Demo** memanggil `step()` dari engine untuk satu siklus dengan antrean yang diatur pengunjung (kedatangannya nol, karena engine baru dipanggil sekali). Mobil yang tertinggal dihitung dari headway rata-rata simulator.
- **Angka hasil** di `src/landing/results.ts` dan kalimat di bawah tabelnya disalin dari [laporan konfirmasi](../../research/results/confirmation.md) (`A10` terhadap `B0b`, seed 11 sampai 30). `test/landing.test.ts` gagal bila ada yang berbeda, jadi perbarui berkas itu setelah menjalankan ulang eksperimen.
- **Kota di latar** hanya satu, diam di belakang seluruh halaman. Di atasnya hanya ada bayangan hitam di balik navbar dan di balik teks langkah. Kameranya mengikuti gulir lewat daftar `STOPS` di `src/landing/main.ts`, dan siang menjadi sore sebelum penutup. Bagian dengan kelas `.paper` menutupi kota saat membaca data, dan saat itu tidak ada yang digambar. Bila sistem meminta gerak dikurangi, lalu lintasnya diam dan kamera langsung berpindah.

## Gaya

Kota di siang hari yang cerah: aspal, gedung beton krem, dan rumput yang segar. Warna bangunan tetap lebih tenang daripada kendaraan dan lampunya. Kerangka antarmuka dan kartu di atas jendela 3D memakai warna aspal gelap (`ui/base.css`; warna grafik di `simulation/timeline.ts` disalin dari sana), sedangkan bagian bacaan dan data di halaman depan memakai lembar terang bernuansa kertas beton. Hijau dan merah tidak dipakai untuk hiasan: hijau berarti jalan atau membaik, merah berarti tertahan atau memburuk, dan tombol aksi utama memakai kuning sinyal.

## Berkas

| Berkas | Isi |
|---|---|
| `index.html`, `src/landing/` | Halaman depan |
| `simulation/index.html`, `src/simulation/main.ts` | Halaman simulasi: pengaturan, loop animasi, angka, kartu kendaraan |
| `playground/index.html`, `src/playground/main.ts` | Halaman playground: bilah alat, klik jalan, durasi lampu tetap |
| `src/simulation/timeline.ts` | Grafik dan penggeser waktu |
| `src/sim/recording.ts`, `worker.ts`, `client.ts` | Merekam simulasi di Web Worker |
| `src/sim/live-world.ts` | Dua simulasi langsung yang menerima kendaraan kapan saja |
| `src/sim/trajectory.ts` | Lintasan kendaraan dari waktu tiba dan lepas |
| `src/sim/replay.ts` | Lampu, antrean, dan metrik pada waktu t |
| `src/scene/stage.ts` | Renderer, kamera, dua panel dalam satu kanvas, pemilihan kendaraan |
| `src/scene/city.ts`, `vehicles.ts`, `routes.ts`, `signals.ts` | Kota, kendaraan (instanced), jalur belok, dan lampu; semuanya prosedural tanpa berkas model |
| `src/scene/builder.ts`, `layout.ts`, `themes.ts`, `textures.ts` | Alat bantu geometri, ukuran jalan, pencahayaan, dan tekstur |
| `src/ui/` | Token warna, tombol, pita siklus, label arah, dan tata letak dua panel yang dipakai bersama |

## Batas

- Batas model sama dengan 2D: satu lajur ekuivalen per arah, semua lurus, tanpa pejalan kaki, parameter belum dikalibrasi. Hasilnya bukan bukti kinerja di dunia nyata.
- Jalan digambar sampai 140 m. Antrean yang lebih panjang tetap dihitung di label, tetapi tidak tampak.
- Butuh WebGL 2. Tanpa itu, angka dan grafik tetap berjalan. Resolusi 3D turun otomatis pada perangkat yang lambat.

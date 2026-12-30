# @vrooo/web-2d

Tampilan 2D simulasi VROOO: dua persimpangan berdampingan dengan **lalu lintas yang sama persis** (seed yang sama). Kiri memakai lampu fixed-time (Webster atau sama rata), kanan memakai engine adaptif. Dipakai untuk menilai perilaku secara visual dan membandingkan metrik secara langsung.

Halaman ini memakai kode yang sama dengan eksperimen headless: [`engine/ts`](../../engine/ts/README.md) dan [`simulator`](../../simulator/README.md), lewat `LiveSimulation`. Tidak ada logika lalu lintas yang ditulis ulang di sini.

## Menjalankan

Butuh Node 24 dan `npm install` di `engine/ts` (TypeScript untuk build diambil dari sana).

```bash
cd web/2d
npm start      # build ke dist/, lalu layani di http://127.0.0.1:5173/
```

Perintah terpisah: `npm run build`, `npm run serve`, `npm run typecheck`. Port dapat diubah lewat `PORT=8080 npm run serve`. Server hanya mendengarkan 127.0.0.1.

Halaman memuat modul ES, jadi tidak dapat dibuka langsung dari `file://`.

## Cara memakai

- Pilih **skenario**, pembanding kiri (B0a, B0b, B0d, B0e), engine kanan (A1, A2, A3, A7 sampai A10), **persepsi** (sempurna atau berderau), **seed**, dan **kecepatan**. Mengubah pilihan memulai ulang simulasi dari kosong.
- Spasi menjeda dan melanjutkan.
- Lampu di dekat garis berhenti: hijau, kuning, merah. Batang di bawah gambar adalah rencana hijau siklus ini, dan angka kecil adalah selisih terhadap rencana Webster. Garis vertikal adalah posisi dalam siklus.
- Kalimat di atas grafik membandingkan kanan terhadap kiri. Itu **satu proses acak**: ganti seed, atau baca hasil 10 seed di [`research/results`](../../research/results/baseline-vs-adaptive.md).

## Berkas

| Berkas | Isi |
|---|---|
| `index.html`, `styles.css` | Halaman dan gaya (terang dan gelap mengikuti sistem, tata letak ponsel dan desktop) |
| `src/main.ts` | Pengaturan, loop animasi, panel metrik, batang rencana |
| `src/render.ts` | Menggambar persimpangan, kendaraan, lampu, dan label |
| `src/chart.ts` | Grafik garis |
| `serve.mjs` | Server statis tanpa dependensi |
| `tsconfig.json` | Build dengan `tsc` ke `dist/` (mengikuti impor ke `engine/` dan `simulator/`) |

## Cara kendaraan digambar

Model simulasi tidak punya posisi spasial, hanya antrean dan waktu pelepasan. Gambar diturunkan dari waktu tiap kendaraan:
- **Menunggu:** berbaris dari garis berhenti menurut urutan tiba, jarak sesuai panjang dan celah per kelas.
- **Mendekat:** bergerak dari tepi pandangan ke ekor antrean dalam waktu tempuh model.
- **Dilepas:** bergerak melewati persimpangan selama 5 detik. Semua kendaraan lurus.
- Antrean yang melewati tepi pandangan ditandai "(+N di luar layar)". Angka antrean di label selalu benar walau tidak semua kendaraan tampak.
- Lalu lintas kiri (Indonesia): lajur masuk ada di sisi kiri pengemudi.
- Lebar kendaraan sedikit dilebihkan agar motor terlihat.

## Batas

- Satu lajur ekuivalen per arah, tanpa belok, tanpa pejalan kaki. Gerak di layar adalah visualisasi model, bukan simulasi car-following.
- Parameter (headway, bobot, skenario) adalah asumsi, belum dikalibrasi ke lokasi nyata. Hasilnya bukan bukti kinerja di dunia nyata.
- Tampilan 3D ada di [`../3d`](../3d/README.md). Belum ada penyimpanan hasil atau pembagian tautan. Situs publik untuk edukasi belum dibuat.
- Pada tab yang tersembunyi, browser membatasi animasi sehingga simulasi tampak lambat. Itu perilaku browser, bukan beban aplikasi (satu detik simulasi memakan sekitar 0,2 ms).

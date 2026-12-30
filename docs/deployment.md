# Rancangan penerapan multi-perangkat (draf)

Status: **rancangan, belum ada kode.** Dokumen ini mencatat keputusan arsitektur untuk menjalankan VROOO pada beberapa perangkat Raspberry Pi di maket. Acuan formal tetap [`ODV.md`](ODV.md); keputusan ini tercatat sebagai `K13` di bagian 12.

## 1. Lingkup

Satu persimpangan (misalnya simpang empat) dikendalikan oleh beberapa perangkat: **satu perangkat per lengan** dan **satu perangkat keputusan**.

Di luar lingkup: koordinasi **antar-persimpangan** (platoon, offset, gelombang hijau). Engine dan simulator belum memodelkannya, dan manfaatnya belum terbukti (lihat [`guide/08`](guide/08-limitations-and-open-questions.md), bagian 8.2 poin 6).

## 2. Peran perangkat

| Perangkat | Jumlah | Tugas |
|---|---|---|
| **Lengan** | satu per lengan (kelompok permintaan) | Persepsi (kamera dan deteksi) untuk lengannya, mengirim `Observation`, menyalakan lampu lengannya sendiri sesuai jadwal, menyimpan jadwal baseline lokal |
| **Keputusan** | satu | Menjalankan engine untuk seluruh persimpangan (satu `Config` berisi semua kelompok), mengirim rencana, sumber waktu (NTP), DHCP, pengumpul data, SQLite, dashboard. **Tidak menjalankan persepsi** |

Perangkat keputusan dipisah karena beban deteksi objek di perangkat tepi berat, dan tidak boleh berebut sumber daya dengan keputusan lampu dan layanan data.

## 3. Prinsip keselamatan

1. **Lampu tidak boleh bergantung pada pesan jaringan.** Konflik hijau dicegah oleh rencana (invarian PL-01 sampai PL-09 dan interval all-red) dan **jadwal berbasis waktu**, bukan oleh pengecekan antar-perangkat terus-menerus.
2. **Satu pengambil keputusan per persimpangan.** Tidak ada negosiasi antar-lengan.
3. **Fallback mandiri.** Setiap perangkat lengan menyimpan jadwal baseline yang bebas konflik dan menjalankannya bila rencana tidak datang atau sudah kedaluwarsa. Penjangkar siklus memakai jam bersama.
4. **Kegagalan satu lengan** menandai kelompoknya `valid: false`, dan seluruh persimpangan masuk fallback ke baseline (aturan di [`ODV.md`](ODV.md) bagian 8).
5. **Pemantau konflik perangkat keras yang independen** (jalur pengembangan 8.6 poin 5) belum ada. Tanpanya, sistem ini hanya cocok untuk maket, bukan lapangan.

## 4. Aliran data

```
Perangkat lengan (satu per lengan)          Perangkat keputusan
  kamera ─▶ persepsi ─▶ Observation  ─────▶  menyusun Observation semua kelompok
                           (1 Hz, K10)        step(config, state, observation, signal)
  jadwal lokal ◀──── rencana per siklus ◀──  Plan (startOffsetMs per fase)
  lampu (GPIO)
        koreksi tengah fase: "ganti fase pada waktu T", dengan T di masa depan
```

- `Observation` yang basi ditandai `valid: false`. Engine tidak membaca jam, jadi penyusunan `Observation` dan penilaian kebasian dilakukan perangkat keputusan.
- Rencana membawa `cycleIndex` dan waktu berlaku, diterapkan di batas siklus. Rencana yang tidak lolos validasi atau kedaluwarsa ditolak dan perangkat lengan memakai jadwal baseline lokal.
- Koreksi di tengah fase (hybrid dan gap-out, belum diimplementasikan, [`ODV.md`](ODV.md) 6.4) hanya memakai data persimpangan itu sendiri. Pada penerapan ini ia dikirim sebagai perubahan waktu pergantian yang masih di masa depan, dengan jarak cukup agar pesan pasti tiba.

## 5. Kontrak pesan

**Belum ada.** Perlu kontrak baru di [`../contracts/`](../contracts/README.md), mengikuti pola yang sama (skema ketat, versi semver, golden vectors): paket `Observation` dari lengan, paket rencana berjadwal waktu, dan status/heartbeat.

## 6. Penyimpanan data

- **SQLite**, satu penulis per berkas. **Jangan** berbagi satu berkas lewat jaringan (NFS/SMB): penguncian tidak andal.
- Setiap perangkat mencatat ke SQLite lokal dan menyimpan antrean kirim (outbox). Bila perangkat keputusan tidak terjangkau, data menumpuk dan dikirim ulang. Perangkat keputusan menyimpan basis data gabungan.
- Skema rekaman mengikuti [`ODV.md`](ODV.md) bagian 13 (`observation`, `plan_decision`).
- Tulis dalam batch dan pakai mode WAL untuk mengurangi aus kartu SD.
- Node memiliki modul `node:sqlite` bawaan. Periksa status kestabilannya pada versi Node yang dipakai sebelum bergantung padanya.

## 7. Dashboard offline

- Hanya terjangkau dari jaringan lokal tertutup saat laptop tersambung ke switch. Tidak membutuhkan internet.
- **Autentikasi wajib:** session (cookie), kata sandi disimpan sebagai hash (`scrypt`), pembatasan percobaan masuk, dan kata sandi awal harus diganti. Tanpa TLS cookie tidak dapat bertanda `Secure`.
- Data tidak harus real-time: diperbarui berkala (menit sampai jam) atau lewat tombol sinkronisasi manual.
- **Unduh data:** CSV, atau salinan SQLite yang konsisten (`VACUUM INTO`, bukan menyalin berkas yang sedang ditulis).
- Daftar data yang ditampilkan **belum ditetapkan**. Setiap item perlu dinilai: dapat diperoleh dari simulator, memerlukan perangkat nyata, atau perlu definisi baru.

## 8. Jaringan dan waktu

- Jaringan lokal tertutup lewat switch unmanaged. Pesan kecil, jadi switch 10/100 Mbps cukup.
- DHCP dijalankan oleh perangkat keputusan. Pada fase pengembangan, laptop dapat menjadi DHCP dan NAT. **Dua DHCP server pada satu jaringan akan bentrok**, jadi hanya satu yang aktif pada satu waktu.
- IP dapat berubah. Gunakan nama host (mDNS) atau reservasi DHCP bila perlu IP tetap.
- Sinkronisasi waktu: perangkat keputusan menjadi sumber NTP. Raspberry Pi tanpa RTC kehilangan jam setelah daya mati, dan tanpa internet jamnya melenceng.

## 9. Menyiapkan perangkat (Raspberry Pi OS Lite, Debian 13)

Langkah lengkap dari kartu SD kosong sampai siap ada di [`provisioning-pi.md`](provisioning-pi.md) (dengan skrip di [`../scripts/pi/`](../scripts/pi/)). Bagian ini hanya catatan ringkasnya.

- Node.js 24 atau lebih baru tidak tersedia di `apt` Debian 13 (versi 20). Pasang tarball resmi `linux-arm64` dari nodejs.org, **verifikasi SHA256** terhadap `SHASUMS256.txt`, ekstrak ke direktori pengguna, lalu tambahkan ke `PATH`. Tidak perlu hak root.
- Image Lite belum menyertakan `git`.
- Image versi ini mengonfigurasi pengguna, SSH, dan nama host lewat **cloud-init**: berkas `user-data` dan `network-config` di partisi boot, bukan `userconf.txt`. Kunci `enable_ssh` dikenali oleh `cc_ssh`.
- LED lampu per lengan: tiga LED di GPIO17/27/22 plus GND (pin fisik 11, 13, 15, 9), diuji dengan `scripts/pi/led-test.py`. Pengawatan dan perilakunya ada di [`provisioning-pi.md`](provisioning-pi.md) bagian 9.
- Uji bahwa perangkat siap: `npm install` di `engine/ts`, lalu `typecheck`, `npm test` (engine dan simulator), dan `npm run experiment` di `simulator` (sekitar 3 menit di Raspberry Pi 4).

## 10. Keputusan terbaru dan yang belum diputuskan

Diputuskan (2026-12-31):

- **Perangkat keputusan prototype = laptop** (tidak ada perangkat ke-5): engine semua lengan, DHCP, NTP, pengumpul data, SQLite, dashboard. Laptop tidak menjalankan YOLO.
- **Lampu tetap dikendalikan Pi lengan lewat GPIO**, bukan mikrokontroler terpisah (ESP-12E dipertimbangkan lalu dibatalkan), karena fallback baseline harus lokal dan tidak boleh bergantung pada perangkat lain.
- **Perangkat keputusan mengirim rencana siklus ke depan** (fase, durasi, `startOffsetMs`), bukan perintah nyala/mati seketika. Pi mengeksekusi berdasarkan jam NTP, memvalidasi rencananya sendiri (hijau minimum, kuning, all-red), dan pindah ke baseline lokal bila rencana habis.
- **Dashboard analytics** masuk monorepo ini sebagai paket baru (mis. `host/`), bukan repo terpisah; cek dulu apakah `web/` yang ada bisa dipakai. Dashboard kamera tetap di repo `vrooo-cam-monitoring`.
- Laporan Pi ke laptop memakai antrean lokal dan kirim ulang (*store-and-forward*) dengan ID laporan unik, supaya tidak ada lubang data saat laptop mati. Log status lampu **yang sebenarnya menyala** dicatat terpisah dari perintah.
- Laptop sebagai titik gagal tunggal: matikan suspend saat prototype berjalan.
- Pengujian tanpa maket ditunda sampai semua perangkat siap, lalu diuji bersama lampu.

Belum diputuskan:

- Kontrak pesan dan frekuensinya, serta bentuk penjangkar siklus berbasis jam bersama.
- Format dan penyimpanan jadwal baseline lokal di tiap perangkat lengan.
- Beban deteksi objek di Raspberry Pi 4 (perlu diukur) dan kebutuhan akselerator.
- Isi dashboard.
- Pemantau konflik perangkat keras.
- Implementasi hybrid dan gap-out di engine.

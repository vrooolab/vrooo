# Menyiapkan Raspberry Pi untuk VROOO (runbook)

Status: **disusun dari pengalaman menyiapkan empat Raspberry Pi 4 (Debian 13, arm64)**: dua perangkat pertama menjadi dasar runbook, dua perangkat berikutnya (`v2`, `v4`) menguji ulang bagian 3 sampai 8 dan pengawatan LED (bagian 9). Setiap langkah yang diberi tanda ✔ sudah berjalan nyata. Langkah bertanda ⚠ belum teruji penuh dan harus diperiksa ulang saat dipakai. Kalau ada langkah yang meleset, perbaiki dokumen ini, bukan hanya perangkatnya.

Konteks arsitektur (satu Pi per lengan, perangkat keputusan terpisah) ada di [`deployment.md`](deployment.md). Dokumen ini hanya soal **menyiapkan satu Pi dari kartu SD kosong sampai siap**.

> **Aturan keamanan dokumen ini:** jangan menaruh kata sandi, kata sandi Wi-Fi, token, atau alamat IP asli di repo ini. Semua nilai itu di bawah ditulis sebagai `<…>`. Repo ini publik.

## Ringkasan alur

| # | Langkah | Di mana | Otomatis? |
|---|---|---|---|
| 1 | Flash Raspberry Pi OS Lite 64-bit ke kartu SD | laptop | skrip pengaman (contoh di 1.3) |
| 2 | Tulis konfigurasi first-boot (cloud-init) | laptop | manual (template di 2) |
| 3 | Boot, jaringan, SSH | laptop + Pi | manual |
| 4 | Paket dasar, Node 24 | Pi | `scripts/pi/install-node.sh` |
| 5 | Klon repo VROOO dan uji | Pi | manual |
| 6 | Kamera + deteksi (opsional) | laptop → Pi | repo `vrooo-cam-monitoring` |
| 7 | Daya, suhu, kipas | Pi | `scripts/pi/check.sh` |
| 8 | Pemeriksaan akhir | laptop → Pi | `scripts/pi/check.sh` |
| 9 | LED lampu lalu lintas (GPIO) | Pi + rangkaian | `scripts/pi/led-test.py` |

Penamaan dalam dokumen ini: `<host>` adalah nama host Pi (bebas, tetapi tetap konsisten, mis. satu nama per lengan), `<user>` pengguna di Pi (contoh: `admin`).

## 1. Flash OS ✔

**Image:** Raspberry Pi OS **Lite, 64-bit** (Debian 13 "trixie"). Unduh dari raspberrypi.com beserta berkas `.sha256`-nya, lalu **verifikasi** sebelum dipakai:

```bash
sha256sum -c <image>.img.xz.sha256
xz -dk <image>.img.xz
```

### 1.3 Menulis ke kartu, dengan pengaman

Menulis ke perangkat yang salah menghapus disk laptop. Jangan jalankan `dd` langsung dari ingatan. Pola yang dipakai dan terbukti aman:

1. Colok kartu, lalu cari perangkatnya dengan `lsblk -o NAME,SIZE,RM,TRAN,MODEL`. Catat nama perangkat (`/dev/sdX`) **dan ukuran bytenya** (`blockdev --getsize64 /dev/sdX`).
2. Skrip flash menolak berjalan kecuali **semua** syarat terpenuhi: ukuran byte sama persis dengan yang kamu catat, perangkat `removable=1` dan `TRAN=usb`, dan bukan disk tempat `/` berada.
3. Tulis dengan `dd if=<image>.img of=/dev/sdX bs=4M conv=fsync status=progress`, lalu `sync`.
4. **Verifikasi tulis:** kosongkan cache (`echo 3 > /proc/sys/vm/drop_caches`), lalu `cmp -n <ukuran image> <image>.img /dev/sdX`. Kartu SD murah kadang menyimpan data dengan salah tanpa galat.

## 2. Konfigurasi first-boot (cloud-init) ✔

Image versi ini **tidak** memakai `userconf.txt`. Pengguna, SSH, dan nama host diatur oleh **cloud-init** lewat dua berkas di partisi boot (partisi pertama kartu, `bootfs`). Setelah flash, pasang ulang kartu, mount partisi pertama, lalu salin kedua berkas ini ke sana.

`user-data` (baris pertama `#cloud-config` wajib ada):

```yaml
#cloud-config
hostname: <host>
manage_etc_hosts: true
users:
  - name: <user>
    groups: users,adm,dialout,audio,netdev,video,plugdev,cdrom,games,input,gpio,spi,i2c,render,sudo
    shell: /bin/bash
    lock_passwd: false
    passwd: <hash-sha512>      # buat dengan: openssl passwd -6
ssh_pwauth: true
enable_ssh: true
```

`network-config`:

```yaml
network:
  version: 2
  ethernets:
    eth0:
      dhcp4: true
      optional: true
```

Catatan:

- Simpan **hash**, bukan kata sandi polos. Jangan commit berkas ini; isinya spesifik per perangkat.
- Grup `video` wajib untuk akses kamera, `gpio` untuk lampu/kipas. Pengguna tanpa grup itu akan gagal membuka `/dev/video0`.
- Kata sandi awal hanya untuk pengembangan. **Ganti sebelum perangkat dipakai di luar jaringan tertutup**, atau pindah ke kunci SSH dan setel `ssh_pwauth: false`.
- Hapus (`umount`) partisi dengan benar sebelum mencabut kartu.

### Wi-Fi sebagai jaringan cadangan ⚠

Wi-Fi dikonfigurasi lewat NetworkManager setelah Pi hidup (`sudo nmcli device wifi connect "<SSID>" password "<sandi>"`), **jangan** menaruh kata sandi Wi-Fi di `user-data` yang tersimpan di repo atau berkas yang dibagikan. Profil NetworkManager disimpan di Pi saja. Pada satu perangkat Wi-Fi ini dikonfigurasi tetapi belum pernah diverifikasi online, jadi uji sendiri.

## 3. Boot pertama dan jaringan ✔

1. Pasang kartu, sambungkan kabel LAN (ke laptop atau switch), nyalakan. Boot pertama lebih lama karena cloud-init bekerja; tunggu beberapa menit.
2. Dari laptop: `ssh <user>@<host>.local` (mDNS). Bila `.local` tidak resolve, lihat tabel pemecahan masalah.
3. Laptop menjadi DHCP: pada NetworkManager, profil kabel disetel `ipv4.method shared` (DHCP + NAT di subnet lokal). **Hanya satu DHCP server yang boleh aktif** di jaringan tertutup itu.

### Firewall laptop (ufw) ✔

Bila ufw aktif di laptop, ia **memblokir DHCP dari Pi ke dnsmasq** milik NetworkManager. Gejalanya: Pi menyala tetapi tidak pernah mendapat alamat. Izinkan antarmuka kabel (ganti `<if>` dengan nama antarmuka, lihat `ip link`):

```bash
sudo ufw allow in on <if>
sudo ufw route allow in on <if>
```

### Beberapa Pi di satu switch

Satu kabel per Pi ke switch unmanaged; laptop di satu portnya. Setiap Pi mendapat nama host sendiri dari cloud-init, jadi tidak ada konflik. **Jangan** memakai nama host yang sama untuk dua Pi (mDNS akan menambah akhiran `-2` dan membingungkan).

## 4. Paket dasar dan Node 24 ✔

Image Lite belum menyertakan `git`. Node 24+ **tidak ada di apt Debian 13** (versinya 20), jadi dipasang dari tarball resmi nodejs.org dengan verifikasi SHA256, tanpa root, ke `~/.local/opt/node`.

Di Pi:

```bash
sudo apt-get update && sudo apt-get install -y git
```

Dari laptop, kirim dan jalankan skrip di repo ini:

```bash
ssh <user>@<host>.local 'bash -s' < scripts/pi/install-node.sh
```

Skrip ini idempoten: bila versi yang sama sudah ada, ia melewatinya dan tidak mengubah apa pun. `--dry-run` menampilkan rencananya saja. Versi bawaannya `v24.24.0` (yang teruji); ubah dengan `NODE_VERSION=vX.Y.Z`. Unduhan ±30 MB, jadi perhatikan kuota bila laptop memakai hotspot HP.

Skrip menambah baris `PATH` ke `~/.profile` **dan ke baris paling atas `~/.bashrc`**. Yang kedua diperlukan agar `ssh host perintah` (shell non-interaktif) juga menemukan `node`, sebab Debian menghentikan pembacaan `.bashrc` lebih awal untuk shell non-interaktif.

## 5. Klon repo VROOO dan uji ✔

```bash
git clone https://github.com/vrooolab/vrooo ~/vrooo
cd ~/vrooo/engine/ts && npm install && npm run typecheck && npm test
cd ~/vrooo/simulator && npm install && npm test
```

Uji berat (opsional): `npm run experiment` di `simulator`, sekitar 3 menit di Raspberry Pi 4.

## 6. Kamera dan deteksi kendaraan (opsional) ✔

Dikerjakan dari laptop oleh repo **`vrooo-cam-monitoring`** (agent kamera + detektor YOLOv8n + dashboard). Ringkasnya:

```bash
npm run setup                          # sekali: buat .env (token acak)
bash detector/export-model.sh          # sekali, di laptop: ekspor model ONNX
npm run deploy -- <host>               # pasang agent kamera (butuh ssh + sudo)
npm run deploy:detector -- <host>      # pasang detektor + model
```

Detail, konfigurasi, dan hasil audit performa ada di README repo itu. Hal yang perlu diingat saat menyiapkan Pi baru:

- Butuh internet di Pi saat pemasangan pertama: `apt` (ffmpeg, python3-venv) dan `pip` (onnxruntime, numpy, pillow).
- **`/tmp` di Raspberry Pi adalah tmpfs kecil.** Unduhan besar (pip, tarball) harus diarahkan ke disk (`TMPDIR=$HOME/...`), kalau tidak gagal dengan "No space left on device".
- Model 320 px hampir tidak mendeteksi motor; **416 px + `CONF=0.30`** jauh lebih baik pada uji nyata (di `/etc/vrooo-detector.env`). Hasil rekaman dan alasannya ada di repo kamera.
- Beban detektor di Pi 4 sekitar 1,3 inti dari 4 pada 2 FPS (320 px) dan ±2 inti (416 px). Pantau suhu (bagian 7). Pada Pi 4 dengan 416 px, FPS nyata ±1,2 sampai 1,3 dari target 2 (inferensi ±285 ms); itu normal.
- Skrip `deploy` memakai `ssh -t ... sudo`, jadi butuh terminal interaktif untuk kata sandi sudo. Dari sesi tanpa terminal (mis. dijalankan oleh asisten atau skrip), jalankan langkahnya manual: salin berkas dengan `tar | ssh`, lalu pasang dengan `sudo -S` (kata sandi lewat stdin, jangan ditulis ke berkas). Variabel pemasangan: `COPY_MJPEG=1` untuk agent; `MODEL=models/yolov8n-416.onnx CONF=0.30 TMPDIR=$HOME` untuk detektor.
- **Garis hitung** (`COUNT_LINE` di `/etc/vrooo-detector.env`) opsional dan dalam keadaan di-comment secara bawaan. Bila diaktifkan, dashboard menggambarnya sebagai garis putus-putus dan menampilkan hitungan arah (Garis →/←): kendaraan yang benar-benar menyeberang, berbeda dari Total unik (semua kendaraan yang pernah terlacak). Posisinya harus dikalibrasi per kamera. Nilai contoh `0.0,0.6,1.0,0.6` bukan nilai yang sudah dikalibrasi.

## 7. Daya, suhu, kipas ✔/⚠

**Adaptor daya.** Pi 4 butuh 5 V / 3 A. Adaptor atau kabel yang lemah menimbulkan *under-voltage* yang kadang tidak terlihat sampai beban naik. Cek:

```bash
vcgencmd get_throttled     # 0x0 = bersih
```

Bit rendah (`0x1`, `0x4`) berarti masalah **sedang terjadi**; bit `0x10000`/`0x40000` (mis. `0xd0000`) berarti **pernah terjadi sejak boot**. Pada satu perangkat dengan adaptor bawaan, riwayat `0xd0000` muncul dan nilai aktif `0xd0005` terlihat saat beban penuh. Itu tanda adaptor/kabel kurang kuat; ganti dengan adaptor resmi berkualitas sebelum memakai perangkat itu terus-menerus.

**Suhu.** `vcgencmd measure_temp`. Pengukuran pada dua Pi tanpa kipas: beban 4 inti selama 60 detik membuat suhu mendatar di ±51 °C pada satu perangkat dan ±69 °C pada yang lain (jauh di bawah ambang throttling 80 °C, tetapi selisihnya besar; casing dan ventilasi berpengaruh). Detektor melambat otomatis di atas `THERMAL_SOFT_C` (78).

**Uji beban (✔, dua perangkat).** 4 inti penuh selama 60 detik dengan agent dan detektor tetap jalan:

| Perangkat | Suhu awal → puncak | Clock | `get_throttled` |
|---|---|---|---|
| `v2` | 48 → 63 °C | 1800 MHz stabil | `0x0` (bersih) |
| `v4` | 44 → 59 °C | 1800 MHz stabil | `0x50000` sejak awal, tidak berubah |

`v4` punya riwayat under-voltage sejak boot (`0x50000`) tetapi tidak muncul bit aktif atau bit baru saat beban penuh; asal riwayatnya belum jelas. Pantau `get_throttled` saat semua perangkat menyala bersamaan. Uji beban beberapa jam belum dilakukan.

**Kipas.** Kipas yang disambung ke header GPIO dengan kabel jumper tidak menyala bila **nomor pin salah**. Periksa dengan diagram pin: kipas 5 V butuh pin 5 V (pin 2 atau 4) dan GND (mis. pin 6), bukan pin GPIO acak, dan polaritasnya tidak boleh terbalik. Kipas yang tidak menyala tidak menandakan Pi rusak; suhu tetap bisa stabil tanpa beban. Pada maket ini kipas memakai **pin 4 (5 V) dan pin 6 (GND)**, jadi pin tersebut tidak dipakai LED (bagian 9).

## 8. Pemeriksaan akhir ✔

Skrip `scripts/pi/check.sh` **hanya membaca**, tidak mengubah apa pun. Dari laptop:

```bash
ssh <user>@<host>.local 'bash -s' < scripts/pi/check.sh
```

Yang diperiksa: arsitektur 64-bit, versi OS, Node ≥ 24, git, ffmpeg, python3-venv, ruang disk, sinkronisasi jam, kamera USB, grup `video`, suhu, status daya, layanan kamera/detektor, dan keberadaan repo. Hasil:

- `[OK]`: siap.
- `[INFO]`: opsional/belum dipasang, bukan masalah.
- `[PERINGATAN]`: perlu perhatian (mis. riwayat under-voltage, jam belum sinkron).
- `[GAGAL]`: harus diperbaiki; kode keluar skrip menjadi 1.

Perangkat dianggap siap bila tidak ada `[GAGAL]` dan peringatan yang tersisa sudah dipahami.

## 9. LED lampu lalu lintas (GPIO) ✔

Tiap Pi lengan menyalakan lampu lengannya sendiri (keputusan arsitektur di [`deployment.md`](deployment.md)). Prototype memakai tiga LED per Pi. Pengawatan sama di keempat Pi, jadi kode tidak berbeda per lengan.

**Pin fisik header 40 pin** (Pi 4 Model B tidak punya tulisan nomor pin; lihat cara menghitungnya di bawah). Aktif-HIGH:

| Pin fisik | GPIO | Fungsi |
|---|---|---|
| 9 | - | GND, katoda semua LED |
| 11 | GPIO17 | LED merah |
| 13 | GPIO27 | LED kuning |
| 15 | GPIO22 | LED hijau |

Rangkaian per LED: pin GPIO → resistor ±330 Ω → anoda (kaki panjang) → katoda (kaki pendek) → GND (pin 9). 330 Ω membatasi arus ±4 mA. Bila pin 9 terhalang kabel kipas (pin 4 dan 6), pakai GND lain (mis. pin 14).

**Menghitung pin tanpa tulisan:** putar papan dengan header di tepi atas dan port USB/Ethernet di kanan. Pin 1 ada di ujung kiri (dekat slot SD, pad persegi di sisi belakang). Baris dalam berisi nomor ganjil (1, 3, 5...), baris luar nomor genap (2, 4, 6...). Pastikan dengan `pinout` di Pi (paket `python3-gpiozero`).

**Uji:** `scripts/pi/led-test.py` memakai libgpiod v2 (modul Python `gpiod`, sudah ada di image; tanpa root, pengguna harus di grup `gpio`). Dari laptop, tanpa menyalin berkas:

```bash
ssh <user>@<host>.local 'python3 - on red'  < scripts/pi/led-test.py   # satu LED; juga yellow, green
ssh <user>@<host>.local 'python3 - cycle'   < scripts/pi/led-test.py   # uji kabel lalu urutan hijau-kuning-merah
ssh <user>@<host>.local 'python3 - off'     < scripts/pi/led-test.py
```

Urutan uji yang disarankan: `on red`, `on yellow`, `on green` satu per satu (memastikan warna dan pin tidak tertukar), lalu `cycle`. Perintah `all` menyalakan ketiganya sekaligus dan hanya untuk uji kabel (bukan keadaan lalu lintas yang sah).

Perilaku yang perlu diketahui:

- LED hanya menyala **selama prosesnya berjalan**. Saat proses berhenti (SSH putus, Ctrl+C, SIGTERM), skrip memadamkan semua LED; pin tetap berstatus output bernilai rendah. Menyalakan LED terus-menerus adalah tugas layanan lampu (belum ada).
- GPIO berstatus **input saat boot**, jadi lampu mati total ±20 sampai 30 detik setelah daya dinyalakan. Keadaan aman saat boot (mis. kuning berkedip) perlu layanan systemd yang sangat awal atau perangkat keras tambahan; belum dikerjakan.
- Untuk lampu sungguhan (bukan LED), GPIO tidak boleh menggerakkan beban langsung: pakai transistor atau modul relay dengan optokopler.
- Gunakan libgpiod, bukan `RPi.GPIO`.

Hasil: LED menyala sesuai perintah pada pengawatan di atas. Hasil uji lanjutan dengan engine dan lampu bersamaan belum ada (menunggu semua perangkat siap).

## Pemecahan masalah

| Gejala | Penyebab dan jalan keluar |
|---|---|
| Pi menyala tetapi tidak dapat alamat IP | ufw laptop memblokir DHCP: lihat bagian 3. Cek juga bahwa profil kabel laptop `shared` dan hanya satu DHCP aktif. |
| `ssh <host>.local` gagal resolve | mDNS tidak terjangkau. Cari IP dari `ip neigh show dev <if>` atau log dnsmasq NetworkManager, lalu pakai IP. Hostname `.local` yang **tidak ada** juga membuat pencarian macet ±5 detik. |
| `ssh host node -v` → `node: command not found` padahal terpasang | Baris PATH belum ada di baris atas `~/.bashrc` (lihat bagian 4). |
| `pip`/unduhan gagal "No space left on device" | `/tmp` adalah tmpfs: set `TMPDIR` ke direktori di disk. |
| Kamera tidak terdeteksi | `lsusb`; `ls /dev/v4l/by-id/`; pastikan pengguna di grup `video`. Kamera USB di port yang kekurangan daya kadang tidak muncul; coba port USB lain. |
| `get_throttled` bukan `0x0` | Lihat bagian 7. |
| Jam melenceng setelah daya mati | Pi tidak punya RTC. Perangkat keputusan harus menjadi sumber NTP ([`deployment.md`](deployment.md) bagian 8). |
| Kartu SD aneh/korup sesekali | Selalu lakukan verifikasi tulis (bagian 1.3) dan hindari kartu murah tanpa merek. |
| Satu Pi tidak resolve `.local` padahal sudah di-setup | Cek dulu kabel LAN: bila kabel kurang, Pi dipakai bergantian dan yang tidak resolve hanya sedang dicabut. |
| LED tidak menyala saat `led-test.py` | Cek arah LED (kaki panjang ke resistor/GPIO), resistor terpasang, dan nomor pin (bagian 9). LED terbalik tidak rusak, hanya tidak menyala. `pinctrl get 17,27,22` di Pi menunjukkan `hi` untuk pin yang sedang aktif. |

## Yang belum tercakup

- Layanan lampu (eksekutor rencana siklus, validasi lokal, fallback baseline, keadaan aman saat boot) dan komunikasi ke perangkat keputusan: belum ada kodenya ([`deployment.md`](deployment.md) bagian 5 dan 10). Yang sudah ada hanya uji LED (bagian 9).
- Kalibrasi ROI dan garis hitung per kamera, serta uji deteksi pada kendaraan nyata siang hari (uji dengan foto kendaraan di layar HP sudah berhasil; akurasi motor pada rekaman persimpangan nyata belum diuji).
- Uji reboot (layanan dan jam kembali sendiri), uji beban beberapa jam, dan keempat perangkat online bersamaan di satu switch (kabel LAN baru ada untuk dua Pi sekaligus).
- Penguncian akses (kunci SSH, mematikan kata sandi, TLS dashboard) untuk pemakaian di luar jaringan tertutup.
- Klon image kartu SD yang sudah siap sebagai jalan pintas untuk banyak perangkat. Belum dicoba; bila dilakukan, ingat nama host, kunci host SSH, dan `machine-id` harus unik per perangkat.

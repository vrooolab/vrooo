# Menyiapkan Raspberry Pi untuk VROOO (runbook)

Status: **disusun dari pengalaman menyiapkan dua Raspberry Pi 4 (Debian 13, arm64)**. Setiap langkah yang diberi tanda ✔ sudah berjalan nyata di perangkat itu. Langkah bertanda ⚠ belum teruji penuh dan harus diperiksa ulang saat dipakai. Perangkat lain di maket belum teruji ulang dengan runbook ini; kalau ada langkah yang meleset, perbaiki dokumen ini, bukan hanya perangkatnya.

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
- Beban detektor di Pi 4 sekitar 1,3 inti dari 4 pada 2 FPS (320 px) dan ±2 inti (416 px). Pantau suhu (bagian 7).

## 7. Daya, suhu, kipas ✔/⚠

**Adaptor daya.** Pi 4 butuh 5 V / 3 A. Adaptor atau kabel yang lemah menimbulkan *under-voltage* yang kadang tidak terlihat sampai beban naik. Cek:

```bash
vcgencmd get_throttled     # 0x0 = bersih
```

Bit rendah (`0x1`, `0x4`) berarti masalah **sedang terjadi**; bit `0x10000`/`0x40000` (mis. `0xd0000`) berarti **pernah terjadi sejak boot**. Pada satu perangkat dengan adaptor bawaan, riwayat `0xd0000` muncul dan nilai aktif `0xd0005` terlihat saat beban penuh. Itu tanda adaptor/kabel kurang kuat; ganti dengan adaptor resmi berkualitas sebelum memakai perangkat itu terus-menerus.

**Suhu.** `vcgencmd measure_temp`. Pengukuran pada dua Pi tanpa kipas: beban 4 inti selama 60 detik membuat suhu mendatar di ±51 °C pada satu perangkat dan ±69 °C pada yang lain (jauh di bawah ambang throttling 80 °C, tetapi selisihnya besar; casing dan ventilasi berpengaruh). Detektor melambat otomatis di atas `THERMAL_SOFT_C` (78).

**Kipas.** Kipas yang disambung ke header GPIO dengan kabel jumper tidak menyala bila **nomor pin salah**. Periksa dengan diagram pin: kipas 5 V butuh pin 5 V (pin 2 atau 4) dan GND (mis. pin 6), bukan pin GPIO acak, dan polaritasnya tidak boleh terbalik. Kipas yang tidak menyala tidak menandakan Pi rusak; suhu tetap bisa stabil tanpa beban.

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

## Yang belum tercakup

- Perangkat lengan di luar kamera (lampu/GPIO) dan komunikasi ke perangkat keputusan: belum ada kodenya ([`deployment.md`](deployment.md) bagian 5 dan 10).
- Penguncian akses (kunci SSH, mematikan kata sandi, TLS dashboard) untuk pemakaian di luar jaringan tertutup.
- Klon image kartu SD yang sudah siap sebagai jalan pintas untuk banyak perangkat. Belum dicoba; bila dilakukan, ingat nama host, kunci host SSH, dan `machine-id` harus unik per perangkat.

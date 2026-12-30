# Baseline fixed-time melawan engine adaptif

Hasil simulasi, **bukan bukti kinerja di dunia nyata**. Semua angka bergantung pada asumsi simulator buatan sendiri:

- Model antrean dengan pelepasan menurut headway per kendaraan (bukan car-following). Tiap arah satu antrean dengan satu lajur ekuivalen, tanpa belok dan tanpa pejalan kaki.
- Kedatangan acak (Poisson tak homogen). Kendaraan, waktu tibanya, dan headway pelepasannya identik untuk semua kontroler pada seed yang sama.
- Kelas kendaraan sebenarnya: motor (headway 0,6 s), mobil (2,0 s), kendaraan berat (2,6 s). Bobot ekv yang diyakini engine sama dengan nilai sebenarnya, kecuali pada ablation A7 (semua bobot 1).
- Persepsi sempurna: engine melihat jumlah antrean dan kedatangan yang sebenarnya, tanpa derau, tanpa kegagalan deteksi.
- B0b (Webster) mengetahui arus rata-rata skenario dengan tepat, jadi ia pembanding yang kuat. Semua kontroler memakai siklus yang sama.
- B0d memakai dua rencana Webster, satu per setengah jam, dan mengetahui arus rata-rata tiap setengah jam dengan tepat. B0e memakai jadwal yang sama tetapi berganti 10 menit terlambat. Pada arus yang rata-ratanya sama di kedua paruh, keduanya sama dengan B0b.
- Batas fairness engine: hijau fase tidak boleh di bawah 50 persen baseline Webster (25 persen pada A9 dan A10) dan tidak di bawah 8 detik.
- Waktu tunggu dihitung dari tiba di ekor antrean sampai dilepas, hanya untuk kendaraan yang tiba setelah pemanasan 5 menit. Simulasi 1 jam.
- Kolom "Belum terlayani" adalah kendaraan yang masih menunggu saat simulasi berakhir. Mereka tidak masuk rata-rata tunggu, jadi kontroler yang menumpuk antrean bisa tampak lebih baik daripada kenyataannya.

Seed: 20 (11 sampai 30). Tanda ± adalah setengah lebar selang kepercayaan 95 persen antar seed.

## normal

Arus stabil: 500, 400, 300, 200 ekv/jam (Y sekitar 0,78)

Webster: siklus 157 s, hijau 49 / 39 / 29 / 20 s, Y = 0.778.

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0b Fixed, Webster | 80.7 ± 5.2 | acuan | sama | 181.6 | 294.2 | 0.97 | 2310 | 64.3 | 0.92 | 134.0 | 64.4 |
| B0d Fixed, Webster dua jadwal | 80.7 ± 5.2 | sama | acuan | 181.6 | 294.2 | 0.97 | 2310 | 64.3 | 0.92 | 134.0 | 64.4 |
| B0e Fixed, dua jadwal telat 10 menit | 80.7 ± 5.2 | sama | sama | 181.6 | 294.2 | 0.97 | 2310 | 64.3 | 0.92 | 134.0 | 64.4 |
| A2 Engine, antrean + kedatangan (V1) | 76.9 ± 3.5 | -4.7% | -4.7% | 145.0 | 206.7 | 0.98 | 2316 | 11.8 | 1.00 | 142.4 | 59.8 |
| A3 Engine, V2 (dengan utilisasi) | 77.1 ± 3.2 | -4.4% (tidak signifikan) | -4.4% (tidak signifikan) | 148.2 | 221.4 | 0.98 | 2317 | 20.4 | 0.99 | 143.5 | 59.1 |
| A9 Engine V1, hijau minimum 25 persen | 77.1 ± 3.5 | -4.5% | -4.5% | 145.2 | 206.9 | 0.98 | 2316 | 11.8 | 1.00 | 142.8 | 60.1 |
| A10 Engine V2, hijau minimum 25 persen | 77.5 ± 3.2 | -3.9% (tidak signifikan) | -3.9% (tidak signifikan) | 149.1 | 223.4 | 0.98 | 2316 | 20.6 | 0.99 | 144.3 | 59.7 |

## heavy

Arus stabil dan padat: 12 persen di atas normal (Y sekitar 0,87)

Webster: siklus 180 s, hijau 57 / 46 / 34 / 23 s, Y = 0.871 (Siklus Webster melebihi maxCycleMs dan dibatasi).

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0b Fixed, Webster | 129.7 ± 11.1 | acuan | sama | 288.3 | 429.9 | 0.99 | 2527 | 118.8 | 0.89 | 154.0 | 138.9 |
| B0d Fixed, Webster dua jadwal | 129.7 ± 11.1 | sama | acuan | 288.3 | 429.9 | 0.99 | 2527 | 118.8 | 0.89 | 154.0 | 138.9 |
| B0e Fixed, dua jadwal telat 10 menit | 129.7 ± 11.1 | sama | sama | 288.3 | 429.9 | 0.99 | 2527 | 118.8 | 0.89 | 154.0 | 138.9 |
| A2 Engine, antrean + kedatangan (V1) | 126.2 ± 11.6 | -2.7% (tidak signifikan) | -2.7% (tidak signifikan) | 212.8 | 276.1 | 0.99 | 2534 | 18.7 | 1.00 | 164.2 | 128.4 |
| A3 Engine, V2 (dengan utilisasi) | 124.1 ± 11.3 | -4.3% | -4.3% | 217.4 | 298.2 | 0.99 | 2537 | 26.9 | 0.99 | 164.7 | 126.3 |
| A9 Engine V1, hijau minimum 25 persen | 126.3 ± 11.6 | -2.6% (tidak signifikan) | -2.6% (tidak signifikan) | 213.0 | 277.5 | 0.99 | 2534 | 18.5 | 1.00 | 165.1 | 128.8 |
| A10 Engine V2, hijau minimum 25 persen | 124.6 ± 11.1 | -3.9% | -3.9% | 218.4 | 300.7 | 0.99 | 2536 | 27.8 | 0.99 | 166.3 | 127.5 |

## uneven

Satu arah jauh lebih padat: 800, 250, 150, 100 ekv/jam

Webster: siklus 126 s, hijau 65 / 21 / 12 / 8 s, Y = 0.722.

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0b Fixed, Webster | 60.8 ± 4.7 | acuan | sama | 206.8 | 427.4 | 0.94 | 2148 | 163.5 | 0.75 | 115.0 | 46.0 |
| B0d Fixed, Webster dua jadwal | 60.8 ± 4.7 | sama | acuan | 206.8 | 427.4 | 0.94 | 2148 | 163.5 | 0.75 | 115.0 | 46.0 |
| B0e Fixed, dua jadwal telat 10 menit | 60.8 ± 4.7 | sama | sama | 206.8 | 427.4 | 0.94 | 2148 | 163.5 | 0.75 | 115.0 | 46.0 |
| A2 Engine, antrean + kedatangan (V1) | 69.6 ± 3.0 | +14.5% | +14.5% | 125.0 | 180.2 | 0.98 | 2163 | 15.6 | 0.99 | 115.0 | 40.6 |
| A3 Engine, V2 (dengan utilisasi) | 55.4 ± 2.1 | -8.8% | -8.8% | 116.4 | 194.2 | 0.97 | 2167 | 26.9 | 0.97 | 115.0 | 33.3 |
| A9 Engine V1, hijau minimum 25 persen | 69.6 ± 3.0 | +14.5% | +14.5% | 125.0 | 179.9 | 0.98 | 2163 | 15.5 | 0.99 | 115.0 | 40.7 |
| A10 Engine V2, hijau minimum 25 persen | 55.3 ± 2.0 | -9.0% | -9.0% | 116.7 | 194.7 | 0.97 | 2167 | 27.4 | 0.97 | 115.0 | 33.4 |

## surge

Normal, dengan lonjakan arah N 1,8 kali selama menit ke-20 sampai ke-30

Webster: siklus 180 s, hijau 62 / 43 / 33 / 22 s, Y = 0.815 (Siklus Webster melebihi maxCycleMs dan dibatasi).

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0b Fixed, Webster | 123.1 ± 11.3 | acuan | -5.7% | 298.0 | 399.9 | 0.98 | 2407 | 92.0 | 0.92 | 155.0 | 75.0 |
| B0d Fixed, Webster dua jadwal | 130.5 ± 11.9 | +6.0% | acuan | 311.8 | 418.8 | 0.98 | 2396 | 114.5 | 0.89 | 156.0 | 86.3 |
| B0e Fixed, dua jadwal telat 10 menit | 121.3 ± 12.7 | -1.4% (tidak signifikan) | -7.0% | 283.3 | 400.5 | 0.98 | 2405 | 106.7 | 0.90 | 156.0 | 77.6 |
| A2 Engine, antrean + kedatangan (V1) | 109.6 ± 12.0 | -10.9% | -16.0% | 206.7 | 273.4 | 0.98 | 2412 | 18.9 | 0.99 | 165.1 | 65.2 |
| A3 Engine, V2 (dengan utilisasi) | 107.2 ± 11.9 | -12.9% | -17.9% | 210.0 | 304.7 | 0.98 | 2416 | 30.1 | 0.99 | 165.7 | 63.1 |
| A9 Engine V1, hijau minimum 25 persen | 109.8 ± 11.6 | -10.8% | -15.9% | 206.7 | 273.6 | 0.98 | 2413 | 18.5 | 1.00 | 166.1 | 65.0 |
| A10 Engine V2, hijau minimum 25 persen | 107.7 ± 11.9 | -12.5% | -17.4% | 211.4 | 306.8 | 0.98 | 2416 | 30.8 | 0.99 | 167.5 | 63.3 |

## fluctuating

Tiap arah berosilasi sekitar rata-rata normal (amplitudo 50 persen, periode 6 sampai 10 menit)

Webster: siklus 159 s, hijau 50 / 39 / 30 / 20 s, Y = 0.780.

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0b Fixed, Webster | 98.0 ± 5.7 | acuan | -0.6% (tidak signifikan) | 217.6 | 332.3 | 0.97 | 2297 | 74.2 | 0.93 | 136.0 | 72.7 |
| B0d Fixed, Webster dua jadwal | 98.6 ± 5.6 | +0.6% (tidak signifikan) | acuan | 220.7 | 333.4 | 0.97 | 2297 | 73.2 | 0.93 | 136.0 | 73.2 |
| B0e Fixed, dua jadwal telat 10 menit | 98.0 ± 5.1 | +0.0% (tidak signifikan) | -0.6% (tidak signifikan) | 217.8 | 334.7 | 0.97 | 2298 | 72.3 | 0.93 | 136.0 | 72.2 |
| A2 Engine, antrean + kedatangan (V1) | 90.1 ± 3.6 | -8.1% | -8.6% | 164.0 | 227.5 | 0.98 | 2309 | 9.1 | 1.00 | 145.9 | 56.4 |
| A3 Engine, V2 (dengan utilisasi) | 90.1 ± 3.3 | -8.1% | -8.6% | 168.1 | 242.9 | 0.98 | 2308 | 23.4 | 0.99 | 146.0 | 57.4 |
| A9 Engine V1, hijau minimum 25 persen | 90.8 ± 3.5 | -7.4% | -7.9% | 165.0 | 228.2 | 0.98 | 2309 | 8.8 | 1.00 | 147.4 | 56.8 |
| A10 Engine V2, hijau minimum 25 persen | 90.8 ± 3.1 | -7.3% | -7.9% | 169.6 | 243.3 | 0.98 | 2307 | 22.4 | 0.99 | 147.9 | 58.4 |

## shift

Dominasi berpindah: N/S padat pada setengah jam pertama, E/W padat pada setengah jam kedua

Webster: siklus 180 s, hijau 44 / 36 / 39 / 41 s, Y = 0.861 (Siklus Webster melebihi maxCycleMs dan dibatasi).

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0b Fixed, Webster | 538.9 ± 21.8 | acuan | +330.4% | 1117.6 | 1312.9 | 0.99 | 2160 | 464.6 | 0.88 | 141.0 | 460.9 |
| B0d Fixed, Webster dua jadwal | 125.2 ± 8.3 | -76.8% | acuan | 484.8 | 894.6 | 0.98 | 2476 | 99.7 | 0.91 | 167.0 | 136.9 |
| B0e Fixed, dua jadwal telat 10 menit | 281.2 ± 7.9 | -47.8% | +124.6% | 715.3 | 781.1 | 0.98 | 2207 | 529.6 | 0.64 | 167.0 | 384.1 |
| A2 Engine, antrean + kedatangan (V1) | 206.0 ± 17.5 | -61.8% | +64.5% | 353.3 | 446.2 | 0.99 | 2423 | 72.5 | 0.97 | 159.0 | 205.8 |
| A3 Engine, V2 (dengan utilisasi) | 203.3 ± 17.4 | -62.3% | +62.4% | 360.5 | 524.1 | 0.99 | 2433 | 62.1 | 0.97 | 159.0 | 196.3 |
| A9 Engine V1, hijau minimum 25 persen | 132.4 ± 11.1 | -75.4% | +5.7% | 220.5 | 297.9 | 1.00 | 2526 | 53.6 | 0.97 | 168.0 | 111.2 |
| A10 Engine V2, hijau minimum 25 persen | 128.1 ± 8.8 | -76.2% | +2.3% (tidak signifikan) | 228.0 | 377.8 | 0.99 | 2528 | 48.5 | 0.97 | 168.0 | 109.0 |


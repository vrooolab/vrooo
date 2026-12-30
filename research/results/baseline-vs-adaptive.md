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

Seed: 10 (1 sampai 10). Tanda ± adalah setengah lebar selang kepercayaan 95 persen antar seed.

## normal

Arus stabil: 500, 400, 300, 200 ekv/jam (Y sekitar 0,78)

Webster: siklus 157 s, hijau 49 / 39 / 29 / 20 s, Y = 0.778.

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0a Fixed, hijau sama rata | 205.9 ± 24.5 | +166.8% | +166.8% | 637.2 | 778.5 | 0.97 | 2117 | 379.4 | 0.58 | 120.0 | 240.6 |
| B0b Fixed, Webster | 77.2 ± 7.1 | acuan | sama | 160.9 | 244.0 | 0.97 | 2302 | 45.2 | 0.95 | 134.0 | 57.1 |
| B0d Fixed, Webster dua jadwal | 77.2 ± 7.1 | sama | acuan | 160.9 | 244.0 | 0.97 | 2302 | 45.2 | 0.95 | 134.0 | 57.1 |
| B0e Fixed, dua jadwal telat 10 menit | 77.2 ± 7.1 | sama | sama | 160.9 | 244.0 | 0.97 | 2302 | 45.2 | 0.95 | 134.0 | 57.1 |
| A1 Engine, hanya antrean | 84.1 ± 4.2 | +9.0% | +9.0% | 180.2 | 259.2 | 0.96 | 2302 | 79.8 | 0.90 | 144.0 | 62.5 |
| A2 Engine, antrean + kedatangan (V1) | 73.8 ± 2.6 | -4.4% (tidak signifikan) | -4.4% (tidak signifikan) | 141.2 | 208.7 | 0.97 | 2307 | 14.0 | 0.99 | 142.5 | 54.6 |
| A3 Engine, V2 (dengan utilisasi) | 73.5 ± 2.7 | -4.8% (tidak signifikan) | -4.8% (tidak signifikan) | 143.8 | 217.8 | 0.97 | 2307 | 24.4 | 0.98 | 143.6 | 54.9 |
| A7 A2 tanpa bobot kelas | 73.3 ± 3.4 | -5.1% (tidak signifikan) | -5.1% (tidak signifikan) | 139.6 | 193.0 | 0.97 | 2307 | 15.2 | 0.99 | 142.0 | 54.5 |
| A8 A2 aturan excessOverMinimum | 80.6 ± 2.0 | +4.4% (tidak signifikan) | +4.4% (tidak signifikan) | 152.5 | 219.2 | 0.98 | 2308 | 15.1 | 0.99 | 144.0 | 60.1 |
| A9 Engine V1, hijau minimum 25 persen | 73.9 ± 2.6 | -4.3% (tidak signifikan) | -4.3% (tidak signifikan) | 141.4 | 208.7 | 0.97 | 2307 | 13.9 | 0.99 | 143.0 | 54.6 |
| A10 Engine V2, hijau minimum 25 persen | 73.8 ± 2.8 | -4.3% (tidak signifikan) | -4.3% (tidak signifikan) | 145.0 | 221.4 | 0.97 | 2306 | 25.1 | 0.98 | 144.8 | 55.1 |

## heavy

Arus stabil dan padat: 12 persen di atas normal (Y sekitar 0,87)

Webster: siklus 180 s, hijau 57 / 46 / 34 / 23 s, Y = 0.871 (Siklus Webster melebihi maxCycleMs dan dibatasi).

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0a Fixed, hijau sama rata | 287.1 ± 24.8 | +135.3% | +135.3% | 881.1 | 1051.9 | 0.97 | 2225 | 542.2 | 0.58 | 137.0 | 400.5 |
| B0b Fixed, Webster | 122.0 ± 19.5 | acuan | sama | 254.0 | 377.4 | 0.99 | 2537 | 98.4 | 0.92 | 154.0 | 107.5 |
| B0d Fixed, Webster dua jadwal | 122.0 ± 19.5 | sama | acuan | 254.0 | 377.4 | 0.99 | 2537 | 98.4 | 0.92 | 154.0 | 107.5 |
| B0e Fixed, dua jadwal telat 10 menit | 122.0 ± 19.5 | sama | sama | 254.0 | 377.4 | 0.99 | 2537 | 98.4 | 0.92 | 154.0 | 107.5 |
| A1 Engine, hanya antrean | 126.1 ± 15.8 | +3.3% (tidak signifikan) | +3.3% (tidak signifikan) | 240.1 | 320.3 | 0.99 | 2547 | 110.2 | 0.91 | 164.9 | 103.9 |
| A2 Engine, antrean + kedatangan (V1) | 118.0 ± 18.1 | -3.3% (tidak signifikan) | -3.3% (tidak signifikan) | 201.1 | 277.6 | 0.99 | 2543 | 15.7 | 1.00 | 164.3 | 99.0 |
| A3 Engine, V2 (dengan utilisasi) | 115.3 ± 17.4 | -5.5% (tidak signifikan) | -5.5% (tidak signifikan) | 204.8 | 295.1 | 0.99 | 2550 | 33.0 | 0.99 | 164.8 | 94.1 |
| A7 A2 tanpa bobot kelas | 117.4 ± 18.1 | -3.8% (tidak signifikan) | -3.8% (tidak signifikan) | 201.2 | 272.6 | 0.99 | 2543 | 16.4 | 1.00 | 163.9 | 98.6 |
| A8 A2 aturan excessOverMinimum | 123.2 ± 18.8 | +1.0% (tidak signifikan) | +1.0% (tidak signifikan) | 206.8 | 280.1 | 0.99 | 2542 | 16.7 | 1.00 | 164.5 | 101.9 |
| A9 Engine V1, hijau minimum 25 persen | 117.9 ± 18.1 | -3.3% (tidak signifikan) | -3.3% (tidak signifikan) | 201.1 | 277.4 | 0.99 | 2543 | 15.6 | 1.00 | 165.1 | 99.0 |
| A10 Engine V2, hijau minimum 25 persen | 115.1 ± 16.4 | -5.7% (tidak signifikan) | -5.7% (tidak signifikan) | 205.1 | 296.7 | 0.99 | 2551 | 33.9 | 0.99 | 166.5 | 93.5 |

## uneven

Satu arah jauh lebih padat: 800, 250, 150, 100 ekv/jam

Webster: siklus 126 s, hijau 65 / 21 / 12 / 8 s, Y = 0.722.

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0a Fixed, hijau sama rata | 478.8 ± 15.4 | +682.0% | +682.0% | 1692.9 | 1876.4 | 0.93 | 1459 | 1087.0 | 0.31 | 97.0 | 705.5 |
| B0b Fixed, Webster | 61.2 ± 9.8 | acuan | sama | 210.3 | 395.1 | 0.93 | 2132 | 156.8 | 0.74 | 115.0 | 44.7 |
| B0d Fixed, Webster dua jadwal | 61.2 ± 9.8 | sama | acuan | 210.3 | 395.1 | 0.93 | 2132 | 156.8 | 0.74 | 115.0 | 44.7 |
| B0e Fixed, dua jadwal telat 10 menit | 61.2 ± 9.8 | sama | sama | 210.3 | 395.1 | 0.93 | 2132 | 156.8 | 0.74 | 115.0 | 44.7 |
| A1 Engine, hanya antrean | 50.4 ± 4.9 | -17.7% | -17.7% | 120.2 | 210.5 | 0.95 | 2147 | 47.0 | 0.93 | 115.0 | 30.7 |
| A2 Engine, antrean + kedatangan (V1) | 66.1 ± 7.7 | +8.0% | +8.0% | 119.2 | 168.6 | 0.98 | 2147 | 12.8 | 0.99 | 115.0 | 38.0 |
| A3 Engine, V2 (dengan utilisasi) | 52.4 ± 5.5 | -14.5% | -14.5% | 112.4 | 188.4 | 0.96 | 2150 | 25.0 | 0.97 | 115.0 | 29.5 |
| A7 A2 tanpa bobot kelas | 65.0 ± 7.1 | +6.2% (tidak signifikan) | +6.2% (tidak signifikan) | 118.1 | 175.1 | 0.98 | 2145 | 11.5 | 0.99 | 115.0 | 37.3 |
| A8 A2 aturan excessOverMinimum | 75.2 ± 5.8 | +22.8% | +22.8% | 128.0 | 181.2 | 0.98 | 2147 | 20.7 | 0.99 | 115.0 | 42.8 |
| A9 Engine V1, hijau minimum 25 persen | 66.1 ± 7.7 | +8.0% | +8.0% | 119.2 | 168.6 | 0.98 | 2147 | 12.8 | 0.99 | 115.0 | 38.0 |
| A10 Engine V2, hijau minimum 25 persen | 52.4 ± 5.4 | -14.4% | -14.4% | 112.6 | 187.8 | 0.97 | 2150 | 24.9 | 0.97 | 115.0 | 29.5 |

## surge

Normal, dengan lonjakan arah N 1,8 kali selama menit ke-20 sampai ke-30

Webster: siklus 180 s, hijau 62 / 43 / 33 / 22 s, Y = 0.815 (Siklus Webster melebihi maxCycleMs dan dibatasi).

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0a Fixed, hijau sama rata | 265.2 ± 20.9 | +110.6% | +104.0% | 1134.4 | 1282.2 | 0.97 | 2118 | 588.2 | 0.48 | 137.0 | 361.3 |
| B0b Fixed, Webster | 125.9 ± 21.7 | acuan | -3.1% (tidak signifikan) | 308.0 | 398.0 | 0.98 | 2431 | 96.7 | 0.91 | 155.0 | 75.0 |
| B0d Fixed, Webster dua jadwal | 130.0 ± 23.6 | +3.2% (tidak signifikan) | acuan | 308.3 | 399.1 | 0.97 | 2424 | 102.4 | 0.91 | 156.0 | 82.2 |
| B0e Fixed, dua jadwal telat 10 menit | 124.3 ± 23.6 | -1.3% (tidak signifikan) | -4.4% (tidak signifikan) | 275.0 | 377.5 | 0.97 | 2433 | 90.9 | 0.92 | 156.0 | 74.0 |
| A1 Engine, hanya antrean | 114.1 ± 15.8 | -9.4% | -12.3% | 238.5 | 329.9 | 0.97 | 2443 | 96.0 | 0.92 | 166.0 | 69.4 |
| A2 Engine, antrean + kedatangan (V1) | 107.4 ± 15.3 | -14.8% | -17.4% | 208.7 | 276.9 | 0.98 | 2439 | 18.1 | 0.99 | 165.1 | 61.6 |
| A3 Engine, V2 (dengan utilisasi) | 104.9 ± 17.0 | -16.7% | -19.4% | 211.6 | 312.3 | 0.98 | 2441 | 36.6 | 0.98 | 165.7 | 61.9 |
| A7 A2 tanpa bobot kelas | 108.4 ± 15.3 | -13.9% | -16.6% | 210.7 | 278.5 | 0.98 | 2436 | 21.0 | 0.99 | 164.5 | 64.8 |
| A8 A2 aturan excessOverMinimum | 115.0 ± 15.2 | -8.7% (tidak signifikan) | -11.6% (tidak signifikan) | 219.3 | 290.4 | 0.98 | 2433 | 24.6 | 0.99 | 165.4 | 68.2 |
| A9 Engine V1, hijau minimum 25 persen | 107.8 ± 15.2 | -14.4% | -17.1% | 209.6 | 280.2 | 0.98 | 2439 | 17.4 | 1.00 | 165.7 | 61.6 |
| A10 Engine V2, hijau minimum 25 persen | 106.1 ± 17.6 | -15.8% | -18.4% | 214.0 | 323.6 | 0.98 | 2440 | 37.9 | 0.98 | 167.1 | 63.1 |

## fluctuating

Tiap arah berosilasi sekitar rata-rata normal (amplitudo 50 persen, periode 6 sampai 10 menit)

Webster: siklus 159 s, hijau 50 / 39 / 30 / 20 s, Y = 0.780.

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0a Fixed, hijau sama rata | 226.1 ± 19.3 | +142.4% | +140.3% | 768.2 | 909.0 | 0.97 | 2108 | 470.3 | 0.53 | 122.0 | 254.4 |
| B0b Fixed, Webster | 93.3 ± 6.3 | acuan | -0.9% (tidak signifikan) | 197.3 | 311.2 | 0.97 | 2290 | 53.8 | 0.95 | 136.0 | 78.4 |
| B0d Fixed, Webster dua jadwal | 94.1 ± 7.0 | +0.9% (tidak signifikan) | acuan | 200.7 | 313.7 | 0.97 | 2292 | 56.8 | 0.95 | 136.0 | 77.2 |
| B0e Fixed, dua jadwal telat 10 menit | 94.5 ± 7.0 | +1.3% (tidak signifikan) | +0.4% (tidak signifikan) | 202.3 | 318.0 | 0.97 | 2292 | 58.3 | 0.95 | 136.0 | 77.4 |
| A1 Engine, hanya antrean | 94.9 ± 4.7 | +1.8% (tidak signifikan) | +0.9% (tidak signifikan) | 195.0 | 279.9 | 0.97 | 2304 | 80.2 | 0.92 | 146.0 | 65.1 |
| A2 Engine, antrean + kedatangan (V1) | 89.4 ± 6.1 | -4.2% (tidak signifikan) | -5.0% (tidak signifikan) | 164.9 | 227.8 | 0.98 | 2303 | 11.1 | 1.00 | 145.9 | 65.0 |
| A3 Engine, V2 (dengan utilisasi) | 88.1 ± 6.1 | -5.5% (tidak signifikan) | -6.4% (tidak signifikan) | 166.6 | 238.4 | 0.98 | 2303 | 23.2 | 0.99 | 146.0 | 64.0 |
| A7 A2 tanpa bobot kelas | 90.1 ± 5.7 | -3.4% (tidak signifikan) | -4.3% (tidak signifikan) | 166.2 | 232.5 | 0.98 | 2300 | 14.8 | 1.00 | 146.0 | 66.9 |
| A8 A2 aturan excessOverMinimum | 94.6 ± 6.8 | +1.5% (tidak signifikan) | +0.5% (tidak signifikan) | 173.2 | 236.3 | 0.98 | 2300 | 12.1 | 1.00 | 146.0 | 67.8 |
| A9 Engine V1, hijau minimum 25 persen | 90.8 ± 6.2 | -2.6% (tidak signifikan) | -3.5% (tidak signifikan) | 167.1 | 231.2 | 0.98 | 2302 | 11.7 | 1.00 | 147.4 | 65.6 |
| A10 Engine V2, hijau minimum 25 persen | 90.1 ± 6.2 | -3.4% (tidak signifikan) | -4.3% (tidak signifikan) | 170.2 | 240.7 | 0.98 | 2302 | 23.2 | 0.99 | 148.0 | 65.5 |

## shift

Dominasi berpindah: N/S padat pada setengah jam pertama, E/W padat pada setengah jam kedua

Webster: siklus 180 s, hijau 44 / 36 / 39 / 41 s, Y = 0.861 (Siklus Webster melebihi maxCycleMs dan dibatasi).

| Kontroler | Tunggu rata-rata (s) | vs B0b | vs B0d | P95 (s) | Maks (s) | Henti/kend | Lewat/jam | Selisih tunggu antar arah (s) | Jain | Merah maks (s) | Belum terlayani |
|---|---|---|---|---|---|---|---|---|---|---|---|
| B0a Fixed, hijau sama rata | 540.3 ± 27.6 | +1.3% (tidak signifikan) | +351.2% | 1212.1 | 1409.3 | 0.98 | 2125 | 571.2 | 0.85 | 137.0 | 500.6 |
| B0b Fixed, Webster | 533.5 ± 32.6 | acuan | +345.5% | 1122.6 | 1339.1 | 0.98 | 2161 | 489.8 | 0.87 | 141.0 | 466.4 |
| B0d Fixed, Webster dua jadwal | 119.7 ± 16.5 | -77.6% | acuan | 387.2 | 881.0 | 0.98 | 2494 | 89.8 | 0.92 | 167.0 | 126.2 |
| B0e Fixed, dua jadwal telat 10 menit | 283.5 ± 8.9 | -46.9% | +136.8% | 735.6 | 786.6 | 0.98 | 2207 | 561.3 | 0.62 | 167.0 | 389.0 |
| A1 Engine, hanya antrean | 207.9 ± 26.9 | -61.0% | +73.6% | 357.0 | 423.3 | 0.99 | 2415 | 125.4 | 0.95 | 159.0 | 219.3 |
| A2 Engine, antrean + kedatangan (V1) | 200.0 ± 26.4 | -62.5% | +67.0% | 329.2 | 414.4 | 0.99 | 2430 | 65.9 | 0.98 | 159.0 | 205.6 |
| A3 Engine, V2 (dengan utilisasi) | 200.1 ± 27.2 | -62.5% | +67.1% | 337.2 | 497.8 | 0.99 | 2435 | 52.9 | 0.98 | 159.0 | 200.6 |
| A7 A2 tanpa bobot kelas | 199.2 ± 27.6 | -62.7% | +66.3% | 331.1 | 425.5 | 0.99 | 2430 | 66.2 | 0.98 | 159.0 | 205.4 |
| A8 A2 aturan excessOverMinimum | 204.8 ± 27.8 | -61.6% | +71.0% | 347.4 | 418.6 | 0.99 | 2419 | 86.2 | 0.97 | 159.0 | 215.9 |
| A9 Engine V1, hijau minimum 25 persen | 128.4 ± 16.1 | -75.9% | +7.2% (tidak signifikan) | 209.6 | 285.4 | 1.00 | 2539 | 47.4 | 0.98 | 168.0 | 106.5 |
| A10 Engine V2, hijau minimum 25 persen | 125.1 ± 15.4 | -76.6% | +4.5% (tidak signifikan) | 220.8 | 380.4 | 0.99 | 2541 | 39.6 | 0.98 | 168.0 | 104.9 |


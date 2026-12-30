# @vrooo/simulator

Simulator headless VROOO. Menjalankan engine ([`../engine/ts`](../engine/ts/README.md)) di dalam model lalu lintas dan membandingkannya dengan baseline fixed-time. Tidak ada tampilan di sini: renderer 2D dan 3D ada di [`../web`](../web/README.md) dan memakai simulation core yang sama.

`src/live.ts` berisi `LiveSimulation`, simulasi yang dapat dilangkahkan sedikit demi sedikit. Runner headless (`runSimulation`) serta tampilan 2D dan 3D di [`../web`](../web/README.md) memakai kelas yang sama. Hasil keduanya identik (diverifikasi pada 12 simulasi sebelum dan sesudah refactor, dan oleh tes).

## Menjalankan

Butuh Node 24 atau lebih baru dan `npm install` di `engine/ts` (typecheck memakai TypeScript dari sana). Simulator sendiri tanpa dependensi.

```bash
cd simulator
npm test                                   # 38 tes
npm run typecheck
node scripts/run-experiment.ts --seeds=10  # semua skenario dan kontroler
node scripts/run-experiment.ts --seeds=5 --scenarios=surge,shift --specs=B0b,A2
```

Hasil eksperimen ditulis ke [`../research/results`](../research/results/).

## Alur satu simulasi

```
demand (dibangkitkan di muka dari seed)
   -> model antrean tiap kelompok (GroupSim)
   -> Perception emulator -> Observation (1 Hz)
   -> Controller (fixed atau engine) -> Plan
   -> Safety (invarian PL-01..09, hanya untuk rencana engine) -> SignalExecutor
   -> jendela layanan tiap kelompok -> model antrean
```

| Berkas | Isi |
|---|---|
| `src/demand.ts` | Pembangkit kendaraan (Poisson tak homogen, thinning), bobot ekv sebenarnya |
| `src/traffic.ts` | Model antrean: pelepasan menurut headway per kendaraan dan start-up lost time |
| `src/signal.ts` | `SignalExecutor`: menjalankan rencana per siklus, jendela layanan, `Signal` |
| `src/perception.ts` | Emulator persepsi dengan derau yang dapat diatur (miss, salah kelas, dropout) |
| `src/controllers.ts` | `FixedController`, `ScheduledController` (jadwal menurut jam), dan `EngineController` |
| `src/webster.ts` | Baseline Webster (ODV bagian 15) dan pembagian sama rata |
| `src/setup.ts` | Menyusun baseline dan Config engine per skenario, serta `RECOMMENDED`, yaitu parameter engine yang disarankan |
| `src/scenarios.ts` | Enam skenario dan parameter lalu lintas bawaan |
| `src/live.ts` | `LiveSimulation`: loop simulasi yang dapat dilangkahkan |
| `src/sim.ts` | `runSimulation`: menjalankan `LiveSimulation` sampai selesai |
| `src/metrics.ts` | Metrik efisiensi dan fairness (EV-01 sampai EV-15) |
| `src/experiment.ts` | Runner eksperimen, statistik antar seed, perbandingan berpasangan, laporan |

## Sifat yang dijaga

- **Deterministik.** Hasil hanya bergantung pada (skenario, parameter, setup, kontroler, seed, persepsi).
- **Common random numbers.** Kendaraan, waktu tibanya, dan headway pelepasannya dibangkitkan sebelum simulasi dari seed, jadi semua kontroler menghadapi lalu lintas yang sama persis.
- **Kekekalan kendaraan.** Dilepas + belum terlayani = dibangkitkan (diuji).
- **Perbandingan berpasangan.** Selisih terhadap B0b dan B0d dihitung per seed, lalu diberi selang kepercayaan 95 persen.

## Asumsi dan batas model

- Tiap kelompok adalah satu antrean dengan satu lajur ekuivalen. Engine saat ini juga belum memakai `lanes` pada kebutuhan hijau (satu `h` global), jadi persimpangan multi-lajur belum didukung dengan benar.
- Tanpa car-following, belok, pejalan kaki, atau gangguan. Motor yang menyelip dan berkelompok di depan antrean tidak dimodelkan, hanya headway pelepasannya.
- Perception emulator menguji ketahanan engine terhadap derau, **bukan** rantai kamera dan YOLO yang sebenarnya. Itu perlu divalidasi pada video (tahap 3).
- Bobot ekv, headway, dan start-up lost time adalah asumsi, belum dikalibrasi ke lokasi nyata.
- Hybrid dan gap-out belum ada di engine, jadi tidak ada di eksperimen.
- Waktu observasi digeser 1000 ms terhadap waktu simulasi agar `arrivals.fromMs` tidak negatif (SR-11).

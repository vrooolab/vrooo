# 9. Pilihan simulasi di dalam kode

Bagian ini menjelaskan **apa yang berbeda di kode** ketika pilihan di tampilan 2D (atau runner eksperimen) diubah: skenario, kontroler adaptif, persepsi, dan seed. Untuk arti masing-masing pilihan dari sisi lalu lintas, lihat [05](05-reading-the-2d-simulator.md) dan [06](06-experiments-and-results.md).

Rujukan baris memakai format GitHub (`#L47`) dan mengacu pada kode per commit panduan ini. Bila kode berubah, nomor baris bisa bergeser.

## 9.1 Dari pilihan sampai simulasi

Tampilan 2D dan runner eksperimen memakai jalur yang sama. Di tampilan, semuanya disusun oleh `makeSide` di [`web/2d/src/main.ts`](../../web/2d/src/main.ts#L115):

```ts
const scenario = { ...SCENARIOS.find((s) => s.name === el.scenario.value)!, warmupMs: 0 };   // pilihan Skenario
const setup = buildSetup(scenario, { traffic: DEFAULT_TRAFFIC, ...spec.setupOptions });   // pilihan Kiri/Kanan
const sim = new LiveSimulation({
  scenario, traffic: DEFAULT_TRAFFIC, setup,
  controller: makeController(spec, setup),                                               // pilihan Kiri/Kanan
  seed: Number(el.seed.value) || 1,                                                       // pilihan Seed
  perception: el.perception.value === "noisy" ? NOISY : PERFECT_PERCEPTION,               // pilihan Persepsi
});
```

| Pilihan | Diubah menjadi | Memengaruhi |
|---|---|---|
| **Skenario** | Objek `Scenario` (fungsi laju arus) | Kendaraan yang dibangkitkan **dan** rencana Webster (siklus serta hijau baseline) |
| **Kiri / Kanan** | `ControllerSpec` (`kind` dan `setupOptions`) | Jenis kontroler, dan isi `Config` yang dibaca engine |
| **Persepsi** | `PerceptionOptions` | Apa yang **dilihat** engine. Lalu lintas sebenarnya tidak berubah |
| **Seed** | Bilangan untuk pembangkit acak | Kendaraan acak (waktu tiba, kelas, headway) dan derau persepsi |

Runner eksperimen menjalankan susunan yang sama lewat `runExperiment` di [`simulator/src/experiment.ts`](../../simulator/src/experiment.ts), dengan dua perbedaan: pemanasan 5 menit tidak dinolkan, dan persepsi bawaannya sempurna.

## 9.2 Skenario

### Bentuk datanya

Sebuah skenario adalah objek `Scenario` ([`simulator/src/types.ts`](../../simulator/src/types.ts)). Isinya yang paling penting adalah **fungsi laju**:

```ts
rateEkvPerHour: (groupId: string, tMs: number) => number   // laju arus arah groupId pada waktu t, dalam ekv/jam
```

Keenam skenario didefinisikan di [`simulator/src/scenarios.ts`](../../simulator/src/scenarios.ts#L47) lewat fungsi pembantu `scenario(nama, deskripsi, fungsiLaju)`. Fungsi pembantu itu juga menghitung **rata-rata laju** tiap arah (`meanEkvPerHour`) dengan mencuplik fungsi laju tiap detik selama satu jam ([baris 31](../../simulator/src/scenarios.ts#L31)).

| Skenario | Fungsi laju di kode | Bergantung waktu? |
|---|---|---|
| `normal` | `constant([500, 400, 300, 200])` | Tidak |
| `heavy` | `constant(BASE.map((x) => x * 1.12))` | Tidak |
| `uneven` | `constant([800, 250, 150, 100])` | Tidak |
| `surge` | `BASE`, tetapi arah `N` dikali 1,8 bila `1.200.000 ≤ t < 1.800.000` ms (menit 20 sampai 30) | Ya, satu langkah naik lalu turun |
| `fluctuating` | `BASE[i] × (1 + 0,5 × sin(2πt / periode + fase))`, periode 420, 540, 360, 600 s dan fase 0; 1,7; 3,4; 5,1 per arah | Ya, berosilasi |
| `shift` | `[700, 600, 150, 100]` bila `t < 1.800.000` ms, selain itu `[150, 100, 600, 700]` | Ya, satu perpindahan |

`BASE = [500, 400, 300, 200]` untuk urutan arah `N, S, E, W`.

### Dua tempat skenario dipakai

**1. Membangkitkan kendaraan.** `generateVehicles` di [`simulator/src/demand.ts`](../../simulator/src/demand.ts#L31) memakai fungsi laju untuk *thinning*:
- mencari laju maksimum skenario tiap arah ([baris 41](../../simulator/src/demand.ts#L41)),
- membangkitkan kandidat kedatangan dengan laju maksimum itu,
- menerima tiap kandidat dengan peluang `laju(t) / laju maksimum` ([baris 51](../../simulator/src/demand.ts#L51)).

Akibatnya pada `surge`, kandidat yang jatuh di menit 20 sampai 30 untuk arah `N` lebih sering diterima. Pada skenario konstan, semua kandidat diterima dengan peluang yang sama.

**2. Menyusun rencana Webster.** `buildSetup` di [`simulator/src/setup.ts`](../../simulator/src/setup.ts#L58) mengirim `meanEkvPerHour` ke `websterPlan`. Jadi skenario juga menentukan **siklus** dan **hijau baseline** yang dipakai oleh `B0b`, oleh `B0a` (siklus yang sama), dan oleh engine (sebagai `baseGreenMs` dan rencana fallback). Inilah sebabnya siklus berbeda per skenario: 157 s pada `normal`, 126 s pada `uneven`, 180 s (dibatasi) pada `heavy`, `surge`, dan `shift`.

Catatan: Webster hanya melihat **rata-rata**. Pada `shift`, rata-rata dua setengah jam membuat rencana Webster tidak cocok dengan setengah jam mana pun. Pada skenario konstan, rata-rata sama dengan laju sebenarnya.

## 9.3 Kontroler adaptif (A1, A2, A3, A7 sampai A10)

### Definisinya hanya beberapa baris

Semua kontroler didefinisikan sebagai data di `DEFAULT_SPECS`, [`simulator/src/experiment.ts`](../../simulator/src/experiment.ts#L24):

```ts
{ id: "A1", kind: "engine", setupOptions: { demandModel: "queueOnly" } },
{ id: "A2", kind: "engine", setupOptions: { demandModel: "queueArrivalV1" } },
{ id: "A3", kind: "engine", setupOptions: { demandModel: "queueArrivalV2", rhoMax: 0.9 } },
{ id: "A7", kind: "engine", setupOptions: { uniformWeights: true } },
{ id: "A8", kind: "engine", setupOptions: { allocationRule: "excessOverMinimum" } },
{ id: "A9", kind: "engine", setupOptions: { fairness: RECOMMENDED.fairness } },
{ id: "A10", kind: "engine", setupOptions: RECOMMENDED },
```

`RECOMMENDED` di `setup.ts` berisi model `queueArrivalV2`, `rhoMax` 0,9, dan `minGreenFraction` 0,25. Halaman 3D memakai nilai yang sama.

Ketujuh varian memakai **kode engine yang sama**. Yang berbeda hanyalah `setupOptions`, yang oleh `buildSetup` diterjemahkan menjadi isi `Config`. Engine lalu bercabang menurut isi `Config` itu.

`makeController` ([baris 93](../../simulator/src/experiment.ts#L93)) membuat `EngineController` untuk semua varian `kind: "engine"`. `EngineController` memanggil `step()` engine tiap detik ([`controllers.ts`, baris 102](../../simulator/src/controllers.ts#L102)).

### Dari `setupOptions` ke `Config`

Di [`simulator/src/setup.ts`](../../simulator/src/setup.ts):

| Opsi | Baris | Menjadi di `Config` | Nilai bila tidak diisi |
|---|---|---|---|
| `demandModel` | [101](../../simulator/src/setup.ts#L101) | `demand.model` | `"queueArrivalV1"` |
| `rhoMax` | [102](../../simulator/src/setup.ts#L102) | `demand.rhoMax` | tidak ada |
| `allocationRule` | [103](../../simulator/src/setup.ts#L103) | `demand.allocationRule` | `"proportionalToNeed"` |
| `fairness` | [108](../../simulator/src/setup.ts#L108) | `fairness` | `κ` 1,5 dan `minGreenFraction` 0,5 |
| `uniformWeights` | [76](../../simulator/src/setup.ts#L76) | `classes[].weight` semuanya 1 | bobot sebenarnya (motor 0,3, mobil 1, berat 1,3) |

Karena nilai bawaannya, **A7 dan A8 sama dengan A2** kecuali pada satu hal yang mereka ubah.

### Tabel perbedaan

| Varian | `Config` yang berbeda dari A2 | Kode engine yang bercabang |
|---|---|---|
| **A2** | (acuan) `model = queueArrivalV1`, `allocationRule = proportionalToNeed`, bobot sebenarnya | |
| **A1** | `model = queueOnly` | `requiredGreenMs`: kedatangan `λ̂` diabaikan, kebutuhan hanya dari antrean ([`demand.ts`, baris 50](../../engine/ts/src/demand.ts#L50)) |
| **A3** | `model = queueArrivalV2`, `rhoMax = 0,9` | `requiredGreenMs`: kebutuhan dibagi `(1 − ρ)`, dan bila `ρ ≥ 0,9` langsung memakai hijau maksimum ([baris 55 sampai 61](../../engine/ts/src/demand.ts#L55)) |
| **A7** | semua `classes[].weight = 1` | `toEkv`: motor, mobil, dan kendaraan berat dihitung sama berat ([`demand.ts`, baris 5](../../engine/ts/src/demand.ts#L5)) |
| **A8** | `allocationRule = excessOverMinimum` | `allocateGreens`: memakai `allocateExcess` alih-alih `solveProportional` ([`allocate.ts`, baris 155 sampai 163](../../engine/ts/src/allocate.ts#L155)) |

Rumus tiap cabang ada di [04](04-formulas.md): R6 dan R7 (A1, A2, A3), R1 (bobot, A7), R10 dan R11 (alokasi, A2 dan A8).

### Contoh perbedaan angka

Untuk satu fase dengan antrean 10 ekv, `λ̂` = 0,2 ekv/s, waktu menuju hijau 30 s, `h` = 2 s, `L_start` = 2 s **(dari kode)**:

| Varian | Kebutuhan hijau |
|---|---|
| A1 | 2 + 2×10 = **22 s** |
| A2, A7, A8, A9 | 2 + 2×(10 + 0,2×30) = **34 s** |
| A3, A10 | 2 + 2×16 / (1 − 0,4) = **55,3 s** |

Lalu untuk kebutuhan empat fase 33; 19,4; 7,8; 5,2 s dengan anggaran 100 s, A2 membagi **45, 32, 13, 10** sedangkan A8 membagi **45, 35, 10, 10**.

### Yang **tidak** berbeda antar varian

- **Siklus dan hijau baseline.** `buildSetup` menghitung Webster dari skenario dan parameter lalu lintas saja, jadi semua varian (termasuk B0a dan B0b) memakai siklus yang sama.
- **Hijau minimum, ambang kepadatan, kualitas data.** Semua varian memakai nilai bawaan yang sama. Batas keadilan juga sama, kecuali pada A9 dan A10 ([baris 108](../../simulator/src/setup.ts#L108) untuk keadilan).
- **Lalu lintas.** Ditentukan oleh skenario dan seed, bukan oleh kontroler.

### Sisi kiri (B0a dan B0b) sebagai perbandingan

`makeController` membuat `FixedController` dengan hijau tetap: `setup.equalGreensMs` untuk `B0a`, `setup.websterGreensMs` untuk `B0b` ([`experiment.ts`, baris 94 sampai 95](../../simulator/src/experiment.ts#L94)). `FixedController.onTick` ([`controllers.ts`, baris 73](../../simulator/src/controllers.ts#L73)) hanya memakai `observation.timeMs` sebagai stempel waktu rencana. Isi antrean dan kedatangan tidak dibaca, dan engine tidak dipanggil.

`B0d` dan `B0e` memakai `ScheduledController` dengan `setup.scheduleGreensMs`: satu rencana Webster untuk tiap setengah jam, pada siklus yang sama. Yang dibaca hanya jamnya. `lagMs` menunda pergantian jadwal, 10 menit pada `B0e`.

## 9.4 Persepsi

### Dua nilai `PerceptionOptions`

```ts
// simulator/src/perception.ts, baris 22
PERFECT_PERCEPTION = { missProb: 0, classConfusion: [], groupDropoutProb: 0, queueDetectAfterMs: 2000 }

// web/2d/src/main.ts, baris 18
NOISY = { ...PERFECT_PERCEPTION, missProb: 0.15,
          classConfusion: [{ from: "heavy", to: "car", prob: 0.3 }],
          groupDropoutProb: 0.02 }
```

### Cara `PerceptionEmulator` memakainya

Setiap detik, `observe` di [`simulator/src/perception.ts`](../../simulator/src/perception.ts) mengubah keadaan sebenarnya menjadi `Observation`:

| Parameter | Baris | Yang terjadi | Bila `NOISY` |
|---|---|---|---|
| `queueDetectAfterMs` | [74](../../simulator/src/perception.ts#L74) | Hanya kendaraan yang sudah menunggu sedikitnya 2 s dihitung sebagai antrean | Sama |
| `missProb` | [58](../../simulator/src/perception.ts#L58) | Setiap kendaraan (di antrean dan di kedatangan) dilewati dengan peluang ini, **diundi ulang tiap detik** | 15 persen tidak terhitung |
| `classConfusion` | [48](../../simulator/src/perception.ts#L48) | Kelas kendaraan diganti dengan peluang tertentu | 30 persen kendaraan berat terbaca sebagai mobil (ekv 1,3 menjadi 1) |
| `groupDropoutProb` | [77](../../simulator/src/perception.ts#L77) | Seluruh arah melapor `valid: false` pada detik itu | 2 persen per arah per detik |

### Dampaknya di engine

- **Kendaraan terlewat dan salah kelas** membuat antrean dan kedatangan yang dilihat engine **lebih kecil** dari kenyataan, sehingga kebutuhan hijau lebih kecil.
- **`valid: false`** membuat kelompok itu tidak valid di `ingest` ([`engine/ts/src/state.ts`, baris 74 sampai 78](../../engine/ts/src/state.ts#L74)). Fallback lalu aktif, dan siklus berikutnya memakai rencana baseline ([`step.ts`, baris 161](../../engine/ts/src/step.ts#L161)) sampai data valid terus-menerus selama 10 s.
- Derau yang berubah tiap detik juga bisa memicu pemeriksaan **lonjakan** (selisih antrean lebih dari 25 ekv), dengan akibat yang sama.

### Mengapa hanya sisi kanan terpengaruh

Kedua sisi memang membuat observasi berderau, tetapi `FixedController` mengabaikannya. Lalu lintas sebenarnya (kendaraan dan pelepasannya) tidak pernah diubah oleh persepsi: persepsi hanya mengubah apa yang dilaporkan ke engine.

### Pada eksperimen

`runExperiment` menerima opsi `perception`, tetapi [`run-experiment.ts`](../../simulator/scripts/run-experiment.ts#L37) tidak mengisinya, jadi seluruh laporan memakai persepsi sempurna.

## 9.5 Seed

### Di mana seed dipakai

Seed dipakai di dua tempat, masing-masing dengan aliran acak sendiri yang diturunkan lewat `hashSeed`:

| Pemakai | Baris | Aliran acak | Yang diundi |
|---|---|---|---|
| `generateVehicles` | [`demand.ts`, baris 36](../../simulator/src/demand.ts#L36) | `hashSeed(seed, nomorArah, 7919)`, **satu aliran per arah** | Selang antar kedatangan ([baris 49](../../simulator/src/demand.ts#L49)), diterima atau tidaknya kandidat ([baris 51](../../simulator/src/demand.ts#L51)), kelas kendaraan ([baris 53](../../simulator/src/demand.ts#L53)), headway pelepasan tiap kendaraan ([baris 61](../../simulator/src/demand.ts#L61)) |
| `PerceptionEmulator` | [`live.ts`, baris 75](../../simulator/src/live.ts#L75) | `hashSeed(seed, 424242)` | Kendaraan terlewat, salah kelas, arah tidak valid |

Pembangkit acaknya adalah `mulberry32` di [`simulator/src/rng.ts`](../../simulator/src/rng.ts): deterministik, jadi seed yang sama selalu memberi urutan bilangan yang sama.

### Mengapa kendaraan dibangkitkan di muka

Semua kendaraan dibuat **sebelum** simulasi berjalan, hanya dari skenario, parameter lalu lintas, dan seed. Kontroler tidak bisa memengaruhi kendaraan mana yang datang atau berapa headway-nya. Karena itu dua sisi dengan seed yang sama menghadapi lalu lintas yang **identik**, dan selisih hasil murni berasal dari keputusan lampu (*common random numbers*).

Aliran terpisah per arah juga berarti mengubah laju satu arah tidak mengacak ulang kendaraan arah lain.

### Dari mana seed datang

| Tempat | Kode |
|---|---|
| Tampilan 2D | Kotak Seed, `Number(el.seed.value) \|\| 1` ([`main.ts`, baris 122](../../web/2d/src/main.ts#L122)) |
| Eksperimen | N seed mulai dari `--first-seed` (bawaan 1), `Array.from({ length: seedCount }, (_, i) => firstSeed + i)` ([`run-experiment.ts`, baris 33](../../simulator/scripts/run-experiment.ts#L33)) |

### Yang tidak diubah seed

Fungsi laju skenario, `Config`, siklus dan hijau Webster, serta logika engine. Seed hanya mengganti **realisasi acak** dari pola arus yang sama.

## 9.6 Ringkasan cepat: "saya mengubah X, kode mana yang berubah?"

| Mengubah | Yang berubah di kode |
|---|---|
| Skenario | Fungsi `rateEkvPerHour` → kendaraan dari `generateVehicles`, dan `meanEkvPerHour` → `websterPlan` (siklus, hijau baseline) |
| A1 | `Config.demand.model = "queueOnly"` → cabang di `requiredGreenMs` |
| A2 | Nilai bawaan semua opsi |
| A3 | `Config.demand.model = "queueArrivalV2"`, `rhoMax = 0,9` → cabang V2 di `requiredGreenMs` |
| A7 | `Config.classes[].weight = 1` → `toEkv` |
| A8 | `Config.demand.allocationRule = "excessOverMinimum"` → `allocateExcess` di `allocateGreens` |
| A9 | `Config.fairness.minGreenFraction = 0,25` → batas bawah hijau di `bounds.ts` |
| A10 | Gabungan A3 dan A9 |
| Persepsi berderau | `PerceptionOptions` → isi `Observation` yang diterima engine, termasuk `valid: false` yang memicu fallback |
| Seed | Aliran acak `generateVehicles` (kendaraan) dan `PerceptionEmulator` (derau) |

Cara menambah skenario atau varian kontroler baru ada di [06, bagian 6.7](06-experiments-and-results.md) dan [07, bagian 7.8](07-code-map-and-contract.md).

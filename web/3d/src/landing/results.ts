/** Lampu adaptif (A2) terhadap lampu tetap Webster (B0b), 10 seed. Tes mencocokkannya dengan research/results. */
export interface ScenarioResult {
  id: string;
  title: string;
  detail: string;
  fixedS: number;
  adaptiveS: number;
  /** Perubahan rata-rata tunggu dalam persen. Negatif berarti lebih singkat. */
  changePct: number;
  significant: boolean;
}

export const RESULTS: ScenarioResult[] = [
  { id: "shift", title: "Arus berpindah arah", detail: "Utara dan selatan padat setengah jam, lalu giliran timur dan barat.", fixedS: 533.5, adaptiveS: 200.0, changePct: -62.5, significant: true },
  { id: "surge", title: "Lonjakan dari utara", detail: "Arus utara naik 1,8 kali selama sepuluh menit.", fixedS: 125.9, adaptiveS: 107.4, changePct: -14.8, significant: true },
  { id: "normal", title: "Arus stabil", detail: "Tiap arah punya arus sendiri yang tidak berubah.", fixedS: 77.2, adaptiveS: 73.8, changePct: -4.4, significant: false },
  { id: "fluctuating", title: "Naik turun", detail: "Tiap arah bergelombang di sekitar rata-ratanya.", fixedS: 93.3, adaptiveS: 89.4, changePct: -4.2, significant: false },
  { id: "heavy", title: "Padat", detail: "Stabil, tetapi 12 persen lebih ramai.", fixedS: 122.0, adaptiveS: 118.0, changePct: -3.3, significant: false },
  { id: "uneven", title: "Satu arah dominan", detail: "Satu arah jauh lebih ramai sepanjang waktu.", fixedS: 61.2, adaptiveS: 66.1, changePct: 8.0, significant: true },
];

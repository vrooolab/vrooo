/**
 * Lampu adaptif (A10) terhadap lampu tetap Webster (B0b), 20 seed dari research/results/confirmation.json.
 * Seed itu tidak dipakai saat memilih konfigurasinya. Tes mencocokkan angkanya.
 */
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
  { id: "shift", title: "Arus berpindah arah", detail: "Utara dan selatan padat setengah jam, lalu giliran timur dan barat.", fixedS: 538.9, adaptiveS: 128.1, changePct: -76.2, significant: true },
  { id: "surge", title: "Lonjakan dari utara", detail: "Arus utara naik 1,8 kali selama sepuluh menit.", fixedS: 123.1, adaptiveS: 107.7, changePct: -12.5, significant: true },
  { id: "normal", title: "Arus stabil", detail: "Tiap arah punya arus sendiri yang tidak berubah.", fixedS: 80.7, adaptiveS: 77.5, changePct: -3.9, significant: false },
  { id: "fluctuating", title: "Naik turun", detail: "Tiap arah bergelombang di sekitar rata-ratanya.", fixedS: 98.0, adaptiveS: 90.8, changePct: -7.3, significant: true },
  { id: "heavy", title: "Padat", detail: "Stabil, tetapi 12 persen lebih ramai.", fixedS: 129.7, adaptiveS: 124.6, changePct: -3.9, significant: true },
  { id: "uneven", title: "Satu arah dominan", detail: "Satu arah jauh lebih ramai sepanjang waktu.", fixedS: 60.8, adaptiveS: 55.3, changePct: -9.0, significant: true },
];

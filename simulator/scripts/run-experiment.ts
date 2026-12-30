// Eksperimen: baseline fixed-time (sama rata, Webster, dan Webster berjadwal) melawan engine adaptif (ablation ODV 9.4).
//
// Pemakaian (dari simulator):
//   node scripts/run-experiment.ts [--seeds=10] [--first-seed=1] [--scenarios=normal,surge] [--specs=B0b,A2] [--name=baseline-vs-adaptive]
//
// Hasil ditulis ke research/results/<name>.json dan <name>.md.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_SPECS, renderReport, runExperiment } from "../src/experiment.ts";
import { DEFAULT_TRAFFIC, SCENARIOS } from "../src/scenarios.ts";

function arg(name: string, fallback: string): string {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit === undefined ? fallback : hit.slice(name.length + 3);
}

const seedCount = Number(arg("seeds", "10"));
const firstSeed = Number(arg("first-seed", "1"));
const scenarioNames = arg("scenarios", SCENARIOS.map((s) => s.name).join(",")).split(",");
const specIds = arg("specs", DEFAULT_SPECS.map((s) => s.id).join(",")).split(",");
const name = arg("name", "baseline-vs-adaptive");

const scenarios = scenarioNames.map((n) => {
  const s = SCENARIOS.find((x) => x.name === n);
  if (s === undefined) throw new Error(`Skenario tidak dikenal: ${n}`);
  return s;
});
const specs = specIds.map((id) => {
  const s = DEFAULT_SPECS.find((x) => x.id === id);
  if (s === undefined) throw new Error(`Spesifikasi tidak dikenal: ${id}`);
  return s;
});
const seeds = Array.from({ length: seedCount }, (_, i) => firstSeed + i);

const started = Date.now();
console.log(`Menjalankan ${scenarios.length} skenario x ${specs.length} kontroler x ${seeds.length} seed = ${scenarios.length * specs.length * seeds.length} simulasi`);
const result = runExperiment({ scenarios, specs, seeds, traffic: DEFAULT_TRAFFIC });
console.log(`Selesai dalam ${((Date.now() - started) / 1000).toFixed(0)} s`);

const intro = [
  "Hasil simulasi, **bukan bukti kinerja di dunia nyata**. Semua angka bergantung pada asumsi simulator buatan sendiri:",
  "",
  "- Model antrean dengan pelepasan menurut headway per kendaraan (bukan car-following). Tiap arah satu antrean dengan satu lajur ekuivalen, tanpa belok dan tanpa pejalan kaki.",
  "- Kedatangan acak (Poisson tak homogen). Kendaraan, waktu tibanya, dan headway pelepasannya identik untuk semua kontroler pada seed yang sama.",
  "- Kelas kendaraan sebenarnya: motor (headway 0,6 s), mobil (2,0 s), kendaraan berat (2,6 s). Bobot ekv yang diyakini engine sama dengan nilai sebenarnya, kecuali pada ablation A7 (semua bobot 1).",
  "- Persepsi sempurna: engine melihat jumlah antrean dan kedatangan yang sebenarnya, tanpa derau, tanpa kegagalan deteksi.",
  "- B0b (Webster) mengetahui arus rata-rata skenario dengan tepat, jadi ia pembanding yang kuat. Semua kontroler memakai siklus yang sama.",
  "- B0d memakai dua rencana Webster, satu per setengah jam, dan mengetahui arus rata-rata tiap setengah jam dengan tepat. B0e memakai jadwal yang sama tetapi berganti 10 menit terlambat. Pada arus yang rata-ratanya sama di kedua paruh, keduanya sama dengan B0b.",
  "- Batas fairness engine: hijau fase tidak boleh di bawah 50 persen baseline Webster (25 persen pada A9 dan A10) dan tidak di bawah 8 detik.",
  "- Waktu tunggu dihitung dari tiba di ekor antrean sampai dilepas, hanya untuk kendaraan yang tiba setelah pemanasan 5 menit. Simulasi 1 jam.",
  "- Kolom \"Belum terlayani\" adalah kendaraan yang masih menunggu saat simulasi berakhir. Mereka tidak masuk rata-rata tunggu, jadi kontroler yang menumpuk antrean bisa tampak lebih baik daripada kenyataannya.",
];

const dir = fileURLToPath(new URL("../../research/results/", import.meta.url));
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}${name}.json`, JSON.stringify(result, null, 2) + "\n", "utf8");
const md = renderReport("Baseline fixed-time melawan engine adaptif", intro, result, scenarios);
writeFileSync(`${dir}${name}.md`, md + "\n", "utf8");
console.log(`Ditulis: ${dir}${name}.json dan .md`);
console.log("");
console.log(md);

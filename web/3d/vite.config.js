import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig({
  // Path relatif, supaya hasil build bisa ditaruh di subfolder mana pun.
  base: "./",
  appType: "mpa",
  // engine/ dan simulator/ diimpor langsung dari luar folder ini.
  server: { host: "127.0.0.1", port: 5174, strictPort: true, fs: { allow: [repoRoot] } },
  preview: { host: "127.0.0.1", port: 5174, strictPort: true },
  worker: { format: "es" },
  // three.js saja sudah sekitar 600 kB sebelum kompresi.
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: ["index.html", "playground/index.html", "simulation/index.html"] },
  },
});

import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import publicPageAssets from "./scripts/public-pages.jsx";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { proxy: { "/api": "http://localhost:3000" } },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@jsquash/webp"] },
  plugins: [publicPageAssets()],
  build: {
    rollupOptions: {
      input: ["index.html", "home.html"].map((page) =>
        fileURLToPath(new URL(page, import.meta.url)),
      ),
    },
  },
});

import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { proxy: { "/api": "http://localhost:3000" } },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@jsquash/webp"] },
  plugins: [{
    name: "catalog-entry",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url?.split("?")[0] === "/") req.url = "/home.html" + req.url.slice(1);
        next();
      });
    },
  }],
  build: {
    rollupOptions: {
      input: ["index.html", "home.html"].map((page) =>
        fileURLToPath(new URL(page, import.meta.url)),
      ),
    },
  },
});

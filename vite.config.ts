import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The panel's source is panel/web; the build is panel/dist, which is committed and served by panel/server.ts (no install step for the plugin).
export default defineConfig({
  root: "panel/web",
  plugins: [react(), tailwindcss()],
  build: { outDir: "../dist", emptyOutDir: true, sourcemap: false },
  server: { proxy: { "/api": "http://127.0.0.1:4173", "/media": "http://127.0.0.1:4173", "/marks.json": "http://127.0.0.1:4173" } },
});

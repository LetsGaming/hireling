import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { followSystemTheme } from "./follow-system-theme.ts";

export default defineConfig(({ mode }) => ({
  plugins: [vue()],
  css: { postcss: { plugins: [followSystemTheme] } },
  server: { proxy: { "/api": { target: process.env.API_URL ?? "http://127.0.0.1:3000", ws: true } } },
  // The gallery is a separate entry, so the default build never contains it. The layout checks also open the app.
  build: mode === "gallery" ? { outDir: "layout/dist", rolldownOptions: { input: ["gallery.html", "index.html"] } } : {},
}));

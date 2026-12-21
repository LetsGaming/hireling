import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { followSystemTheme } from "./follow-system-theme.ts";
import { layerAppStyles } from "./layer-app-styles.ts";
import { serveDesign } from "./serve-design.ts";

/** The app shell only. Nothing under /api is cached: the last view is kept by the session store. */
const pwa = VitePWA({
  injectRegister: "script-defer",
  manifest: {
    name: "Hireling",
    short_name: "Hireling",
    description: "Keeps track at the table, reminds and looks things up.",
    lang: "en",
    display: "standalone",
    start_url: "/",
    theme_color: "#101112",
    background_color: "#101112",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  },
  workbox: {
    // A new version takes over at once. Left waiting, a phone that keeps the app open stays old for days.
    skipWaiting: true,
    clientsClaim: true,
    globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
    // A design is chosen on the server after the build, so its own worker keeps its files.
    globIgnores: ["design/**", "designs/**", "design-sw.js"],
    importScripts: ["/design-sw.js"],
    navigateFallback: "/index.html",
    navigateFallbackDenylist: [/^\/api\//],
  },
});

export default defineConfig(({ mode }) => ({
  plugins: [vue(), serveDesign(), ...(mode === "gallery" ? [] : [pwa])],
  css: { postcss: { plugins: [followSystemTheme, layerAppStyles] } },
  server: { proxy: { "/api": { target: process.env.API_URL ?? "http://127.0.0.1:3000", ws: true } } },
  // The gallery is a separate entry, so the default build never contains it.
  build: mode === "gallery" ? { outDir: "layout/dist", rolldownOptions: { input: ["gallery.html"] } } : {},
}));

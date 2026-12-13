import { defineConfig } from "@playwright/test";

const channel = process.env.PLAYWRIGHT_CHANNEL ?? (process.env.CI ? undefined : "msedge");
const port = 4317;

export default defineConfig({
  testDir: "layout",
  forbidOnly: !!process.env.CI,
  // The mocked server answers requests; a service worker would answer some of them first.
  use: { baseURL: `http://localhost:${port}`, serviceWorkers: "block", ...(channel ? { channel } : {}) },
  webServer: {
    command: `vite preview --mode gallery --port ${port} --strictPort`,
    url: `http://localhost:${port}/gallery.html`,
    reuseExistingServer: false,
  },
});

import { defineConfig } from "@playwright/test";

const channel = process.env.PLAYWRIGHT_CHANNEL ?? (process.env.CI ? undefined : "msedge");
const port = 4317;

export default defineConfig({
  testDir: "layout",
  forbidOnly: !!process.env.CI,
  use: { baseURL: `http://localhost:${port}`, ...(channel ? { channel } : {}) },
  webServer: {
    command: `vite preview --mode gallery --port ${port} --strictPort`,
    url: `http://localhost:${port}/gallery.html`,
    reuseExistingServer: false,
  },
});

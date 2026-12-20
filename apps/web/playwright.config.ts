import { defineConfig } from "@playwright/test";

const channel = process.env.PLAYWRIGHT_CHANNEL ?? (process.env.CI ? undefined : "msedge");
// Another pair of ports lets two runs, such as two designs, go side by side.
const port = Number(process.env.LAYOUT_PORT ?? 4316);
const gallery = `http://localhost:${port + 1}`;
const app = `http://localhost:${port}`;

export default defineConfig({
  testDir: "layout",
  forbidOnly: !!process.env.CI,
  // Every check opens its own page on a mocked server, so they can be split across workers and shards by test.
  fullyParallel: true,
  // The mocked server answers requests; a service worker would answer some of them first.
  use: { serviceWorkers: "block", ...(channel ? { channel } : {}) },
  // The screens are checked in the build that ships: the gallery's bundle orders its styles differently.
  projects: [
    { name: "gallery", testMatch: "layout.spec.ts", use: { baseURL: gallery } },
    { name: "app", testIgnore: "layout.spec.ts", use: { baseURL: app } },
  ],
  webServer: [
    {
      command: `vite preview --mode gallery --port ${port + 1} --strictPort --bypass-lock`,
      url: `${gallery}/gallery.html`,
      reuseExistingServer: false,
    },
    { command: `vite preview --port ${port} --strictPort --bypass-lock`, url: app, reuseExistingServer: false },
  ],
});

import { defineConfig } from "@playwright/test";

const channel = process.env.PLAYWRIGHT_CHANNEL ?? (process.env.CI ? undefined : "msedge");
const api = 4318;
const web = 4319;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  use: { baseURL: `http://localhost:${web}`, ...(channel ? { channel } : {}) },
  webServer: [
    {
      // Runs in the API's package, which has the TypeScript runner and the server's dependencies.
      command: "pnpm --filter @hireling/api exec tsx ../web/e2e/server.ts",
      url: `http://127.0.0.1:${api}/api/health`,
      env: { PORT: String(api) },
      reuseExistingServer: false,
    },
    {
      // Node asks for localhost at 127.0.0.1 first; Vite would listen only where the name resolves first.
      command: `vite preview --host 127.0.0.1 --port ${web} --strictPort`,
      url: `http://localhost:${web}/`,
      env: { API_URL: `http://127.0.0.1:${api}` },
      reuseExistingServer: false,
    },
  ],
});

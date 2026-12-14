import { defineConfig } from "vitest/config";

// Each test starts its own database, which takes seconds when the whole workspace tests at once.
export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 30_000 } });

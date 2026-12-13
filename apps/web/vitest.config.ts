import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

// Each table test loads the whole app afresh, which a slow CI runner needs more than 5 s for.
export default defineConfig({ plugins: [vue()], test: { include: ["test/**/*.test.ts"], testTimeout: 20_000 } });

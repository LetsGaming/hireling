// The browser suites in another engine: ENGINE=firefox|webkit SUITE=e2e|layout playwright test -c playwright.engines.config.ts
import { defineConfig } from "@playwright/test";
import e2e from "./playwright.e2e.config.ts";
import layout from "./playwright.config.ts";

const engine = process.env.ENGINE === "webkit" ? "webkit" : "firefox";
const base = process.env.SUITE === "layout" ? layout : e2e;
const use = { ...base.use, browserName: engine, channel: undefined } as const;

export default defineConfig({
  ...base,
  use,
  ...(base.projects ? { projects: base.projects } : {}),
  outputDir: `test-results/${engine}`,
});

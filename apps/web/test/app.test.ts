import { expect, test } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import App from "../src/App.vue";

test("renders the product name", async () => {
  expect(await renderToString(createSSRApp(App))).toContain("Hireling");
});

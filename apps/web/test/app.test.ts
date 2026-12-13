import { expect, test } from "vitest";
import { createSSRApp } from "vue";
import { createMemoryHistory } from "vue-router";
import { renderToString } from "vue/server-renderer";
import App from "../src/App.vue";
import { createAppRouter } from "../src/router.ts";

test("renders the product name and the way to the admin screens", async () => {
  const router = createAppRouter(createMemoryHistory());
  await router.push("/");
  const html = await renderToString(createSSRApp(App).use(router));
  expect(html).toContain("Hireling");
  expect(html).toContain('href="/admin"');
});

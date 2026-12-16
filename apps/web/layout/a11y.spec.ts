import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { mockAdminApi } from "./admin-api.ts";
import { VIEWS } from "./admin-views.ts";
import { open } from "./checks.ts";
import { mockTableApi } from "./table-api.ts";
import { TABLE_VIEWS } from "./table-views.ts";

/** WCAG 2.1 A and AA, contrast among it, for every screen in light and dark. */
const SIZES = [
  { name: "phone", width: 390, height: 844, text: 16 },
  { name: "laptop", width: 1366, height: 768, text: 16 },
];
type Mocked = { url: string; act?: ((page: Page) => Promise<void>) | undefined; mock: (page: Page) => Promise<unknown> };
const screens: [string, Mocked][] = [
  ...Object.entries(TABLE_VIEWS).map(([name, view]): [string, Mocked] => [
    name,
    { url: view.url, act: view.act, mock: (page) => mockTableApi(page, view.scenario) },
  ]),
  ...Object.entries(VIEWS).map(([name, view]): [string, Mocked] => [
    name,
    { url: view.url, act: view.act, mock: (page) => mockAdminApi(page, view.scenario) },
  ]),
];

for (const size of SIZES) {
  for (const scheme of ["light", "dark"] as const) {
    for (const [name, view] of screens) {
      test(`${name}, ${size.name}, ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await view.mock(page);
        await open(page, view.url, size);
        await page.waitForLoadState("networkidle");
        await view.act?.(page);
        // axe gives up on the contrast of anything over an image or a gradient, and says nothing. Without them it
        // measures against the colour beneath.
        await page.addStyleTag({ content: "*, *::before, *::after { background-image: none !important }" });
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      });
    }
  }
}

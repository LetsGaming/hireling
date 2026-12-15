import { expect, test } from "@playwright/test";
import { open, screenChecks, SIZES } from "./checks.ts";

const VIEWS = {
  catalogue: "/gallery.html",
  screen: "/gallery.html?view=screen",
  "screen with panel": "/gallery.html?view=screen&overlay",
};

for (const size of SIZES) {
  for (const [view, url] of Object.entries(VIEWS)) {
    test.describe(`${view}, ${size.name}`, () => {
      test.beforeEach(({ page }) => open(page, url, size));

      screenChecks(size.width);
    });
  }

  test(`the first step button stays in place when the panel opens, ${size.name}`, async ({ page }) => {
    await open(page, VIEWS.screen, size);
    const button = page.locator(".step-btn").first();
    const trigger = page.getByRole("button", { name: "Open" });
    // Scrolling to the trigger first keeps the click itself from scrolling the page. A trigger
    // that sticks to the bottom is in sight wherever the page is, so it is pressed where it is.
    await trigger.scrollIntoViewIfNeeded();
    const before = await button.boundingBox();
    const at = await trigger.boundingBox();
    if (!at) throw new Error("the trigger has no box");
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await expect(page.locator(".over")).toBeVisible();
    expect(await button.boundingBox()).toEqual(before);
  });
}

for (const size of SIZES) {
  test(`nothing paints over the panel or covers the value of a pool, ${size.name}`, async ({ page }) => {
    await open(page, VIEWS["screen with panel"], size);
    const through = await page.locator(".over").evaluate((panel) => {
      window.scrollTo(0, 0);
      const box = panel.getBoundingClientRect();
      const outside: string[] = [];
      for (let y = Math.max(box.top, 0) + 2; y < Math.min(box.bottom, innerHeight); y += 6) {
        for (let x = box.left + 2; x < box.right; x += 12) {
          const hit = document.elementFromPoint(x, y);
          if (hit && !panel.contains(hit)) outside.push(`${hit.tagName}.${hit.getAttribute("class")}`);
        }
      }
      return [...new Set(outside)];
    });
    expect(through).toEqual([]);
  });
}

for (const width of [320, 390]) {
  test(`the dock keeps its height with every status line, ${width}px`, async ({ page }) => {
    const heights: number[] = [];
    for (const strip of ["none", "changed", "offline", "failed", "waiting"]) {
      await open(page, `${VIEWS.screen}&strip=${strip}`, { width, height: 640, text: 16 });
      heights.push((await page.locator(".dock").boundingBox())?.height ?? 0);
    }
    expect(new Set(heights).size, heights.join(", ")).toBe(1);
  });
}

test("follows the operating system theme unless data-theme overrides it", async ({ page }) => {
  const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(VIEWS.screen);
  const night = await paper();
  await page.emulateMedia({ colorScheme: "light" });
  const day = await paper();
  expect(day).not.toBe(night);
  await page.goto(`${VIEWS.screen}&theme=dark`);
  expect(await paper()).toBe(night);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`${VIEWS.screen}&theme=light`);
  expect(await paper()).toBe(day);
});

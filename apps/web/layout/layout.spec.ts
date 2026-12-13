import { expect, type Page, test } from "@playwright/test";

const VIEWS = {
  catalogue: "/gallery.html",
  screen: "/gallery.html?view=screen",
  "screen with panel": "/gallery.html?view=screen&overlay",
};

const SIZES = [
  { name: "320px", width: 320, height: 640, text: 16 },
  { name: "320px short", width: 320, height: 500, text: 16 },
  { name: "phone", width: 390, height: 844, text: 16 },
  { name: "200% text", width: 390, height: 844, text: 32 },
  { name: "320px with 200% text", width: 320, height: 640, text: 32 },
];

/** Sets the browser's default font size, so em and rem media queries react as they do for a user. */
async function open(page: Page, url: string, size: Omit<(typeof SIZES)[number], "name">) {
  await page.setViewportSize({ width: size.width, height: size.height });
  const session = await page.context().newCDPSession(page);
  await session.send("Page.enable");
  await session.send("Page.setFontSizes", { fontSizes: { standard: size.text } });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("html")).toHaveCSS("font-size", `${size.text}px`);
}

for (const size of SIZES) {
  for (const [view, url] of Object.entries(VIEWS)) {
    test.describe(`${view}, ${size.name}`, () => {
      test.beforeEach(({ page }) => open(page, url, size));

      test("has no horizontal overflow", async ({ page }) => {
        const overflowing = await page.evaluate(() => {
          const width = document.documentElement.clientWidth;
          const outside = [...document.querySelectorAll("body *:not(.sr, .skip, svg *)")].filter(
            (element) => element.getBoundingClientRect().right > width + 0.5,
          );
          const panels = [...document.querySelectorAll(".over")].filter((el) => el.scrollWidth > el.clientWidth);
          return [...outside, ...panels].map((element) => `${element.tagName}.${element.getAttribute("class")}`);
        });
        expect(overflowing).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
      });

      test("has interactive targets of at least 44px", async ({ page }) => {
        const small = await page.evaluate(() =>
          [...document.querySelectorAll("a[href], button, input, select")]
            .filter((element) => !element.matches(".skip") && element.checkVisibility({ visibilityProperty: true }))
            .map((element) => ({ name: element.textContent?.trim(), box: element.getBoundingClientRect() }))
            .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
            .map(({ name, box }) => `${name}: ${box.width}x${box.height}`),
        );
        expect(small).toEqual([]);
      });

      test("never fully hides a focused control", async ({ page }) => {
        const count = await page.evaluate(
          () =>
            [...document.querySelectorAll("a[href], button:enabled")].filter((element) =>
              element.checkVisibility({ visibilityProperty: true }),
            ).length,
        );
        expect(count).toBeGreaterThan(0);
        const hidden: string[] = [];
        let reached = 0;
        for (const key of ["Tab", "Shift+Tab"]) {
          for (let step = 0; step < count; step++) {
            await page.keyboard.press(key);
            const result = await page.evaluate(() => {
              const element = document.activeElement;
              if (!element || element === document.body) return undefined;
              const box = element.getBoundingClientRect();
              const left = Math.max(box.left, 0);
              const top = Math.max(box.top, 0);
              const width = Math.min(box.right, innerWidth) - left;
              const height = Math.min(box.bottom, innerHeight) - top;
              const shares = [0.05, 0.25, 0.5, 0.75, 0.95];
              const visible =
                width > 0 &&
                height > 0 &&
                shares.some((x) =>
                  shares.some((y) => element.contains(document.elementFromPoint(left + width * x, top + height * y))),
                );
              return visible ? null : (element.textContent?.trim() ?? element.tagName);
            });
            if (result !== undefined) reached++;
            if (result) hidden.push(`${key} ${result}`);
          }
        }
        expect(reached).toBeGreaterThanOrEqual(count);
        expect(hidden).toEqual([]);
      });
    });
  }

  test(`the first step button stays in place when the panel opens, ${size.name}`, async ({ page }) => {
    await open(page, VIEWS.screen, size);
    const button = page.locator(".step-btn").first();
    const trigger = page.getByRole("button", { name: "Open" });
    // Scrolling to the trigger first keeps the click itself from scrolling the page.
    await trigger.scrollIntoViewIfNeeded();
    const before = await button.boundingBox();
    await trigger.click();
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

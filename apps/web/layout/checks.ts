import { expect, type Page, test } from "@playwright/test";

export const SIZES = [
  { name: "320px", width: 320, height: 640, text: 16 },
  { name: "320px short", width: 320, height: 500, text: 16 },
  { name: "phone", width: 390, height: 844, text: 16 },
  { name: "200% text", width: 390, height: 844, text: 32 },
  { name: "320px with 200% text", width: 320, height: 640, text: 32 },
];

/** Sets the browser's default font size, so em and rem media queries react as they do for a user. */
export async function open(page: Page, url: string, size: Omit<(typeof SIZES)[number], "name">) {
  await page.setViewportSize({ width: size.width, height: size.height });
  // Only Chromium can set the browser's own text size; other engines check the sizes that keep the default.
  if (page.context().browser()?.browserType().name() === "chromium") {
    const session = await page.context().newCDPSession(page);
    await session.send("Page.enable");
    await session.send("Page.setFontSizes", { fontSizes: { standard: size.text } });
  } else {
    test.skip(size.text !== 16, "the text size cannot be set in this engine");
  }
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("html")).toHaveCSS("font-size", `${size.text}px`);
}

/** Registers the checks every screen has to pass, for the page the enclosing block has opened. */
export function screenChecks(width: number) {
  test("has no horizontal overflow", async ({ page }) => {
    const overflowing = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const outside = [...document.querySelectorAll("body *:not(.sr, .skip, svg *)")].filter((element) => {
        const box = element.getBoundingClientRect();
        return box.right > width + 0.5 || box.left < -0.5;
      });
      const panels = [...document.querySelectorAll(".over")].filter((el) => el.scrollWidth > el.clientWidth);
      return [...outside, ...panels].map((element) => `${element.tagName}.${element.getAttribute("class")}`);
    });
    expect(overflowing).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

  test("has interactive targets of at least 44px", async ({ page }) => {
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("a[href], button, input, select, textarea")]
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
        [...document.querySelectorAll('a[href], button:enabled:not([tabindex="-1"]), input, select, textarea')].filter(
          (element) => !element.closest("[inert]") && element.checkVisibility({ visibilityProperty: true }),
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
}

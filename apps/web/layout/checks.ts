import { expect, type Page, test } from "@playwright/test";

export const SIZES = [
  { name: "320px", width: 320, height: 640, text: 16 },
  { name: "320px short", width: 320, height: 500, text: 16 },
  { name: "phone", width: 390, height: 844, text: 16 },
  { name: "200% text", width: 390, height: 844, text: 32 },
  { name: "320px with 200% text", width: 320, height: 640, text: 32 },
];

/** A phone with its bars: what a player's sheet has to fit. */
export const PHONE = { name: "390x750", width: 390, height: 750, text: 16 };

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

/**
 * Registers the checks every screen has to pass, for the page the enclosing block has opened. They share
 * that one page: the first ones only read it, and the one that moves the focus comes last. A check that
 * fails does not stop the ones after it.
 */
export function screenChecks(width: number) {
  test("passes the checks of every screen", async ({ page }) => {
    await test.step("has no horizontal overflow", async () => {
      const overflowing = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const outside = [...document.querySelectorAll("body *:not(.sr, .skip, svg *, .sheet-strip .fit *, .table-scroll *)")].filter((element) => {
          const box = element.getBoundingClientRect();
          return box.right > width + 0.5 || box.left < -0.5;
        });
        const panels = [...document.querySelectorAll(".over")].filter((el) => el.scrollWidth > el.clientWidth);
        return [...outside, ...panels].map((element) => `${element.tagName}.${element.getAttribute("class")}`);
      });
      expect.soft(overflowing).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });

    await test.step("has interactive targets of at least 44px", async () => {
      const small = await page.evaluate(() =>
        [...document.querySelectorAll("a[href], button, input, select, textarea")]
          .filter((element) => !element.matches(".skip") && element.checkVisibility({ visibilityProperty: true }))
          .map((element) => ({ name: element.textContent?.trim(), box: element.getBoundingClientRect() }))
          .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
          .map(({ name, box }) => `${name}: ${box.width}x${box.height}`),
      );
      expect.soft(small).toEqual([]);
    });

    if (width === 320) {
      await test.step("breaks no short word in the middle", async () => {
        const broken = await page.evaluate(() => {
          // A longer word may have no room on any line; breaking it keeps it on the screen.
          const SHORT = 12;
          const found = new Set<string>();
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          const range = document.createRange();
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const parent = node.parentElement;
            if (!parent || parent.closest(".sr, .skip, svg, option") || !parent.checkVisibility()) continue;
            let seen: Element | null = parent;
            while (seen && (getComputedStyle(seen).display === "inline" || seen.getBoundingClientRect().width > 1)) {
              seen = seen.parentElement;
            }
            if (seen) continue;
            for (const word of (node.textContent ?? "").matchAll(/[^\s\u002d/]+/g)) {
              if (word[0].length < 2 || word[0].length > SHORT) continue;
              range.setStart(node, word.index);
              range.setEnd(node, word.index + word[0].length);
              const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
              if (lines.size > 1) found.add(`${word[0]} in ${parent.tagName}.${parent.getAttribute("class")}`);
            }
          }
          return [...found];
        });
        expect.soft(broken).toEqual([]);
      });
    }

    await test.step("never fully hides a focused control", async () => {
      const count = await page.evaluate(
        () =>
          [...document.querySelectorAll('a[href], button:enabled:not([tabindex="-1"]), input, select, textarea')].filter(
            (element) => !element.closest("[inert]") && element.checkVisibility({ visibilityProperty: true }),
          ).length,
      );
      expect.soft(count).toBeGreaterThan(0);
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
      expect.soft(reached).toBeGreaterThanOrEqual(count);
      expect.soft(hidden).toEqual([]);
    });
  });
}

import { expect, type Locator, type Page, test } from "@playwright/test";
import { KNOWN_FAILURES } from "./known-failures.ts";

/** Marks a case of the list only now, so that a broken set-up still fails it. */
function expectKnown() {
  if (KNOWN_FAILURES.has(test.info().title)) test.fail();
}

/** Where every match of each named locator is drawn, by the name and what the match says. */
export async function boxes(controls: Record<string, Locator>) {
  const found = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const [name, locator] of Object.entries(controls)) {
    const matches = await locator.evaluateAll((elements) =>
      elements.map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        const says = element.getAttribute("aria-label") ?? element.getAttribute("name") ?? (element.textContent || element.closest("label")?.textContent);
        return { says: (says ?? "").replace(/\s+/g, " ").trim().slice(0, 40), box: { x, y, width, height } };
      }),
    );
    for (const { says, box } of matches) {
      let key = `${name} "${says}"`;
      for (let n = 2; found.has(key); n++) key = `${name} "${says}" ${n}`;
      found.set(key, box);
    }
  }
  return found;
}

const settle = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(undefined)))));

/**
 * Nothing named moves or changes size in the viewport while `act` runs. `act` returns once its effect
 * is on the screen. What appears is free to; what was there and is gone counts.
 */
export async function expectStill(page: Page, controls: Record<string, Locator>, act: () => Promise<unknown>) {
  for (const [name, locator] of Object.entries(controls)) await expect(locator.first(), name).toBeAttached();
  await settle(page);
  const before = await boxes(controls);
  await act();
  await settle(page);
  const after = await boxes(controls);
  const moved: string[] = [];
  for (const [key, was] of before) {
    const is = after.get(key);
    if (!is) {
      moved.push(`${key}: gone`);
      continue;
    }
    const changed = (["x", "y", "width", "height"] as const)
      .filter((side) => Math.abs(is[side] - was[side]) > 0.5)
      .map((side) => `${side} ${Math.round(was[side])} to ${Math.round(is[side])}`);
    if (changed.length) moved.push(`${key}: ${changed.join(", ")}`);
  }
  expectKnown();
  expect(moved).toEqual([]);
}

interface Shift {
  value: number;
  moved: string[];
}

/** Call before the page is opened: it records every layout shift from the first paint on. */
export async function watchShifts(page: Page) {
  await page.addInitScript(() => {
    const shifts: Shift[] = [];
    Object.assign(window, { shifts });
    const name = (node: Node | null) => {
      const element = node instanceof Element ? node : node?.parentElement;
      if (!element) return "a removed node";
      const says = element.textContent?.replace(/\s+/g, " ").trim().slice(0, 30);
      return `${element.tagName.toLowerCase()}.${element.getAttribute("class") ?? ""} "${says}"`;
    };
    type Source = { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; sources: Source[] }[]) {
        shifts.push({
          value: entry.value,
          moved: entry.sources.map(({ node, previousRect: was, currentRect: is }) => {
            const by = `x ${Math.round(is.x - was.x)}, y ${Math.round(is.y - was.y)}`;
            return `${name(node)} by ${by}, height ${Math.round(was.height)} to ${Math.round(is.height)}`;
          }),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

/** The layout-shift score of everything since the page was opened stays within the limit. */
export async function expectSteadyLoad(page: Page, limit: number) {
  await settle(page);
  const shifts = await page.evaluate(() => (window as unknown as { shifts: Shift[] }).shifts);
  const score = shifts.reduce((sum, shift) => sum + shift.value, 0);
  expectKnown();
  expect(score, shifts.flatMap((shift) => shift.moved).join("\n")).toBeLessThanOrEqual(limit);
}

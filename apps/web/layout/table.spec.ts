import { expect, test } from "@playwright/test";
import { open, screenChecks, SIZES } from "./checks.ts";
import { mockTableApi } from "./table-api.ts";
import { TABLE_VIEWS } from "./table-views.ts";

const LAPTOP = { name: "laptop", width: 1366, height: 768, text: 16 };

for (const size of [...SIZES, LAPTOP]) {
  for (const [name, view] of Object.entries(TABLE_VIEWS)) {
    test.describe(`${name}, ${size.name}`, () => {
      test.beforeEach(async ({ page }) => {
        await mockTableApi(page, view.scenario);
        await open(page, view.url, size);
        await page.waitForLoadState("networkidle");
        await view.act?.(page);
      });

      screenChecks(size.width);
    });
  }
}

for (const size of SIZES) {
  test(`pools stay where they are when a panel opens, ${size.name}`, async ({ page }) => {
    await mockTableApi(page);
    await open(page, "/play", size);
    const button = page.getByRole("button", { name: /Hurt.*Vigour/ });
    const trigger = page.getByRole("button", { name: "Add a condition" });
    await trigger.scrollIntoViewIfNeeded();
    const before = await button.boundingBox();
    await trigger.click();
    await expect(page.locator(".over")).toBeVisible();
    expect(await button.boundingBox()).toEqual(before);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });

  test(`pools stay where they are when a change is confirmed, ${size.name}`, async ({ page }) => {
    await mockTableApi(page);
    await open(page, "/play", size);
    const button = page.getByRole("button", { name: /Heal.*Daze/ });
    await button.scrollIntoViewIfNeeded();
    const dock = async () => (await page.locator(".dock").boundingBox())?.height;
    const before = await dock();
    await page.getByRole("button", { name: /Hurt.*Vigour/ }).click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    // Below 19em the strip wraps, so only there may the dock grow.
    if (size.width / size.text >= 19) expect(await dock()).toBe(before);
  });
}

test("the GM's keys set the amount and log it from the damage bar", async ({ page }) => {
  await mockTableApi(page, { seat: "gm" });
  await page.setViewportSize(LAPTOP);
  await page.goto("/gm");
  await page.getByRole("checkbox", { name: "Wight 2" }).check();
  await page.getByRole("button", { name: "2", exact: true }).focus();
  await page.keyboard.press("3");
  await expect(page.getByRole("button", { name: "Log 3 damage on 1" })).toBeVisible();
});

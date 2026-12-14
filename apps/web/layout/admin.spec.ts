import { expect, test } from "@playwright/test";
import { mockAdminApi } from "./admin-api.ts";
import { VIEWS } from "./admin-views.ts";
import { open, screenChecks, SIZES } from "./checks.ts";

const LAPTOP = { name: "laptop", width: 1366, height: 768, text: 16 };

for (const size of [...SIZES, LAPTOP]) {
  for (const [name, view] of Object.entries(VIEWS)) {
    test.describe(`${name}, ${size.name}`, () => {
      test.beforeEach(async ({ page }) => {
        await mockAdminApi(page, view.scenario);
        await open(page, view.url, size);
        // The screen has its data once nothing is in flight; a running import asks again only later.
        await page.waitForLoadState("networkidle");
        await view.act?.(page);
      });

      screenChecks(size.width);
    });
  }
}

test("nothing GM-only is requested before the reviewer opens it", async ({ page }) => {
  const revealing: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("revealGm")) revealing.push(request.url());
  });
  await mockAdminApi(page);
  await page.goto("/admin/imports/j1/review");
  await page.getByRole("button", { name: /GM-only entry/ }).click();
  await expect(page.getByRole("button", { name: "Open anyway" })).toBeVisible();
  expect(revealing).toEqual([]);
  await page.getByRole("button", { name: "Open anyway" }).click();
  await expect(page.getByRole("heading", { name: "Marsh Wight" })).toBeVisible();
  expect(revealing).toHaveLength(1);
});

test("browser back asks before unsaved changes are lost", async ({ page }) => {
  await mockAdminApi(page);
  await page.goto("/admin/imports/j1/review");
  await page.locator(".entry-row").filter({ hasText: "A very long name" }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.locator("textarea[name=summary]").fill("Half written.");
  await page.goBack();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page).toHaveURL(/entry=1$/);
  await expect(page.locator("textarea[name=summary]")).toHaveValue("Half written.");
  await page.goBack();
  await page.getByRole("button", { name: "Discard changes and leave" }).click();
  await expect(page).toHaveURL(/review$/);
});

test("the current entry stays marked in forced colours", async ({ page }) => {
  await mockAdminApi(page);
  await page.emulateMedia({ forcedColors: "active" });
  await page.setViewportSize(LAPTOP);
  await page.goto("/admin/imports/j1/review?entry=1");
  const border = (selector: string) =>
    page.locator(selector).first().evaluate((element) => getComputedStyle(element).borderTopColor);
  expect(await border(".entry-row[aria-current]")).not.toBe(await border(".entry-row:not([aria-current])"));
});

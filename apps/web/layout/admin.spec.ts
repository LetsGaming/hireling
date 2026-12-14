import { expect, test } from "@playwright/test";
import { reviewEntries } from "../test/admin-data.ts";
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

for (const [name, url, scenario] of [
  ["the start page", "/", { fresh: true }],
  ["the admin checklist", "/admin", {}],
] as const) {
  test(`the arrow of a large choice stands beside its text on ${name}`, async ({ page }) => {
    await mockAdminApi(page, scenario);
    await page.goto(url);
    const choice = page.locator(".choice-link").first();
    await expect(choice).toBeVisible();
    const text = await choice.locator(".choice-link-main").boundingBox();
    const arrow = await choice.locator("svg").boundingBox();
    expect(arrow?.x).toBeGreaterThanOrEqual((text?.x ?? 0) + (text?.width ?? 0));
  });
}

test("the arrow stays beside its text once the review screen is loaded", async ({ page }) => {
  await mockAdminApi(page, { saves: true });
  await page.goto("/admin/imports/j1/review");
  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("button", { name: "Finish without them" }).click();
  const choice = page.locator(".choice-link.next, .choice-link").first();
  await expect(choice).toHaveCSS("flex-direction", "row");
});

test("after the last entry is checked a phone still offers to finish", async ({ page }) => {
  await mockAdminApi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/admin/imports/j1/entries/**/status", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/admin/imports/j1/entries", (route) =>
    route.fulfill({
      json: reviewEntries().map((entry, index) => ({ ...entry, status: index === 1 ? "pending" : "accepted" })),
    }),
  );
  await page.goto("/admin/imports/j1/review?entry=1");
  await page.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(page.locator("[data-all-checked]")).toBeFocused();
  await expect(page.locator("[data-all-checked]").getByRole("button", { name: "Finish" })).toBeVisible();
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

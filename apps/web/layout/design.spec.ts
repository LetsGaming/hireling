import { expect, test } from "@playwright/test";
import { mockTableApi } from "./table-api.ts";

// What docs/designs.md promises a design, checked in the build that ships.
test("a design's plain rule wins over the app's, whatever the app's selector weighs", async ({ page }) => {
  // An active design's own rules would outweigh the probe.
  test.skip(!!process.env.DESIGN, "checks the app's styles, not a design's");
  await mockTableApi(page);
  await page.goto("/play");
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  // The app sets both with heavier selectors than these.
  await page.addStyleTag({ content: ".screen-head { padding-top: 33px } h1 { font-size: 40px } :root { --paper: #123456 }" });
  await expect(page.locator(".screen-head")).toHaveCSS("padding-top", "33px");
  await expect(page.locator("h1")).toHaveCSS("font-size", "40px");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(18, 52, 86)");
});

test("the root element names the screen", async ({ page }) => {
  await mockTableApi(page);
  await page.goto("/play");
  await expect(page.locator("html")).toHaveAttribute("data-screen", "play");
  await page.getByRole("link", { name: "Rules" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-screen", "rules");
});

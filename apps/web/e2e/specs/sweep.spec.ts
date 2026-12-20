// Cross-screen defects. Each test asserts the correct behaviour and is expected to fail until fixed.
import { expect, type Page, test } from "@playwright/test";

/** Starts a campaign without a GM and gives this browser a character in it. */
async function seated(page: Page, name: string) {
  const { invite } = (await (await page.request.get("/api/e2e/invite")).json()) as { invite: string };
  const made = await page.request.post("/api/campaigns", { data: { name, systemId: "emberdeep", password: "e2e gm password", invite } });
  expect(made.ok()).toBe(true);
  const claimed = await page.request.post("/api/table/claim", {
    data: { playerName: "Ana", newCharacter: { name: "Wren", pools: { "hit-points": 8, "spell-slots": 2 } } },
  });
  expect(claimed.ok()).toBe(true);
}

const focusedTag = (page: Page) => page.evaluate(() => document.activeElement?.tagName);

test("a change of screen moves the focus to it", async ({ page }) => {
  await seated(page, "Sweep focus");
  await page.goto("/play");
  await page.getByRole("link", { name: "Rules", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Rules" })).toBeVisible();
  await expect.poll(() => focusedTag(page), { timeout: 2000 }).not.toBe("BODY");
});

test("Undo keeps the focus on the page", async ({ page }) => {
  await seated(page, "Sweep undo");
  await page.goto("/play");
  await page.getByRole("button", { name: /^Hurt/ }).click();
  await page.getByRole("button", { name: "Undo" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Undone.")).toBeVisible();
  expect(await focusedTag(page)).not.toBe("BODY");
});

test("a visitor without a seat is not shown a table screen's header", async ({ page }) => {
  await page.goto("/session/end");
  await expect(page.getByText("This phone holds no character")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("End session 1?");
});

test("a confirmation does not follow to the next screen", async ({ page }) => {
  await seated(page, "Sweep notice");
  await page.goto("/play");
  await page.getByRole("button", { name: /^Hurt/ }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Undone.")).toBeVisible();
  await page.getByRole("link", { name: "Party", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Party" })).toBeVisible();
  await expect(page.getByText("Undone.")).toBeHidden({ timeout: 1000 });
});

test("step buttons on a small phone are at least 48px", async ({ page }) => {
  // Four pools on the first screen of a short phone leave the steps 44px.
  test.fail();
  await page.setViewportSize({ width: 320, height: 640 });
  await seated(page, "Sweep targets");
  await page.goto("/play");
  const box = await page.getByRole("button", { name: /^Hurt/ }).boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(48);
});

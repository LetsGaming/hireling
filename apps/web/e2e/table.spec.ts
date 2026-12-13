import { type Browser, expect, type Page, test } from "@playwright/test";

const SECRET = "The bell under the toll house is hollow.";

/** A device of its own, with everything its socket receives. */
async function phone(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const received: string[] = [];
  page.on("websocket", (socket) => socket.on("framereceived", ({ payload }) => received.push(String(payload))));
  return { context, page, received };
}

async function joinAs(page: Page, roomCode: string, player: string, character: string) {
  await page.goto(`/join?code=${roomCode}`);
  await page.getByLabel("Your name").fill(player);
  await page.getByRole("button", { name: "Join" }).click();
  await page.getByRole("radio", { name: "New blank character" }).check();
  await page.getByRole("button", { name: "Create a character" }).click();
  await page.getByLabel("Character name").fill(character);
  await page.getByLabel("Hit Points, maximum").fill("8");
  await page.getByLabel("Spell Slots, maximum").fill("2");
  await page.getByRole("button", { name: "Create and play" }).click();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(character) })).toBeVisible();
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
}

test("a GM and two players share a table", async ({ browser }) => {
  const [gm, wren, osk] = [await phone(browser), await phone(browser), await phone(browser)];

  await gm.page.goto("/campaigns/new");
  const { invite } = (await (await gm.page.request.get("/api/e2e/invite")).json()) as { invite: string };
  await gm.page.getByLabel("Campaign name").fill("End to end");
  await gm.page.getByLabel("Invite code").fill(invite);
  await gm.page.getByRole("button", { name: "Start the campaign" }).click();
  await gm.page.getByLabel("Your name").fill("Gwen");
  await gm.page.getByRole("radio", { name: "Run the game as GM" }).check();
  await gm.page.getByRole("button", { name: "Run the game" }).click();
  const code = /Room code ([A-Z0-9]+)/.exec((await gm.page.getByText(/GM seat\. Room code/).textContent()) ?? "")?.[1];
  expect(code).toBeTruthy();

  await joinAs(wren.page, code as string, "Ana", "Wren");
  await joinAs(osk.page, code as string, "Mira", "Osk");

  const onGm = (name: string) => gm.page.locator(".gm-character").filter({ has: gm.page.getByRole("heading", { name }) });
  await expect(onGm("Wren").getByText("Ana, on a phone")).toBeVisible();

  await wren.page.getByRole("button", { name: /Hurt.*Hit Points/ }).click();
  await expect(onGm("Wren").locator(".pool").first()).toContainText("1/8");
  await expect(wren.page.getByRole("button", { name: "Undo" })).toBeVisible();

  await gm.page.getByLabel("What they learn").fill(SECRET);
  await gm.page.getByRole("group", { name: "Who learns it" }).getByRole("checkbox", { name: "Wren" }).check();
  await gm.page.getByRole("button", { name: "Reveal", exact: true }).click();
  await wren.page.getByRole("button", { name: "Read" }).click();
  await expect(wren.page.getByText(SECRET)).toBeVisible();
  await wren.page.getByRole("button", { name: "Close" }).click();

  // Something everyone sees, sent afterwards: once it arrives, the reveal would have arrived too.
  await gm.page.getByRole("button", { name: "Resolve Dice: one more" }).click();
  await expect(osk.page.locator(".pool").filter({ hasText: "Resolve Dice" })).toContainText("1/5");
  await expect(osk.page.getByText(SECRET)).toHaveCount(0);
  await expect(osk.page.getByRole("button", { name: /What you know/ })).toBeDisabled();
  expect(osk.received.join()).not.toContain(SECRET);
  expect(wren.received.join()).toContain(SECRET);

  // The installed app opens without a network, shows the last view, and delivers what was changed.
  await wren.page.evaluate(() => navigator.serviceWorker.ready);
  await wren.context.setOffline(true);
  await wren.page.reload();
  await wren.page.getByRole("button", { name: /What you know/ }).click();
  await expect(wren.page.getByText(SECRET)).toBeVisible();
  await wren.page.getByRole("button", { name: "Close" }).click();
  await expect(wren.page.getByText("Offline.", { exact: false }).first()).toBeVisible();
  await wren.page.getByRole("button", { name: /Hurt.*Hit Points/ }).click();
  await expect(wren.page.locator(".pool").first()).toContainText("2/8");
  await wren.context.setOffline(false);
  await expect(onGm("Wren").locator(".pool").first()).toContainText("2/8");

  for (const device of [gm, wren, osk]) await device.context.close();
});

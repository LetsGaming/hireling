import { type Browser, expect, type Page, test } from "@playwright/test";
import { GM_PASSWORD } from "./seed/table.ts";

const SECRET = "The bell under the toll house is hollow.";
const PRIVATE = "Owes the ferrywoman a lantern.";

/** The WCAG contrast of an element's text on its own background. */
async function contrast(page: Page, selector: string): Promise<number> {
  return page.locator(selector).evaluate((element) => {
    const light = (colour: string) => {
      const [r, g, b] = (colour.match(/[\d.]+/g) ?? []).map(Number).map((channel) => {
        const share = channel / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
    };
    const style = getComputedStyle(element);
    const [high, low] = [light(style.color), light(style.backgroundColor)].sort((a, b) => b - a) as [number, number];
    return (high + 0.05) / (low + 0.05);
  });
}

/** A device of its own, with everything its socket receives. */
async function phone(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const received: string[] = [];
  page.on("websocket", (socket) => socket.on("framereceived", ({ payload }) => received.push(String(payload))));
  return { context, page, received };
}

/** Starts a sheet and gives it its name; the steps follow. */
async function createAs(page: Page, roomCode: string, player: string, character: string) {
  await page.goto(`/join?code=${roomCode}`);
  await page.getByLabel("Your name").fill(player);
  await page.getByRole("button", { name: "Join" }).click();
  await page.getByRole("radio", { name: "Add my sheet" }).check();
  await page.getByRole("button", { name: "Add my sheet" }).click();
  await page.getByLabel("Name", { exact: true }).fill(character);
}

const next = (page: Page, step: string) => page.getByRole("button", { name: `Next: ${step}` }).click();

/** From the pools step to the sheet. */
async function finishWithPools(page: Page, character: string, background?: () => Promise<void>) {
  await page.getByLabel("Hit Points, maximum").fill("8");
  await page.getByLabel("Spell Slots, maximum").fill("2");
  await next(page, "Background");
  await background?.();
  await next(page, "Check");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(character) })).toBeVisible();
  // A pool that starts full is full, one that counts harm starts empty.
  await expect(page.locator(".pool").filter({ hasText: "Spell Slots" })).toContainText("2/2");
  await expect(page.locator(".pool").filter({ hasText: "Hit Points" })).toContainText("0/8");
}

/** With a scene running, the ways to change it wait behind one button. */
async function sceneLink(page: Page, name: string) {
  await expect(page.locator(".scene-card")).toBeVisible();
  const menu = page.getByRole("button", { name: "Scene", exact: true });
  if ((await menu.count()) && (await menu.getAttribute("aria-expanded")) === "false") await menu.click();
  await page.getByRole("link", { name, exact: true }).click();
}

/** From the campaign page to the table. The phone that made the campaign is not asked for the password. */
async function takeGmSeat(page: Page, name: string) {
  await page.getByRole("button", { name: "Take the GM seat" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "I run this game" })).toBeVisible();
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Take the GM seat" }).click();
}

/** A laptop has the whole sheet at once. A phone has its parts behind tabs, of which the skills have the values. */
async function toDetails(page: Page) {
  await expect(page.locator(".sheet-strip")).toBeVisible();
  const tab = page.getByRole("tab", { name: "Skills" });
  if (await tab.count()) await tab.click();
  await expect(page.locator(".sheet-skills")).toBeVisible();
}
async function fromDetails(page: Page) {
  const tab = page.getByRole("tab", { name: "Play" });
  if (await tab.count()) await tab.click();
}

test("a second phone runs the game with the GM password, and leaving a seat keeps that", async ({ browser }) => {
  const [first, second] = [await phone(browser), await phone(browser)];
  const { invite } = (await (await first.page.request.get("/api/e2e/invite")).json()) as { invite: string };
  await first.page.goto(`/campaigns/new?invite=${invite}`);
  await expect(first.page.getByLabel("Invite code")).toHaveValue(invite);
  await first.page.getByLabel("Campaign name").fill("Two phones");
  await first.page.getByLabel("GM password").fill(GM_PASSWORD);
  await first.page.getByRole("button", { name: "Start the campaign" }).click();
  await expect(first.page).toHaveURL(/\/campaigns\/[0-9a-f-]{36}$/);
  await expect(first.page.getByRole("navigation", { name: "Checklist" })).toBeVisible();
  await expect(first.page.getByRole("button", { name: "Delete this campaign" })).toHaveCount(0);
  const room = (await first.page.locator(".join-say .room").textContent())?.trim() as string;
  await takeGmSeat(first.page, "Gwen");
  await expect(first.page).toHaveURL(/\/gm$/);

  expect((await second.page.request.post("/api/join", { data: { roomCode: room } })).ok()).toBe(true);
  await second.page.goto("/claim");
  await second.page.getByRole("link", { name: "I run this game" }).click();
  await second.page.getByLabel("GM password", { exact: true }).fill(GM_PASSWORD);
  await second.page.getByRole("button", { name: "Continue" }).click();
  await second.page.getByLabel("Your name").fill("Noor");
  await second.page.getByRole("button", { name: "Take the GM seat" }).click();
  await expect(second.page.getByRole("heading", { level: 1, name: "Take over the GM seat?" })).toBeVisible();
  await second.page.getByRole("button", { name: "Take the GM seat over" }).click();
  await expect(second.page).toHaveURL(/\/gm$/);

  await second.page.goto("/claim?step=gm");
  await second.page.getByRole("link", { name: "Open the campaign page" }).click();
  await expect(second.page.getByRole("heading", { level: 1, name: "Two phones" })).toBeVisible();
});

test("a GM and two players share a table", async ({ browser, browserName }) => {
  const [gm, wren, osk] = [await phone(browser), await phone(browser), await phone(browser)];

  await gm.page.goto("/campaigns/new");
  const { invite } = (await (await gm.page.request.get("/api/e2e/invite")).json()) as { invite: string };
  await gm.page.getByLabel("Campaign name").fill("End to end");
  await gm.page.getByLabel("Invite code").fill(invite);
  await gm.page.getByLabel("GM password").fill(GM_PASSWORD);
  await gm.page.getByRole("button", { name: "Start the campaign" }).click();
  await expect(gm.page.getByText("Phones cannot reach this address")).toBeVisible();
  await takeGmSeat(gm.page, "Gwen");
  const code = /Room code ([A-Z0-9]+)/.exec((await gm.page.getByText(/GM\. Room code/).textContent()) ?? "")?.[1];
  expect(code).toBeTruthy();

  await createAs(wren.page, code as string, "Ana", "Wren");
  await wren.page.getByLabel("Calling").fill("Lamp Warden");
  await next(wren.page, "Numbers");
  await wren.page.getByRole("spinbutton", { name: "Climb" }).fill("2");
  await next(wren.page, "Abilities and items");
  await wren.page.getByLabel("New ability").fill("Night Eyes");
  await wren.page.getByLabel("New item").fill("Coil of rope");
  await wren.page.getByRole("button", { name: "Add item" }).click();
  await next(wren.page, "Pools");
  // A reload keeps what was copied.
  await wren.page.reload();
  await finishWithPools(wren.page, "Wren", async () => {
    await wren.page.getByLabel("New heading").fill("Secrets");
    await wren.page.getByLabel("New text").fill(PRIVATE);
  });
  await toDetails(wren.page);
  for (const written of ["Climb", "Night Eyes", "Coil of rope"]) await expect(wren.page.locator(".sheet")).toContainText(written);
  // Who the character is stands behind Story: a tab on a phone, a panel over the sheet with room.
  await wren.page.getByRole("tab", { name: "Story" }).or(wren.page.getByRole("button", { name: "Story", exact: true })).click();
  for (const written of ["Lamp Warden", PRIVATE]) await expect(wren.page.locator(".details:visible")).toContainText(written);
  const panelled = wren.page.getByRole("dialog");
  if (await panelled.count()) await panelled.getByRole("button", { name: "Close" }).click();
  await fromDetails(wren.page);

  // Every step can be skipped.
  await createAs(osk.page, code as string, "Mira", "Osk");
  for (const step of ["Numbers", "Abilities and items", "Pools"]) await next(osk.page, step);
  await finishWithPools(osk.page, "Osk");
  expect(osk.received.join()).not.toContain(PRIVATE);

  const onGm = (name: string) => gm.page.locator(".gm-character").filter({ has: gm.page.getByRole("heading", { name }) });
  const openCard = async (name: string) => {
    const header = onGm(name).getByRole("button", { name: new RegExp(`^${name}`) });
    await expect(header).toBeVisible();
    if ((await header.getAttribute("aria-expanded")) === "false") await header.click();
  };

  await openCard("Wren");
  await expect(onGm("Wren").getByText("Played by Ana")).toBeVisible();

  await wren.page.getByRole("button", { name: /Hurt.*Hit Points/ }).click();
  await expect(onGm("Wren").locator(".pool").first()).toContainText("1/8");
  await expect(wren.page.getByRole("button", { name: "Undo" })).toBeVisible();

  await gm.page.getByRole("heading", { name: "Reveal facts" }).click();
  await gm.page.getByLabel("What they learn").fill(SECRET);
  await gm.page.getByRole("group", { name: "Who learns it" }).getByRole("checkbox", { name: "Wren" }).check();
  await gm.page.getByRole("button", { name: "Reveal", exact: true }).click();
  await wren.page.getByRole("button", { name: "Read" }).click();
  await expect(wren.page.getByText(SECRET)).toBeVisible();
  await wren.page.getByRole("button", { name: "Close" }).click();

  // Something everyone sees, sent afterwards: once it arrives, the reveal would have arrived too.
  await gm.page.getByRole("button", { name: "Gain Resolve Dice: one more" }).click();
  await expect(osk.page.locator(".pool").filter({ hasText: "Resolve Dice" })).toContainText("1/5");
  await expect(osk.page.getByText(SECRET)).toHaveCount(0);
  await expect(osk.page.getByRole("button", { name: /What you know/ })).toHaveCount(0);
  expect(osk.received.join()).not.toContain(SECRET);
  expect(wren.received.join()).toContain(SECRET);

  // A name the GM lists can be picked by a player, who then sees only their own hits.
  await gm.page.getByRole("link", { name: "Add enemies" }).click();
  await gm.page.getByLabel("Name", { exact: true }).fill("Toll keeper");
  await gm.page.getByLabel("Hit Points, maximum").fill("9");
  await gm.page.getByRole("checkbox", { name: "Players see the name" }).check();
  await gm.page.getByRole("button", { name: "Add to the scene" }).click();
  await gm.page.getByRole("checkbox", { name: "Toll keeper" }).check();
  await gm.page.getByRole("button", { name: "3", exact: true }).click();
  // In the built app, the styles of the screen must win over the base button.
  expect(await contrast(gm.page, ".num-btn[aria-pressed='true']")).toBeGreaterThan(4.5);
  await gm.page.getByRole("button", { name: "Hurt 3 on 1" }).click();
  await expect(gm.page.locator(".npc")).toContainText("3/9");

  await osk.page.getByRole("link", { name: "Party" }).click();
  await expect(osk.page.getByText("In the scene: Toll keeper.")).toBeVisible();
  await expect(osk.page.getByText("Nothing logged yet.")).toBeVisible();
  await osk.page.getByRole("button", { name: "Hurt", exact: true }).click();
  await osk.page.getByRole("radio", { name: "Toll keeper" }).check();
  await osk.page.getByRole("button", { name: "2", exact: true }).click();
  await osk.page.getByRole("button", { name: "Hurt 2" }).click();
  await expect(osk.page.locator(".hit-total")).toHaveText(/Toll keeper\s*2/);
  await expect(gm.page.locator(".npc")).toContainText("5/9");

  // An enemy saved from the table is offered by part of its name, with its maximum.
  await gm.page.locator(".npc-expand").filter({ hasText: "Toll keeper" }).click();
  await gm.page.getByRole("button", { name: "Edit Toll keeper" }).click();
  await gm.page.getByRole("button", { name: "Save to use again" }).click();
  await expect(gm.page.getByText("Toll keeper saved to use again.")).toBeVisible();
  await gm.page.getByRole("link", { name: "Add enemies" }).click();
  await gm.page.getByLabel("Name", { exact: true }).fill("Toll k");
  await gm.page.getByRole("button", { name: /^Toll keeper/ }).click();
  await expect(gm.page.getByLabel("Hit Points, maximum")).toHaveValue("9");
  await gm.page.getByRole("link", { name: "Back" }).click();
  // A tap in the first moments on a screen is taken for a double tap on the button that led here.
  await osk.page.waitForTimeout(500);
  await osk.page.getByRole("link", { name: "Sheet" }).click();

  // An ability written down at the table, with a reminder, is told to its owner on a declaration.
  await toDetails(wren.page);
  const story = wren.page.getByRole("tab", { name: "Story" });
  if (await story.count()) await story.click();
  await wren.page.getByRole("link", { name: "Change the sheet" }).click();
  await wren.page.getByRole("button", { name: /^Step 4\s*:\s*Abilities/ }).click();
  await wren.page.getByLabel("New ability").fill("Lamp Vigil");
  await wren.page.getByRole("button", { name: "Add ability" }).click();
  await wren.page.getByRole("button", { name: "Add a rule to Lamp Vigil" }).click();
  await wren.page.getByLabel("What it says").fill("Hold the lamp high.");
  await wren.page.getByRole("button", { name: "Save the rule" }).click();
  await expect(wren.page.getByText("Hold the lamp high.")).toBeVisible();
  // From a laptop's sheet the way back is the sheet itself.
  await wren.page.getByRole("link", { name: /^Back to (skills and gear|sheet)$/ }).click();
  await fromDetails(wren.page);

  const panel = (page: Page) => page.locator(".over");
  await wren.page.getByRole("button", { name: "Declare a test" }).click();
  await wren.page.getByRole("button", { name: /^Saving Throw/ }).click();
  await expect(panel(wren.page)).toContainText("Hold the lamp high.");
  await wren.page.getByRole("button", { name: "Dismiss" }).dispatchEvent("click");
  await expect(panel(wren.page)).toContainText("Declared for Wren.");
  // The panel ignores taps for a moment where a reminder just was; a person is slower than that anyway.
  await wren.page.waitForTimeout(500);
  await wren.page.getByRole("button", { name: "Failed" }).click();
  await expect(gm.page.locator(".declared").first()).toBeVisible();
  await expect(gm.page.locator(".declared")).toContainText(["Wren: Saving ThrowFailed"]);
  expect(osk.received.join()).not.toContain("Hold the lamp high.");

  // A test for the whole table reaches every phone.
  await gm.page.getByRole("button", { name: "Declare a test" }).click();
  await gm.page.getByRole("button", { name: /^Saving Throw/ }).click();
  await expect(panel(osk.page)).toContainText("Declared for Osk.");
  await osk.page.getByRole("button", { name: "Close" }).click();
  await wren.page.getByRole("button", { name: "Dismiss" }).dispatchEvent("click");
  await expect(panel(wren.page)).toContainText("Declared for Wren.");
  await wren.page.getByRole("button", { name: "Close" }).click();

  // Zones reach the players by name, and each says where they are.
  await sceneLink(gm.page, "New scene");
  await gm.page.getByLabel("Scene name").fill("Ford");
  await gm.page.getByRole("button", { name: "Use this scene" }).click();
  await expect(osk.page.locator(".place-line")).toHaveCount(0);
  for (const zone of ["Near bank", "Far bank"]) {
    await gm.page.getByLabel("New zone").fill(zone);
    await gm.page.getByRole("button", { name: "Add zone" }).click();
    await expect(gm.page.getByRole("button", { name: `Edit zone ${zone}` })).toBeVisible();
  }
  await gm.page.getByRole("button", { name: "Edit zone Near bank" }).click();
  await gm.page.getByRole("checkbox", { name: "Far bank" }).check();
  await expect(gm.page.getByText("Next to Far bank")).toBeVisible();
  const where = osk.page.getByRole("group", { name: "Where are you?" });
  const placeLine = osk.page.locator(".place-line");
  await placeLine.click();
  await where.getByRole("button", { name: "Near bank" }).click();
  await expect(placeLine).toContainText("Near bank");
  const placed = (name: string) => gm.page.getByRole("group", { name: `Where is ${name}?` });
  await expect(placed("Osk").getByRole("button", { name: /^Near bank/ })).toHaveAttribute("aria-pressed", "true");
  await placed("Wren").getByRole("button", { name: /^Far bank/ }).click();
  await placeLine.click();
  await expect(where.getByRole("button", { name: "Far bank with Wren" })).toBeVisible();
  await osk.page.getByRole("button", { name: "Close" }).click();

  // A player finds an entry by search, and opens it from the sheet once it applies to them.
  // A laptop names the tool in full.
  await osk.page.getByRole("button", { name: /^Search( rules)?$/ }).click();
  await expect(osk.page.getByLabel("Search rules")).toBeFocused();
  await osk.page.getByLabel("Search rules").fill("nerve counts");
  await osk.page.getByRole("list", { name: "Results" }).getByRole("link", { name: /^Frightened/ }).click();
  await expect(osk.page.locator(".rule-entry")).toContainText("While frightened your Nerve counts one lower.");
  await osk.page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(osk.page.getByLabel("Search rules")).toHaveValue("nerve counts");
  // A tap in the first moments on a screen is taken for a double tap on the button that led here.
  await osk.page.waitForTimeout(500);
  await osk.page.getByRole("link", { name: "Sheet" }).click();
  await openCard("Osk");
  await gm.page.getByRole("button", { name: "Add condition to Osk" }).click();
  await gm.page.getByRole("button", { name: /^Frightened/ }).click();
  await osk.page.locator(".sheet-strip").getByRole("link", { name: /^Frightened/ }).click();
  await expect(osk.page.getByRole("heading", { level: 1, name: "Frightened" })).toBeVisible();
  // The contents beside the page name the rule too.
  await osk.page.getByRole("region", { name: "See also" }).getByRole("link", { name: /^Saving Throw/ }).click();
  await expect(osk.page.getByRole("heading", { level: 1, name: "Saving Throw" })).toBeVisible();

  // Playwright's WebKit cannot take a page offline and reload it, so the offline part runs elsewhere.
  if (browserName !== "webkit") {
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
  }

  // A pause reaches the players; ending and starting the next one refills what the book says.
  await gm.page.getByRole("link", { name: /^(Pause or end session|Session)$/ }).click();
  await gm.page.getByRole("button", { name: /^Pause/ }).click();
  await expect(gm.page.getByRole("heading", { level: 1, name: "Paused" })).toBeVisible();
  await expect(osk.page.locator(".session-banner")).toContainText("Session 1 is paused");
  // A tap in the first moments on a screen is taken for a double tap on the button that led here.
  await osk.page.waitForTimeout(500);
  await osk.page.getByRole("link", { name: "Sheet" }).click();
  await expect(osk.page.getByRole("heading", { level: 1, name: "Paused" })).toBeVisible();
  await expect(osk.page.getByRole("button", { name: /^Resume session/ })).toHaveCount(0);

  await gm.page.getByRole("button", { name: /^End session/ }).click();
  await gm.page.getByRole("button", { name: "End session", exact: true }).click();
  await expect(osk.page.getByRole("heading", { level: 1, name: "Session 1 ended" })).toBeVisible();
  await gm.page.getByRole("button", { name: /^Start session 2/ }).click();
  await expect(gm.page.getByRole("checkbox", { name: /Resolve Dice back to empty/ })).toBeChecked();
  await gm.page.getByRole("button", { name: "Start session 2" }).click();
  await expect(osk.page.locator(".pool").filter({ hasText: "Resolve Dice" })).toContainText("0/5");

  await osk.page.waitForTimeout(500);
  await osk.page.getByRole("link", { name: "Journal" }).click();
  await expect(osk.page.locator(".entries")).toContainText("Session 2 started");
  await osk.page.getByRole("link", { name: /^Session 1/ }).click();
  await expect(osk.page.locator(".entries")).toContainText("Session 1 ended");
  await expect(osk.page.locator(".entries")).not.toContainText(PRIVATE);

  for (const device of [gm, wren, osk]) await device.context.close();
});

test("a GM opens a scene of an adventure and a player learns nothing from it", async ({ browser }) => {
  const [gm, wren] = [await phone(browser), await phone(browser)];
  const scene = {
    title: "The drowned chapel",
    page: 4,
    text: "The altar stands in black water.",
    npcs: [{ name: "Marsh Wight", count: 2 }],
    tests: [{ category: "Saving Throw", difficulty: 12 }],
    facts: [{ title: "The bell rope", text: "It was cut from below." }],
  };
  const hidden = [scene.title, scene.text, "Marsh Wight", "bell rope", "cut from below"];

  await gm.page.goto("/campaigns/new");
  const { invite } = (await (await gm.page.request.get("/api/e2e/invite")).json()) as { invite: string };
  await gm.page.getByLabel("Campaign name").fill("Chapel");
  await gm.page.getByLabel("Invite code").fill(invite);
  await gm.page.getByLabel("GM password").fill(GM_PASSWORD);
  await gm.page.getByRole("button", { name: "Start the campaign" }).click();
  await takeGmSeat(gm.page, "Gwen");
  const code = /Room code ([A-Z0-9]+)/.exec((await gm.page.getByText(/GM\. Room code/).textContent()) ?? "")?.[1] as string;

  await createAs(wren.page, code, "Ana", "Wren");
  for (const step of ["Numbers", "Abilities and items", "Pools"]) await next(wren.page, step);
  await finishWithPools(wren.page, "Wren");

  await gm.page.request.post(`/api/e2e/adventure?room=${code}`, { data: { title: "Invented", scenes: [scene] } });
  const section = { title: "Marsh Wight", text: "A drowned watchman.", page: 6, level: 1 };
  await gm.page.request.post(`/api/e2e/document?room=${code}`, {
    data: { kind: "setting", name: "Coast book", sections: [section] },
  });
  hidden.push("drowned watchman", "Coast book");
  await gm.page.reload();
  await sceneLink(gm.page, "Adventure");
  await gm.page.getByRole("link", { name: /The drowned chapel/ }).click();
  // The threat opens its setting entry in one tap.
  await gm.page.getByRole("link", { name: "Marsh Wight" }).click();
  await expect(gm.page.getByRole("heading", { level: 1, name: "Marsh Wight" })).toBeVisible();
  await expect(gm.page.getByText("From Coast book, page 6")).toBeVisible();
  await expect(gm.page.getByText("A drowned watchman.")).toBeVisible();
  await gm.page.getByRole("button", { name: "Back" }).click();
  await gm.page.getByRole("button", { name: "Use this scene" }).click();
  await expect(gm.page.getByText("Already set up and running.")).toBeVisible();

  // Declared after the scene was opened: once it arrives, the rest would have arrived too.
  await gm.page.getByRole("button", { name: /^Saving Throw/ }).click();
  await expect(wren.page.locator(".over")).toContainText("Declared for Wren.");
  await wren.page.getByRole("button", { name: "Close" }).click();
  for (const secret of hidden) {
    expect(wren.received.join()).not.toContain(secret);
    await expect(wren.page.getByText(secret)).toHaveCount(0);
  }
  await wren.page.waitForTimeout(500);
  await wren.page.getByRole("link", { name: "Journal" }).click();
  await expect(wren.page.locator(".entries")).toContainText("Saving Throw");
  for (const secret of hidden) await expect(wren.page.getByText(secret)).toHaveCount(0);
  await wren.page.getByRole("link", { name: "Sheet" }).click();

  await gm.page.getByRole("link", { name: "To the table" }).click();
  await expect(gm.page.locator(".npc")).toHaveCount(2);
  await expect(gm.page.locator(".npc").first()).toContainText("0/22");

  // A second scene takes over; opening the first again returns to it without adding anything.
  await sceneLink(gm.page, "New scene");
  await gm.page.getByLabel("Scene name").fill("Elsewhere");
  await gm.page.getByRole("button", { name: "Use this scene" }).click();
  await expect(gm.page.locator(".npc")).toHaveCount(0);
  await sceneLink(gm.page, "Adventure");
  await gm.page.getByRole("link", { name: /The drowned chapel/ }).click();
  await gm.page.getByRole("button", { name: "Use this scene" }).click();
  await expect(gm.page.getByText("was already set up. Switched to it.")).toBeVisible();
  await gm.page.getByRole("link", { name: "To the table" }).click();
  await expect(gm.page.locator(".npc")).toHaveCount(2);

  // A passage becomes a fact when the GM makes it one, and reaches a player when it is revealed.
  expect(wren.received.join()).not.toContain("cut from below");
  await gm.page.getByRole("heading", { name: "Reveal facts" }).click();
  await gm.page.locator("details.passage > summary").filter({ hasText: "The bell rope" }).click();
  await gm.page.getByRole("button", { name: "Make a fact: The bell rope" }).click();
  // It opens under its passage to be trimmed; closed, the passage says it is a fact.
  await expect(gm.page.locator(".passage textarea[name=fact-change]")).toBeFocused();
  await gm.page.getByRole("button", { name: "Close the fact of The bell rope" }).click();
  await expect(gm.page.getByText("Already a fact")).toBeVisible();
  const prepared = gm.page.locator(".facts-known li").filter({ hasText: "cut from below" });
  await expect(prepared).toHaveCount(1);
  await prepared.getByRole("button", { name: "Reveal to Wren" }).click();
  await expect.poll(() => wren.received.join()).toContain("cut from below");

  for (const device of [gm, wren]) await device.context.close();
});

test("a sheet added from the campaign page is read before a player takes it", async ({ browser }) => {
  const [gm, player] = [await phone(browser), await phone(browser)];
  const { invite } = (await (await gm.page.request.get("/api/e2e/invite")).json()) as { invite: string };
  const created = await gm.page.request.post("/api/campaigns", {
    data: { name: "Preview", systemId: "emberdeep", password: GM_PASSWORD, invite },
  });
  const { id, roomCode } = (await created.json()) as { id: string; roomCode: string };

  await gm.page.goto(`/campaigns/${id}`);
  await gm.page.getByRole("link", { name: "Add a character by hand" }).click();
  await gm.page.getByLabel("Name", { exact: true }).fill("Bryn");
  await gm.page.getByLabel("Calling").fill("Ferrier");
  await next(gm.page, "Numbers");
  await next(gm.page, "Abilities and items");
  await gm.page.getByLabel("New item").fill("Boat hook of her own");
  await next(gm.page, "Pools");
  await gm.page.getByLabel("Hit Points, maximum").fill("7");
  await next(gm.page, "Background");
  await gm.page.getByLabel("New heading").fill("Secrets");
  await gm.page.getByLabel("New text").fill(PRIVATE);
  await next(gm.page, "Check");
  await gm.page.getByRole("button", { name: "Done" }).click();
  await expect(gm.page.getByText("Bryn is added. A player can pick it.")).toBeVisible();

  const { page } = player;
  await page.goto(`/join?code=${roomCode}`);
  await page.getByLabel("Your name").fill("Ana");
  await page.getByRole("button", { name: "Join" }).click();
  await page.getByRole("radio", { name: "Bryn" }).check();
  await page.getByRole("button", { name: "Look at Bryn" }).click();
  for (const written of ["Ferrier", "Boat hook of her own", "Hit Points"]) {
    await expect(page.locator(".preview")).toContainText(written);
  }
  await expect(page.getByText(PRIVATE)).toHaveCount(0);
  await page.getByRole("button", { name: "Play Bryn" }).click();
  await expect(page).toHaveURL(/\/play$/);
  await expect(page.getByRole("heading", { level: 1, name: /Bryn/ })).toBeVisible();
  await gm.context.close();
  await player.context.close();
});

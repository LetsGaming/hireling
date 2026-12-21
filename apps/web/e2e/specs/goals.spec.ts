// Goals: picked from a pre-made sheet, or rolled for a sheet of one's own, and achieved.
import { type Browser } from "@playwright/test";
import { expect, test } from "../fixtures/auth.ts";
import { call, GM_PASSWORD, newActor } from "../seed/table.ts";

/** A campaign started by a device of its own, which may then take the GM's seat. */
async function campaign(browser: Browser, name: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const { invite } = (await (await context.request.get("/api/e2e/invite")).json()) as { invite: string };
  const response = await context.request.post("/api/campaigns", {
    data: { name, systemId: "emberdeep", password: GM_PASSWORD, invite },
  });
  expect(response.ok(), `${response.status()}`).toBeTruthy();
  const { id, roomCode } = (await response.json()) as { id: string; roomCode: string };
  return { context, page, id, roomCode };
}

const pool = (page: import("@playwright/test").Page) => page.locator(".pool", { hasText: "Spell Slots" }).locator(".pool-num");

test("a pre-made picks a goal once, and the GM marks it achieved", async ({ browser, baseURL, world }) => {
  const gm = await campaign(browser, "Goals with a GM");
  await gm.context.request.post("/api/table/claim", { data: { playerName: "Gwen", gm: true } });

  const origin = baseURL as string;
  const admin = newActor(world.admin.cookie);
  const form = new FormData();
  form.append("profile", "synthetic");
  form.append("file", new Blob(["%PDF-1.7"], { type: "application/pdf" }), "sheet.pdf");
  const read = await fetch(new URL(`/api/admin/campaigns/${gm.id}/characters/import`, origin), {
    method: "POST",
    headers: { cookie: admin.cookie, "x-forwarded-for": admin.address },
    body: form,
  });
  expect(read.ok, `${read.status}`).toBeTruthy();
  const { id: reading } = (await read.json()) as { id: string };
  expect((await call(origin, admin, "POST", `/api/admin/character-imports/${reading}/commit`, {})).ok).toBeTruthy();

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const player = await context.newPage();
  await player.goto(`/join?code=${gm.roomCode}`);
  await player.getByLabel("Your name").fill("Ana");
  await player.getByRole("button", { name: "Join" }).click();
  await player.getByRole("radio", { name: /Sedge/ }).check();
  await player.getByRole("button", { name: /^Look at Sedge/ }).click();
  await player.getByRole("button", { name: /^Play Sedge/ }).click();

  // Its open goal comes first.
  await expect(player).toHaveURL(/\/choices\?first=1$/);
  await player.getByRole("radio", { name: "Name the drowned." }).check();
  await player.getByRole("button", { name: "Pick it" }).click();
  await expect(player.getByRole("radio", { name: "Guard the ferry crossing." })).toBeDisabled();
  await player.getByRole("link", { name: "Continue to the sheet" }).click();
  await expect(player.locator(".goal-line")).toContainText("Name the drowned.");
  await expect(pool(player)).toHaveText("0");

  await gm.page.goto("/gm");
  await gm.page.getByRole("tab", { name: "Characters" }).click();
  await gm.page.getByRole("button", { name: /Sedge/ }).click();
  await gm.page.getByRole("button", { name: "Achieved" }).click();
  await player.locator(".goal-line").click();
  await expect(player.locator(".play-goal")).toContainText("Achieved. The GM can allow a new one.");
  await expect(pool(player)).toHaveText("1");

  await gm.page.getByRole("button", { name: "Allow a new one" }).click();
  await player.getByRole("link", { name: "Pick your Vow" }).click();
  await expect(player.getByRole("radio", { name: /Name the drowned/ })).toBeDisabled();
  await expect(player.getByRole("radio", { name: "Guard the ferry crossing." })).toBeEnabled();

  await context.close();
  await gm.context.close();
});

test("a sheet of one's own rolls a goal and marks it achieved where no GM plays", async ({ browser }) => {
  const { context, page } = await campaign(browser, "Goals without a GM");
  const claimed = await context.request.post("/api/table/claim", {
    data: { playerName: "Mira", newCharacter: { name: "Osk", pools: { "spell-slots": 3 } } },
  });
  expect(claimed.ok(), `${claimed.status()}`).toBeTruthy();

  await page.goto("/edit?step=card");
  await page.getByLabel("Calling").fill("Warden");
  await page.getByLabel("Calling").blur();
  await page.getByRole("link", { name: "Back to sheet" }).click();
  await page.getByRole("button", { name: "Spell Slots: one less" }).click();
  await expect(pool(page)).toHaveText("2");

  await page.locator(".goal-line").click();
  await page.getByRole("group", { name: /Roll a d6/ }).getByRole("button", { name: "1", exact: true }).click();
  await expect(page.locator(".goal-line")).toContainText("Keep a lamp burning until dawn.");
  await page.locator(".goal-line").click();
  await page.getByRole("button", { name: "Achieved" }).click();
  await expect(page.locator(".play-goal")).toContainText("A new one can be set next session.");
  await expect(pool(page)).toHaveText("3");
  await context.close();
});

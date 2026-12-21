// GM and table-running screens. Tests marked `test.fail` state the correct behaviour of a confirmed defect.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";
import { GM_PASSWORD } from "../seed/table.ts";

type State = Awaited<ReturnType<BrowserContext["storageState"]>>;
let seats: { gm: State; wren: State; roomCode: string };

// One campaign for the file: the harness sees one client address, and joining is rate limited.
// A failed test restarts the worker, so the seats are kept on disk and reused while the server knows them.
const KEPT = join(tmpdir(), "hireling-gm-spec-seats.json");

async function stillSeated(browser: Browser): Promise<boolean> {
  if (!existsSync(KEPT)) return false;
  seats = JSON.parse(readFileSync(KEPT, "utf8")) as typeof seats;
  const context = await browser.newContext({ storageState: seats.gm });
  const answer = await context.request.get("/api/table");
  const seated = answer.ok() && ((await answer.json()) as { mine: unknown }).mine !== null;
  await context.close();
  return seated;
}

test.beforeAll(async ({ browser }) => {
  if (await stillSeated(browser)) return;
  const gm = await browser.newContext();
  const { invite } = (await (await gm.request.get("/api/e2e/invite")).json()) as { invite: string };
  const created = await gm.request.post("/api/campaigns", {
    data: { name: "Spec table", systemId: "emberdeep", password: GM_PASSWORD, invite },
  });
  expect(created.ok()).toBe(true);
  const { roomCode } = (await created.json()) as { roomCode: string };
  expect((await gm.request.post("/api/table/claim", { data: { playerName: "Gwen", gm: true } })).ok()).toBe(true);
  const wren = await browser.newContext();
  expect((await wren.request.post("/api/join", { data: { roomCode } })).ok()).toBe(true);
  const claimed = await wren.request.post("/api/table/claim", {
    data: { playerName: "Ana", newCharacter: { name: "Wren", pools: { "hit-points": 8, "spell-slots": 4 } } },
  });
  expect(claimed.ok()).toBe(true);
  seats = { gm: await gm.storageState(), wren: await wren.storageState(), roomCode };
  writeFileSync(KEPT, JSON.stringify(seats));
});

async function phone(browser: Browser, storageState: State): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ storageState, viewport: { width: 1440, height: 900 } });
  return { context, page: await context.newPage() };
}

/** Both seats on the table, with no scene and no enemy left over from the test before. */
async function table(browser: Browser) {
  const gm = await phone(browser, seats.gm);
  const wren = await phone(browser, seats.wren);
  await gm.page.goto("/gm");
  await wren.page.goto("/play");
  await expect(gm.page.getByText("Synced", { exact: true })).toBeVisible();
  await expect(wren.page.getByText("Synced", { exact: true })).toBeVisible();
  const view = await send(gm.page);
  await send(
    gm.page,
    ...view.npcs.map((npc) => ({ type: "npc.remove", npc: npc.id })),
    ...view.scenes.map((scene) => ({ type: "scene.remove", scene: scene.id })),
  );
  return { gm, wren, roomCode: seats.roomCode };
}

/** Sends commands over a live connection of the page's own seat and answers the last view. */
async function send(page: Page, ...commands: object[]) {
  return page.evaluate(async (list) => {
    const socket = new WebSocket(`ws://${location.host}/api/table/socket`);
    type View = {
      npcs: { id: string; label: string; pools: Record<string, { value: number }> }[];
      scenes: { id: string; name: string; current: boolean }[];
    };
    let view: View | undefined;
    const answered = new Map<string, () => void>();
    await new Promise<void>((resolve) => {
      socket.onmessage = ({ data }) => {
        const message = JSON.parse(String(data)) as { type: string; id?: string; view?: View };
        if (message.view) {
          view = message.view;
          resolve();
        }
        if (message.id) answered.get(message.id)?.();
      };
    });
    for (const command of list) {
      const id = crypto.randomUUID();
      await new Promise<void>((resolve) => {
        answered.set(id, resolve);
        socket.send(JSON.stringify({ type: "command", id, command }));
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    socket.close();
    return view as View;
  }, commands);
}

const enemy = (label: string, more: object = {}) => ({
  type: "npc.add",
  label,
  count: 1,
  listed: false,
  pool: { id: "hit-points", max: 8 },
  ...more,
});
const row = (page: Page, label: string) =>
  page.locator("li.npc", { has: page.locator(".npc-name", { hasText: new RegExp(`^${label}$`) }) });
const tick = (page: Page, label: string) => row(page, label).locator("input.tick").first();

test("one hit on several enemies is one change to undo, and players see listed names only", async ({ browser }) => {
  const { gm, wren } = await table(browser);
  await send(gm.page, enemy("Seen", { listed: true }), enemy("Unseen"));
  await tick(gm.page, "Seen").check();
  await tick(gm.page, "Unseen").check();
  await gm.page.getByRole("button", { name: "Log 1 damage on 2" }).click();
  for (const label of ["Seen", "Unseen"]) await expect(row(gm.page, label)).toContainText("1/8");
  await gm.page.getByRole("button", { name: "Undo" }).click();
  for (const label of ["Seen", "Unseen"]) await expect(row(gm.page, label)).toContainText("0/8");
  await wren.page.goto("/party");
  await expect(wren.page.getByText("In the scene: Seen.")).toBeVisible();
  await expect(wren.page.locator("body")).not.toContainText("Unseen");
});

test("the second pool's plus changes the second pool", async ({ browser }) => {
  const { gm } = await table(browser);
  await send(gm.page, enemy("Mage", { extra: [{ id: "spell-slots", max: 3 }] }));
  // A second pool is behind the name.
  await row(gm.page, "Mage").locator(".npc-expand").click();
  await row(gm.page, "Mage").getByRole("button", { name: "Mage: one more" }).click();
  await expect(row(gm.page, "Mage")).toContainText("1/3", { timeout: 3000 });
});

test("damage fills the harm pool, not the first one", async ({ browser }) => {
  const { gm } = await table(browser);
  await send(gm.page, enemy("Swap", { pool: { id: "spell-slots", max: 4 }, extra: [{ id: "hit-points", max: 8 }] }));
  await tick(gm.page, "Swap").check();
  await gm.page.getByRole("button", { name: "Log 1 damage on 1" }).click();
  await expect(row(gm.page, "Swap")).toContainText("1/8", { timeout: 3000 });
});

test("Ctrl+Z works while the enemy checkbox has focus", async ({ browser }) => {
  const { gm } = await table(browser);
  await send(gm.page, enemy("Brute"));
  await tick(gm.page, "Brute").check();
  // Safari does not focus a checkbox that is clicked.
  await tick(gm.page, "Brute").focus();
  await gm.page.keyboard.press("Enter");
  await expect(row(gm.page, "Brute")).toContainText("1/8");
  await gm.page.keyboard.press("Control+z");
  await expect(row(gm.page, "Brute")).toContainText("0/8", { timeout: 3000 });
});

test("a second group of one name continues the numbering", async ({ browser }) => {
  const { gm } = await table(browser);
  const view = await send(gm.page, enemy("Wight", { count: 2 }), enemy("Wight", { count: 2 }));
  expect(new Set(view.npcs.map((npc) => npc.label)).size).toBe(4);
});

test("Undo pressed early takes back the whole bulk hit", async ({ browser }) => {
  const { gm } = await table(browser);
  await send(gm.page, enemy("Pack", { count: 6 }));
  await gm.page.routeWebSocket(/api\/table\/socket/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) => setTimeout(() => socket.send(message), 150));
  });
  await gm.page.reload();
  for (let i = 1; i <= 6; i++) await tick(gm.page, `Pack ${i}`).check();
  await gm.page.getByRole("button", { name: "Log 1 damage on 6" }).click();
  await gm.page.getByRole("button", { name: "Undo" }).click();
  await gm.page.waitForTimeout(3000);
  await expect(gm.page.locator("li.npc .count").filter({ hasText: "0/8" })).toHaveCount(6, { timeout: 1000 });
});

test("removing the running scene shows players nothing of another scene", async ({ browser }) => {
  const { gm, wren } = await table(browser);
  await send(gm.page, { type: "scene.add", name: "First" }, enemy("Ambusher", { listed: true }));
  const view = await send(gm.page, { type: "scene.add", name: "Second" });
  const second = view.scenes.find((scene) => scene.current);
  await send(gm.page, { type: "scene.remove", scene: second?.id });
  await wren.page.goto("/party");
  await expect(wren.page.getByRole("heading", { level: 1, name: "Party" })).toBeVisible();
  await wren.page.waitForTimeout(1000);
  await expect(wren.page.locator("body")).not.toContainText("Ambusher", { timeout: 1000 });
});

test("the end-of-session line says who reads it", async ({ browser }) => {
  const { gm } = await table(browser);
  await gm.page.goto("/session/end");
  await expect(gm.page.locator("label", { has: gm.page.locator('input[name="session-note"]') })).toContainText(
    /everyone|players/i,
    { timeout: 3000 },
  );
});

test("a replaced adventure's scene is not taken for the old one", async ({ browser, browserName }) => {
  test.skip(browserName === "webkit", "Playwright's WebKit cannot serve a request that passes the service worker");
  const { gm, roomCode } = await table(browser);
  const scene = (title: string) => ({ title, page: 1, text: "Text.", npcs: [], tests: [], facts: [] });
  await gm.context.request.post(`/api/e2e/adventure?room=${roomCode}`, { data: { scenes: [scene("Toll House")] } });
  await gm.page.goto("/adventure/0");
  await gm.page.getByRole("button", { name: "Use this scene" }).click();
  await expect(gm.page.getByText("Already set up and running.")).toBeVisible();
  // The harness only inserts, so the replacement is served to the page.
  await gm.page.route("**/api/table/adventure", (route) => route.fulfill({ json: { scenes: [scene("Ferry")] } }));
  await gm.page.reload();
  await expect(gm.page.getByRole("button", { name: "Use this scene" })).toBeVisible({ timeout: 3000 });
});

test("a phone without the GM seat reads GM material only after the warning", async ({ browser }) => {
  const { gm, roomCode } = await table(browser);
  const passage = { title: "Toll House", page: 1, text: "Text.", npcs: [], tests: [], facts: [] };
  await gm.context.request.post(`/api/e2e/adventure?room=${roomCode}`, { data: { scenes: [passage] } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  expect((await context.request.post("/api/join", { data: { roomCode } })).ok()).toBe(true);
  expect((await context.request.post("/api/table/unlock", { data: { password: GM_PASSWORD } })).ok()).toBe(true);
  const { campaign } = (await (await context.request.get("/api/table")).json()) as { campaign: { id: string } };
  expect((await context.request.get("/api/table/adventure")).status()).toBe(404);

  const page = await context.newPage();
  await page.goto(`/campaigns/${campaign.id}`);
  await page.getByRole("button", { name: "Open GM material" }).click();
  await expect(page.getByText("This shows what only the GM should know.")).toBeVisible();
  await page.getByRole("button", { name: "Show the adventure" }).click();
  await page.getByRole("link", { name: /Toll House/ }).click();
  await expect(page.getByText("Text.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use this scene" })).toHaveCount(0);
  await page.getByRole("link", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Open GM material" })).toBeVisible();
  await page.goto("/adventure/0");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Not at the table");
  await context.close();
});

// Last: it frees the character the other tests use.
test("the GM sees that a player left the phone", async ({ browser }) => {
  const { gm, wren } = await table(browser);
  await gm.page.getByRole("heading", { name: "Join code" }).click();
  const list = gm.page.locator("section[aria-labelledby=table] li", { hasText: "Wren" });
  await expect(list).toBeVisible();
  await expect(list).toContainText("On a phone");
  await wren.context.request.post("/api/table/leave");
  await expect(list).toContainText("Not on a phone", { timeout: 5000 });
});

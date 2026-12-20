// Player flows. A test marked with test.fail() asserts the correct behaviour of a known defect.
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";
import { GM_PASSWORD } from "../seed/table.ts";

// One table serves the whole file: the harness server sees a single address, so joining, claiming and
// creating campaigns are limited to ten a minute for all specs together. Tests run in order, and the
// ones that give a seat away come last.
type State = Awaited<ReturnType<BrowserContext["storageState"]>>;
let roomCode = "";
const seats: Partial<Record<"gm" | "wren" | "osk", State>> = {};

/** A device of its own. */
async function phone(browser: Browser, storageState?: State) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...(storageState ? { storageState } : {}) });
  return { context, page: await context.newPage() };
}
type Phone = Awaited<ReturnType<typeof phone>>;

async function post(device: Phone, path: string, data: object) {
  const response = await device.context.request.post(path, { data });
  expect(response.ok(), `${path} ${response.status()}`).toBeTruthy();
  return response;
}

const synced = (page: Page) => expect(page.locator(".screen-head .tag", { hasText: "Synced" })).toBeVisible();

/** A campaign with its GM and the two players Wren and Osk. */
test.beforeAll(async ({ browser }) => {
  if (roomCode) return;
  const gm = await phone(browser);
  const { invite } = (await (await gm.context.request.get("/api/e2e/invite")).json()) as { invite: string };
  const created = await post(gm, "/api/campaigns", {
    name: "Player spec",
    systemId: "emberdeep",
    password: GM_PASSWORD,
    invite,
  });
  roomCode = ((await created.json()) as { roomCode: string }).roomCode;
  await post(gm, "/api/table/claim", { playerName: "Gwen", gm: true });
  seats.gm = await gm.context.storageState();
  for (const [key, playerName, name] of [["wren", "Ana", "Wren"], ["osk", "Mira", "Osk"]] as const) {
    const device = await phone(browser);
    await post(device, "/api/join", { roomCode });
    await post(device, "/api/table/claim", {
      playerName,
      newCharacter: { name, pools: { "hit-points": 9, "spell-slots": 3 } },
    });
    seats[key] = await device.context.storageState();
    await device.context.close();
  }
  await gm.context.close();
});

async function table(browser: Browser) {
  return {
    roomCode,
    gm: await phone(browser, seats.gm),
    wren: await phone(browser, seats.wren),
    osk: await phone(browser, seats.osk),
  };
}

/** What the phone keeps for the campaign in use. */
const kept = (page: Page, name: string) =>
  page.evaluate((key) => localStorage.getItem(`${key}:${localStorage.getItem("hireling.campaign")}`), name);

const hurt = (page: Page) => page.getByRole("button", { name: /Hurt/ });
const hitPoints = (page: Page) => page.locator(".pool", { hasText: "Hit Points" }).locator(".pool-num");

test("a double tap on a pool is two changes, one Undo takes back one", async ({ browser }) => {
  const { wren } = await table(browser);
  await wren.page.goto("/play");
  await synced(wren.page);
  const before = Number(await hitPoints(wren.page).innerText());
  await hurt(wren.page).dblclick();
  await expect(hitPoints(wren.page)).toHaveText(String(before + 2));
  await wren.page.getByRole("button", { name: "Undo" }).click();
  await expect(hitPoints(wren.page)).toHaveText(String(before + 1));
});

test("own pool changes made offline are sent once after reconnecting", async ({ browser }) => {
  const { wren } = await table(browser);
  let down = false;
  const sockets: { close(): Promise<void> }[] = [];
  await wren.context.routeWebSocket(/\/api\/table\/socket/, (socket) => {
    if (down) return void socket.close();
    sockets.push(socket);
    socket.connectToServer();
  });
  await wren.page.goto("/play");
  await synced(wren.page);
  const before = Number(await hitPoints(wren.page).innerText());
  down = true;
  for (const socket of sockets) await socket.close();
  await expect(wren.page.locator(".screen-head .tag", { hasText: "Offline" })).toBeVisible();
  await hurt(wren.page).click();
  await hurt(wren.page).click();
  await wren.page.reload();
  await expect(hitPoints(wren.page)).toHaveText(String(before + 2));
  down = false;
  await synced(wren.page);
  await wren.page.reload();
  await synced(wren.page);
  await expect(hitPoints(wren.page)).toHaveText(String(before + 2));
});

test("a new note is private until it is shared", async ({ browser }) => {
  const { wren, osk } = await table(browser);
  await wren.page.goto("/journal");
  await synced(wren.page);
  await wren.page.getByLabel("Add a note").fill("Only mine");
  await wren.page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(wren.page.getByText("Only mine")).toBeVisible();
  await osk.page.goto("/journal");
  await synced(osk.page);
  await expect(osk.page.getByText("Only mine")).toHaveCount(0);
});

test("Choose with nobody ticked does not send a note to the party", async ({ browser }) => {
  const { wren, osk } = await table(browser);
  await wren.page.goto("/journal");
  await synced(wren.page);
  const composer = wren.page.locator("form.compose");
  await composer.getByLabel("Add a note").focus();
  await composer.getByRole("radio", { name: "Party" }).check();
  await composer.getByRole("radio", { name: "Choose" }).check();
  await composer.getByLabel("Add a note").fill("For nobody yet");
  await composer.getByRole("button", { name: "Add", exact: true }).click();
  await expect(wren.page.locator(".entries").getByText("For nobody yet")).toBeVisible();
  await osk.page.goto("/journal");
  await synced(osk.page);
  await expect(osk.page.getByText("Session 1")).toBeVisible();
  await expect(osk.page.getByText("For nobody yet")).toHaveCount(0, { timeout: 2000 });
});

test("a room code typed in two groups is accepted", async ({ browser }) => {
  const { roomCode } = await table(browser);
  const device = await phone(browser);
  const response = await device.context.request.post("/api/join", {
    data: { roomCode: `${roomCode.slice(0, 3)} ${roomCode.slice(3)}` },
  });
  expect(response.status()).toBe(204);
});

test("a claim address without a character leads back to the list", async ({ browser }) => {
  const { roomCode } = await table(browser);
  const device = await phone(browser);
  await post(device, "/api/join", { roomCode });
  await device.page.goto("/claim?step=takeover&c=nobody");
  await expect(device.page.getByRole("heading", { level: 1, name: "Who are you playing?" })).toBeVisible({
    timeout: 2000,
  });
});

test("Undo in a test panel leaves an earlier change alone", async ({ browser }) => {
  const { gm, wren } = await table(browser);
  await wren.page.goto("/play");
  await synced(wren.page);
  const before = Number(await hitPoints(wren.page).innerText());
  await hurt(wren.page).click();
  await expect(hitPoints(wren.page)).toHaveText(String(before + 1));
  await gm.page.goto("/gm");
  await synced(gm.page);
  const id = await wren.page.evaluate(() => {
    const cache = JSON.parse(localStorage.getItem(`hireling.cache:${localStorage.getItem("hireling.campaign")}`) as string);
    return cache.view.characters.find((c: { mine: boolean }) => c.mine).id as string;
  });
  await gm.page.evaluate(async (character) => {
    const socket = new WebSocket(`${location.origin.replace("http", "ws")}/api/table/socket`);
    await new Promise((resolve) => socket.addEventListener("message", resolve, { once: true }));
    const id = crypto.randomUUID();
    const answered = new Promise((resolve) =>
      socket.addEventListener("message", ({ data }) => String(data).includes('"ack"') && resolve(data)),
    );
    const command = { type: "test.declare", who: { character }, test: "saving-throw" };
    socket.send(JSON.stringify({ type: "command", id, command }));
    await answered;
    socket.close();
  }, id);
  const panel = wren.page.locator("section.result");
  await expect(panel).toBeVisible();
  const undo = panel.getByRole("button", { name: /Undo/ });
  if (await undo.count()) await undo.click();
  await wren.page.waitForTimeout(1500);
  await expect(hitPoints(wren.page)).toHaveText(String(before + 1), { timeout: 1000 });
});

test("a double tap adds a rulebook ability once", async ({ browser }) => {
  const { wren } = await table(browser);
  await wren.page.goto("/edit?step=abilities");
  await synced(wren.page);
  await wren.page.getByRole("button", { name: "Add Lamplight Ward" }).dblclick();
  await wren.page.waitForTimeout(1500);
  await expect(wren.page.locator(".sheet-entry")).toHaveCount(1, { timeout: 1000 });
});

test("an own score without a value is not stored as 0", async ({ browser }) => {
  const { wren } = await table(browser);
  await wren.page.goto("/edit?step=attributes");
  await synced(wren.page);
  await wren.page.getByLabel("Add your own attribute").fill("Luck");
  await wren.page.getByRole("button", { name: "Add attribute" }).click();
  await wren.page.waitForTimeout(1500);
  await expect(wren.page.getByRole("spinbutton", { name: "Luck" })).toHaveCount(0, { timeout: 1000 });
});

test("a change made offline survives the loss of localStorage", async ({ browser }) => {
  const { wren } = await table(browser);
  await wren.page.goto("/play");
  await synced(wren.page);
  const before = Number(await hitPoints(wren.page).innerText());
  await wren.context.setOffline(true);
  await hurt(wren.page).click();
  await expect.poll(() => kept(wren.page, "hireling.unsent")).not.toBeNull();
  // The database takes the copy a moment after the tap; the app is killed only after that.
  await expect
    .poll(() =>
      wren.page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const open = indexedDB.open("hireling", 1);
            open.onerror = () => resolve(false);
            open.onsuccess = () => {
              const key = `hireling.unsent:${localStorage.getItem("hireling.campaign")}`;
              const get = open.result.transaction("kept").objectStore("kept").get(key);
              get.onsuccess = () => resolve(get.result !== undefined);
              get.onerror = () => resolve(false);
            };
          }),
      ),
    )
    .toBe(true);
  // As after the app was killed before the browser wrote localStorage to disk.
  await wren.page.evaluate(() => localStorage.removeItem(`hireling.unsent:${localStorage.getItem("hireling.campaign")}`));
  await wren.page.close();
  await wren.context.setOffline(false);
  const again = await wren.context.newPage();
  await again.goto("/play");
  await synced(again);
  await expect(hitPoints(again)).toHaveText(String(before + 1));
});

test("joining the same campaign again keeps unsent changes", async ({ browser }) => {
  const { roomCode, wren } = await table(browser);
  await wren.context.routeWebSocket(/\/api\/table\/socket/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((raw) => {
      const message = JSON.parse(String(raw)) as { type: string; id: string };
      if (message.type !== "command") return server.send(raw);
      socket.send(JSON.stringify({ type: "refused", id: message.id, reason: "server" }));
    });
  });
  await wren.page.goto("/play");
  await synced(wren.page);
  await hurt(wren.page).click();
  await expect(wren.page.locator(".screen-head .tag", { hasText: "Unsent" })).toBeVisible();
  await wren.page.goto("/join");
  await wren.page.getByLabel("Room code").fill(roomCode);
  await wren.page.getByLabel("Your name").fill("Ana");
  await wren.page.getByRole("button", { name: "Join" }).click();
  await expect(wren.page.getByRole("heading", { level: 1, name: "Who are you playing?" })).toBeVisible();
  expect(await kept(wren.page, "hireling.unsent")).not.toBeNull();
});

test("a journal entry can be seen at 320px with 200% text", async ({ browser }) => {
  const { wren } = await table(browser);
  await wren.page.setViewportSize({ width: 320, height: 640 });
  await wren.page.goto("/journal");
  await synced(wren.page);
  await wren.page.getByLabel("Add a note").fill("Readable entry");
  await wren.page.getByRole("button", { name: "Add", exact: true }).click();
  // The row of a note on its way is replaced by the recorded one, which has a time: only that one stays.
  const row = wren.page.locator(".entries li", { hasText: "Readable entry" });
  const entry = row.filter({ has: wren.page.locator(".entry-time") }).locator("p").first();
  await expect(entry).toBeVisible();
  await wren.page.addStyleTag({ content: "html { font-size: 200% !important }" });
  await expect(entry).toBeVisible();
  await entry.scrollIntoViewIfNeeded();
  const uncovered = await entry.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + 5, box.top + box.height / 2);
    return Boolean(top && element.contains(top));
  });
  expect(uncovered).toBe(true);
});

test("leaving asks first, and Stay changes nothing", async ({ browser }) => {
  const { wren } = await table(browser);
  await wren.page.goto("/leave");
  await wren.page.getByRole("link", { name: /Let go of this character/ }).click();
  await wren.page.getByRole("link", { name: "Stay" }).click();
  await wren.page.goto("/play");
  await expect(wren.page.getByRole("heading", { level: 1, name: /Wren/ })).toBeVisible();
  await wren.page.goto("/leave/free");
  await wren.page.getByRole("button", { name: /^Let go of / }).click();
  await expect(wren.page.getByRole("link", { name: /Join a table/ })).toBeVisible();
  await wren.page.goBack();
  await expect(wren.page.getByText("This phone holds no character")).toBeVisible();
});

test("a GM who gave up the seat takes it again without the password", async ({ browser }) => {
  const { gm } = await table(browser);
  await post(gm, "/api/table/leave", {});
  await gm.page.goto("/claim?step=gm");
  await gm.page.getByLabel("Your name").fill("Gwen");
  await gm.page.getByRole("button", { name: "Take the GM seat" }).click();
  await expect(gm.page).toHaveURL(/\/gm$/);
});

test("one phone joins two campaigns, switches both ways and keeps both characters", async ({ browser }) => {
  const { roomCode, wren } = await table(browser);
  const other = await phone(browser);
  const { invite } = (await (await other.context.request.get("/api/e2e/invite")).json()) as { invite: string };
  const created = await post(other, "/api/campaigns", {
    name: "Second table",
    systemId: "emberdeep",
    password: GM_PASSWORD,
    invite,
  });
  const second = ((await created.json()) as { roomCode: string }).roomCode;

  const device = await phone(browser);
  const page = device.page;
  const join = async (code: string, character: string) => {
    await page.goto(`/join?code=${code}`);
    const field = page.getByLabel("Your name");
    if (await field.count()) await field.fill("Sam");
    await page.getByRole("button", { name: "Join" }).click();
    await page.getByRole("radio", { name: "Add my sheet" }).check();
    await page.getByRole("button", { name: "Add my sheet" }).click();
    await page.getByLabel("Name", { exact: true }).fill(character);
    for (const step of ["Numbers", "Abilities and items", "Pools", "Background", "Check"]) {
      await page.getByRole("button", { name: `Next: ${step}` }).click();
    }
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL(/\/play$/);
  };
  await join(roomCode, "Ashe");
  // The name is known now and is not asked for again.
  await page.goto("/join");
  await expect(page.getByText("Your name: Sam")).toBeVisible();
  await join(second, "Birch");

  const switchTo = async (campaign: string, character: string) => {
    await page.goto("/");
    await page.getByRole("button", { name: `Switch to ${campaign}` }).click();
    await expect(page.getByRole("heading", { level: 1, name: character })).toBeVisible();
    await synced(page);
    await expect(page.getByText("This phone holds no character")).toHaveCount(0);
  };
  await switchTo("Player spec", "Ashe");
  await switchTo("Second table", "Birch");
  await switchTo("Player spec", "Ashe");

  await page.goto("/");
  await page.getByRole("button", { name: "Remove Player spec from this phone" }).click();
  await page.getByRole("button", { name: "Remove from this phone", exact: true }).click();
  await expect(page.getByText("Player spec")).toHaveCount(0);
  await switchTo("Second table", "Birch");
  await wren.context.close();
});

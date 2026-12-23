import { expect, type Locator, type Page, test } from "@playwright/test";
import { type Scenario, mockAdminApi } from "./admin-api.ts";
import { open, PHONE } from "./checks.ts";
import { expectSteadyLoad, expectStill, watchShifts } from "./still.ts";
import { mockTableApi, type TableScenario } from "./table-api.ts";

const LAPTOP = { name: "laptop", width: 1366, height: 768, text: 16 };
/** Web vitals call 0.1 good; screens whose space is reserved shift next to nothing. */
const LIMIT = 0.02;
const SLOW = { rest: 400, socket: 800 };
const FONT_DELAY = 150;

const synced = (page: Page) => page.getByText("Synced", { exact: true });

interface Load {
  url: string;
  table?: TableScenario;
  admin?: Scenario;
  sizes?: (typeof PHONE)[];
  /** On the screen once its data is there. */
  ready: (page: Page) => ReturnType<Page["locator"]>;
}

const LOADS: Record<string, Load> = {
  "start with several campaigns": {
    url: "/",
    table: { several: true },
    sizes: [PHONE, LAPTOP],
    ready: (page) => page.getByRole("button", { name: /^Remove Ferry/ }),
  },
  "choose a character": {
    url: "/claim",
    table: { seat: "none" },
    ready: (page) => page.getByRole("radio").first(),
  },
  "player sheet": { url: "/play", table: {}, ready: synced },
  "GM table": { url: "/gm", table: { seat: "gm" }, sizes: [PHONE, LAPTOP], ready: synced },
  party: { url: "/party", table: {}, ready: synced },
  journal: { url: "/journal", table: {}, ready: (page) => page.getByText("Share or delete").first() },
  rules: { url: "/rules", table: {}, ready: (page) => page.getByRole("link", { name: "A section that stands alone" }) },
  "rule entry": { url: "/rules/daze", table: {}, ready: (page) => page.getByRole("heading", { name: /^Daze above/ }) },
  "admin checklist": { url: "/admin", admin: {}, ready: (page) => page.getByRole("link").first() },
  "campaign page": {
    url: "/admin/campaigns/c1",
    admin: {},
    ready: (page) => page.getByRole("button", { name: "Delete this campaign" }),
  },
  "admin import": { url: "/admin/import", admin: {}, ready: (page) => page.getByRole("button", { name: "Delete import" }).first() },
  "admin review": { url: "/admin/imports/j1/review", admin: {}, ready: (page) => page.locator(".entry-row").first() },
};

for (const [name, load] of Object.entries(LOADS)) {
  for (const size of load.sizes ?? [PHONE]) {
    test(`${name} holds still while it loads, ${size.name}`, async ({ page, browserName }) => {
      test.skip(browserName !== "chromium", "only Chromium reports layout shifts");
      await watchShifts(page);
      // Fonts that take a while, but less than the data: one asked for only with the data would swap in
      // after it and move things, as on a slow machine.
      await page.route("**/*.woff2", async (route) => {
        await new Promise((done) => setTimeout(done, FONT_DELAY));
        await route.continue();
      });
      if (load.admin) await mockAdminApi(page, { ...load.admin, delay: SLOW.rest });
      else await mockTableApi(page, { ...load.table, delay: SLOW });
      await open(page, load.url, size);
      await expect(load.ready(page)).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectSteadyLoad(page, LIMIT);
    });
  }
}

const sheetControls = (page: Page) => ({
  "pool step": page.locator(".pool .step-btn"),
  "condition": page.locator(".sheet-strip .chip"),
  "remove condition": page.locator(".sheet-strip .chip-remove"),
  "add condition": page.getByRole("button", { name: "Add condition" }),
  "dock action": page.locator(".dock-action .btn"),
  "navigation": page.locator(".bottom-nav a"),
});

const rosterControls = (page: Page, size: typeof PHONE) => ({
  "enemy tick": page.locator(".npc .tick"),
  "enemy name": page.locator(".npc .npc-name"),
  "enemy step": page.locator(".npc .step-btn"),
  // A laptop has the three columns side by side and no tabs.
  ...(size === LAPTOP ? {} : { "tab": page.getByRole("tab") }),
});

const WIDE = { name: "wide window", width: 1920, height: 1080, text: 16 };
const WIDEST = { name: "very wide window", width: 2560, height: 1440, text: 16 };
const SECTIONS = ["Rules", "Party", "Journal"];

/** Where the frame of a screen stands: the navigation, the title's corner and the tools. */
const frame = (page: Page) =>
  page.evaluate(() => {
    const at = (selector: string) =>
      [...document.querySelectorAll(selector)].map((element) => {
        const box = element.getBoundingClientRect();
        return [box.x, box.y, box.width, box.height].map((n) => Math.round(n));
      });
    const title = document.querySelector("h1")?.getBoundingClientRect();
    const head = document.querySelector(".screen-head")?.getBoundingClientRect();
    return {
      navigation: at(".bottom-nav a"),
      tools: at(".head-tools .head-btn"),
      title: title ? [Math.round(title.x), Math.round(title.y)] : null,
      head: head ? [Math.round(head.x), Math.round(head.y), Math.round(head.width), Math.round(head.height)] : null,
    };
  });

for (const seat of ["gm", "player"] as const) {
  for (const size of [PHONE, LAPTOP, WIDE, WIDEST]) {
    test(`the frame stands still from section to section, ${seat}, ${size.name}`, async ({ page }) => {
      await mockTableApi(page, { seat });
      await open(page, seat === "gm" ? "/gm" : "/play", size);
      await expect(synced(page)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // A phone's header grows with a long name: there the navigation, the tools and the title's corner are the frame.
      const seen = async () => {
        const { head, ...rest } = await frame(page);
        return size === PHONE ? rest : { head, ...rest };
      };
      const home = await seen();
      for (const section of [...SECTIONS, seat === "gm" ? "Table" : "Sheet"]) {
        // A tap right after arriving is taken for a second tap on what led here, and ignored.
        await page.waitForTimeout(450);
        await page.locator(".bottom-nav a", { hasText: section }).click();
        await expect(page.locator('.bottom-nav a[aria-current="page"]')).toHaveText(section);
        await expect(synced(page)).toBeVisible();
        expect(await seen(), section).toEqual(home);
      }
    });
  }
}

for (const size of [PHONE, LAPTOP]) {
  test(`the header stays in view while a rule page scrolls, ${size.name}`, async ({ page }) => {
    await mockTableApi(page, {});
    await open(page, "/rules/daze", { ...size, height: 700 });
    await expect(page.getByRole("button", { name: /^Search/ })).toBeVisible();
    await page.mouse.wheel(0, 2000);
    await page.waitForFunction(() => scrollY > 100);
    await expect(page.locator(".screen-head")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: /^Search/ })).toBeInViewport({ ratio: 1 });
  });
}

test("choosing a chapter moves nothing of the rulebook, laptop", async ({ page }) => {
  await mockTableApi(page);
  await open(page, "/rules", LAPTOP);
  const chapters = page.locator(".chapter-list a[href*=chapter]");
  const parts = { chapter: page.locator(".chapter-list a"), search: page.getByRole("searchbox"), head: page.locator(".screen-head") };
  const panel = page.locator(".chapter-sections");
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  for (const at of [(await chapters.count()) - 1, 0]) {
    await expectStill(page, parts, async () => {
      await chapters.nth(at).click();
      await expect(chapters.nth(at)).toHaveAttribute("aria-current", "true");
    });
    expect(await panel.boundingBox()).toEqual(box);
  }
});

test(`changing the tab moves nothing of the GM table's frame, ${PHONE.name}`, async ({ page }) => {
  await mockTableApi(page, { seat: "gm", npcs: 3 });
  await open(page, "/gm", PHONE);
  await expect(synced(page)).toBeVisible();
  const parts = { tab: page.getByRole("tab"), navigation: page.locator(".bottom-nav a"), "dock action": page.locator(".dock-action .gm-actions .btn"), tools: page.locator(".head-btn") };
  for (const name of ["Characters", "Tools", "Enemies"]) {
    await expectStill(page, parts, async () => {
      await page.getByRole("tab", { name }).click();
      await expect(page.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    });
  }
});

test(`going offline moves nothing on the player sheet, ${PHONE.name}`, async ({ page }) => {
  const table = await mockTableApi(page);
  await open(page, "/play", PHONE);
  await expect(synced(page)).toBeVisible();
  await expectStill(page, sheetControls(page), async () => {
    table.drop();
    await expect(page.getByText("Offline. No reminders until you are back.", { exact: true })).toBeVisible();
  });
});

for (const size of [PHONE, LAPTOP]) {
  test(`going offline moves nothing on the GM table, ${size.name}`, async ({ page }) => {
    const table = await mockTableApi(page, { seat: "gm" });
    await open(page, "/gm", size);
    await expect(synced(page)).toBeVisible();
    await expectStill(page, rosterControls(page, size), async () => {
      table.drop();
      await expect(page.getByText("Changes need a connection.")).toBeVisible();
    });
  });
}

test(`a condition from someone else moves nothing on the player sheet, ${PHONE.name}`, async ({ page }) => {
  const table = await mockTableApi(page);
  await open(page, "/play", PHONE);
  await expect(synced(page)).toBeVisible();
  const controls = { ...sheetControls(page), "condition": page.locator(".sheet-strip .chip").filter({ hasText: /Shaken|Soaked/ }) };
  await expectStill(page, controls, async () => {
    table.push((view) => view.characters[0]?.conditions?.push({ instance: "new", text: "Blinded by the lamp" }));
    await expect(page.getByText("Blinded by the lamp").first()).toBeAttached();
  });
});

for (const size of [PHONE, LAPTOP]) {
  test(`selecting enemies moves nothing on the GM table, ${size.name}`, async ({ page }) => {
    await mockTableApi(page, { seat: "gm", npcs: 3 });
    await open(page, "/gm", size);
    await expect(synced(page)).toBeVisible();
    const controls = { ...rosterControls(page, size), "zones": page.locator(".zones") };
    await expectStill(page, controls, async () => {
      // Dispatched, so that the test itself never scrolls.
      for (const name of ["Wight 2", "Toll keeper"]) await page.getByRole("checkbox", { name }).dispatchEvent("click");
      await expect(page.getByRole("button", { name: /^Hurt 1 on 2/ })).toBeAttached();
    });
  });
}

for (const size of [PHONE, LAPTOP]) {
  test(`the damage bar covers no enemy, ${size.name}`, async ({ page }) => {
    await mockTableApi(page, { seat: "gm", npcs: 12 });
    await open(page, "/gm", size);
    await expect(synced(page)).toBeVisible();
    const rows = page.locator(".npc");
    await rows.first().locator(".tick").check();
    const bar = page.locator(".hit-bar");
    await expect(bar).toBeVisible();
    // As far down as the list goes, the last row ends above the bar.
    await rows.last().evaluate((row) => {
      row.scrollIntoView({ block: "center" });
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    const [last, top] = await Promise.all([rows.last().boundingBox(), bar.boundingBox()]);
    expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual((top?.y ?? 0) + 0.5);
  });
}

/** The form's fields and buttons, without what the error itself adds. */
const formControls = (page: Page) => ({
  "field": page.locator(".screen-main input"),
  "button": page.locator(".screen-main button, .screen-foot button"),
});

test(`a name already taken moves nothing in the new sheet, ${PHONE.name}`, async ({ page }) => {
  await mockTableApi(page, { seat: "none" });
  await open(page, "/add?step=about", PHONE);
  const name = page.getByLabel("Name", { exact: true });
  await name.fill("Osk Ferrow");
  await expectStill(page, formControls(page), async () => {
    await name.blur();
    await expect(page.getByText(/already called/)).toBeVisible();
  });
});

test(`a missing name moves nothing in the new sheet, ${PHONE.name}`, async ({ page }) => {
  await mockTableApi(page, { seat: "none" });
  await open(page, "/add?step=about", PHONE);
  await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expectStill(page, formControls(page), async () => {
    await page.getByRole("button", { name: /^Next/ }).dispatchEvent("click");
    await expect(page.getByText("Give the character a name.")).toBeVisible();
  });
});

test(`a wrong PIN moves nothing in the form, ${PHONE.name}`, async ({ page }) => {
  await mockTableApi(page, { seat: "none" });
  await open(page, "/claim?step=pin&c=osk", PHONE);
  await page.getByLabel("Your name").fill("Ana");
  await page.getByLabel("PIN", { exact: true }).fill("000000");
  await expectStill(page, formControls(page), async () => {
    await page.getByRole("button", { name: "Take this character" }).dispatchEvent("click");
    await expect(page.getByRole("alert")).toBeVisible();
  });
});

const SMALL = { name: "small phone", width: 320, height: 640, text: 16 };
const box = async (locator: Locator) => (await locator.boundingBox()) ?? { x: -1, y: -1, width: -1, height: -1 };

test(`going offline moves nothing on the player sheet, ${SMALL.name}`, async ({ page }) => {
  const table = await mockTableApi(page);
  await open(page, "/play", SMALL);
  await expect(synced(page)).toBeVisible();
  await expectStill(page, sheetControls(page), async () => {
    table.drop();
    await expect(page.getByText("Offline. No reminders until you are back.", { exact: true })).toBeVisible();
  });
});

test(`a condition on the strip is one line, ${SMALL.name}`, async ({ page }) => {
  await mockTableApi(page, { conditions: 1 });
  await open(page, "/play", SMALL);
  const text = page.locator(".sheet-strip .chip-text").first();
  await expect(text).toBeVisible();
  expect((await box(text)).height).toBeLessThan(24);
  // A word of the usual length fits whole.
  const needed = await text.evaluate((element) => {
    const pen = document.createElement("canvas").getContext("2d");
    if (!pen) return Infinity;
    pen.font = getComputedStyle(element).font;
    return pen.measureText("Frightened\u2026").width;
  });
  expect((await box(text)).width).toBeGreaterThanOrEqual(needed);
});

test(`the enemy list reaches the damage dock, ${PHONE.name}`, async ({ page }) => {
  await mockTableApi(page, { seat: "gm", npcs: 12 });
  await open(page, "/gm", PHONE);
  await expect(synced(page)).toBeVisible();
  const action = await box(page.locator(".dock-action"));
  // Just above what the dock paints, the list is what is seen and tapped.
  const hit = await page.evaluate(
    (y) => Boolean(document.elementFromPoint(innerWidth / 2, y)?.closest(".npcs")),
    action.y - 14,
  );
  expect(hit).toBe(true);
});

for (const size of [SMALL, PHONE, LAPTOP]) {
  test(`opening an enemy keeps its line and lines up what opens, ${size.name}`, async ({ page }) => {
    const table = await mockTableApi(page, { seat: "gm" });
    await open(page, "/gm", size);
    await expect(synced(page)).toBeVisible();
    table.push((view) => view.npcs[0]?.conditions?.push({ instance: "lamp", text: "Blinded" }));
    const row = page.locator(".npc").first();
    await expect(row.locator(".npc-held")).toBeAttached();
    const line = { "tick": row.locator(".tick"), "step": row.locator(".npc-pool").first().locator(".step-btn") };
    await expectStill(page, line, async () => {
      // Dispatched, so that the test itself never scrolls.
      await row.locator(".npc-expand").dispatchEvent("click");
      await expect(row.locator(".npc-acts")).toBeVisible();
    });
    const at = (part: string) => box(row.locator(part).first());
    const [name, steps, boxes] = [await at(".npc-expand"), await at(".step-btn"), await at(".track")];
    const opened = [boxes, await at(".npc-acts .chip"), await at(".npc-more .chip")];
    // The steps stay above what opens.
    expect(steps.y + steps.height).toBeLessThanOrEqual(boxes.y + 0.5);
    for (const part of opened) expect(Math.abs(part.x - name.x)).toBeLessThanOrEqual(1);
  });
}

test(`eight boxes stay on one line on a character card, ${LAPTOP.name}`, async ({ page }) => {
  await mockTableApi(page, { seat: "gm" });
  await open(page, "/gm", LAPTOP);
  await expect(synced(page)).toBeVisible();
  await page.getByRole("button", { name: "Open all" }).click();
  const tracks = page.locator(".gm-character .pool .boxes:visible");
  await expect(tracks.first()).toBeVisible();
  const lines = await tracks.evaluateAll((all) =>
    all.map((track) => new Set([...track.children].map((n) => Math.round(n.getBoundingClientRect().y))).size),
  );
  expect(lines).toEqual(lines.map(() => 1));
});

test(`revealing facts stands above the places, ${LAPTOP.name}`, async ({ page }) => {
  await mockTableApi(page, { seat: "gm", running: true });
  await open(page, "/gm", LAPTOP);
  await expect(synced(page)).toBeVisible();
  expect((await box(page.locator('[data-part="reveal"]'))).y).toBeLessThan((await box(page.locator(".zones"))).y);
});

test(`the damage bar is compact, ${LAPTOP.name}`, async ({ page }) => {
  await mockTableApi(page, { seat: "gm", npcs: 12 });
  await open(page, "/gm", LAPTOP);
  await expect(synced(page)).toBeVisible();
  const bar = page.locator(".hit-bar");
  expect((await box(bar)).height).toBeLessThanOrEqual(140);
  for (const target of await bar.locator("button, input").all()) {
    expect((await box(target)).height).toBeGreaterThanOrEqual(44);
  }
});

import { expect, type Page, test } from "@playwright/test";
import { open, PHONE, screenChecks, SIZES } from "./checks.ts";
import { mockTableApi } from "./table-api.ts";
import { TABLE_VIEWS } from "./table-views.ts";

const LAPTOP = { name: "laptop", width: 1366, height: 768, text: 16 };

for (const size of [...SIZES, LAPTOP]) {
  for (const [name, view] of Object.entries(TABLE_VIEWS)) {
    test.describe(`${name}, ${size.name}`, () => {
      test.beforeEach(async ({ page }) => {
        await mockTableApi(page, view.scenario);
        await open(page, view.url, size);
        await page.waitForLoadState("networkidle");
        await view.act?.(page);
      });

      screenChecks(size.width);
    });
  }
}

// A tablet lies between the phone and the laptop: the screens of play are checked on it in both directions.
const TABLETS = [
  { name: "tablet upright", width: 768, height: 1024, text: 16 },
  { name: "tablet on its side", width: 1024, height: 768, text: 16 },
];
const AT_PLAY = /^(GM table|GM characters|GM tools|GM inviting players|GM with a character open|GM with damage selected|sheet|party|GM party)$/;
for (const size of TABLETS) {
  for (const [name, view] of Object.entries(TABLE_VIEWS).filter(([name]) => AT_PLAY.test(name))) {
    test.describe(`${name}, ${size.name}`, () => {
      test.beforeEach(async ({ page }) => {
        await mockTableApi(page, view.scenario);
        await open(page, view.url, size);
        await page.waitForLoadState("networkidle");
        await view.act?.(page);
      });

      screenChecks(size.width);
    });
  }
}

// The look is the same at every size: what a laptop draws as a panel, a phone draws as a panel too.
for (const [name, url, scenario, part] of [
  ["the sheet's pools", "/play", {}, ".sheet-pools"],
  ["the GM's enemies", "/gm", { seat: "gm" }, '[data-part="enemies"]'],
  ["the party's characters", "/party", {}, '[data-part="party"]'],
] as const) {
  test(`${name} stand in a panel on a phone`, async ({ page }) => {
    await mockTableApi(page, scenario);
    await open(page, url, { width: 390, height: 844, text: 16 });
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
    const look = await page.locator(part).first().evaluate((element) => {
      const panel = element.closest(".panel");
      const style = panel ? getComputedStyle(panel) : null;
      return style ? { radius: parseFloat(style.borderTopLeftRadius), shadow: style.boxShadow !== "none", ground: style.backgroundColor } : null;
    });
    const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(look?.radius).toBeGreaterThan(4);
    expect(look?.shadow).toBe(true);
    expect(look?.ground).not.toBe(ground);
  });
}

// A small phone has to reach every step button of every pool without the dock cutting one off.
test("every pool is above the dock at 320 by 640", async ({ page }) => {
  await mockTableApi(page, { conditions: 1 });
  await open(page, "/play", { width: 320, height: 640, text: 16 });
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  const dock = (await page.locator(".dock").boundingBox())?.y ?? 0;
  for (const part of [page.locator(".sheet-strip"), ...(await page.locator(".pool").all())]) {
    const box = await part.boundingBox();
    expect(box && box.y >= 0 && box.y + box.height <= dock + 0.5, JSON.stringify({ box, dock })).toBeTruthy();
  }
});

test("a condition keeps a readable name on a small phone", async ({ page }) => {
  await mockTableApi(page);
  for (const width of [320, 360]) {
    await open(page, "/play", { width, height: 640, text: 16 });
    const name = page.locator(".sheet-strip .chip-text").first();
    await expect(name).toBeVisible();
    expect((await name.boundingBox())?.width, `${width}px`).toBeGreaterThanOrEqual(64);
  }
});

for (const size of SIZES) {
  test(`pools stay where they are when a panel opens, ${size.name}`, async ({ page }) => {
    await mockTableApi(page);
    await open(page, "/play", size);
    const button = page.getByRole("button", { name: /Hurt.*Vigour/ });
    const trigger = page.getByRole("button", { name: "Add condition" });
    await trigger.scrollIntoViewIfNeeded();
    const before = await button.boundingBox();
    await trigger.click();
    await expect(page.locator(".over")).toBeVisible();
    expect(await button.boundingBox()).toEqual(before);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  });

  test(`pools stay where they are when a change is confirmed, ${size.name}`, async ({ page }) => {
    await mockTableApi(page);
    await open(page, "/play", size);
    const button = page.getByRole("button", { name: /Heal.*Daze/ });
    await button.scrollIntoViewIfNeeded();
    const dock = async () => (await page.locator(".dock").boundingBox())?.height;
    const before = await dock();
    await page.getByRole("button", { name: /Hurt.*Vigour/ }).click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    // Below 19em the strip wraps, so only there may the dock grow.
    if (size.width / size.text >= 19) expect(await dock()).toBe(before);
  });
}

test("the GM's keys set the amount and log it from the roster", async ({ page }) => {
  await mockTableApi(page, { seat: "gm" });
  await page.setViewportSize(LAPTOP);
  await page.goto("/gm");
  await page.getByRole("checkbox", { name: "Wight 2" }).check();
  await page.keyboard.press("3");
  await expect(page.getByRole("button", { name: "Hurt 3 on 1" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
});

for (const size of [LAPTOP, { name: "360px", width: 360, height: 640, text: 16 }]) {
  test(`the damage bar is on screen as soon as a row of a long roster is selected, ${size.name}`, async ({ page }) => {
    await mockTableApi(page, { seat: "gm", npcs: 12 });
    await open(page, "/gm", size);
    await page.getByRole("checkbox", { name: "Select Extra 1", exact: true }).check();
    await expect(page.getByRole("button", { name: /^Hurt 1/ })).toBeInViewport({ ratio: 1 });
  });
}

for (const size of [LAPTOP, { name: "390x844", width: 390, height: 844, text: 16 }, { name: "360x640", width: 360, height: 640, text: 16 }]) {
  test(`nothing covers the buttons of the damage bar, ${size.name}`, async ({ page }) => {
    await mockTableApi(page, { seat: "gm", npcs: 3 });
    await open(page, "/gm", size);
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: "Wight 2" }).check();
    for (const name of [/^Hurt 1/, /^Heal 1/, /^Condition on 1/]) {
      const button = page.getByRole("button", { name });
      await expect
        .poll(() =>
          button.evaluate((element) => {
            const box = element.getBoundingClientRect();
            return [0.05, 0.5, 0.95].every((x) =>
              [0.05, 0.5, 0.95].every((y) =>
                element.contains(document.elementFromPoint(box.left + box.width * x, box.top + box.height * y)),
              ),
            );
          }),
        )
        .toBe(true);
    }
  });
}

test("the first enemy is in the first screen of a short phone", async ({ page }) => {
  await mockTableApi(page, { seat: "gm" });
  await open(page, "/gm", { width: 360, height: 640, text: 16 });
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  const dock = (await page.locator(".dock").boundingBox())?.y ?? 0;
  const row = page.locator(".npc").first();
  for (const part of [row.locator(".pick"), row.locator(".npc-expand"), ...(await row.locator(".step-btn").all())]) {
    const box = await part.boundingBox();
    expect(box && box.y >= 0 && box.y + box.height <= dock + 0.5, JSON.stringify({ box, dock })).toBeTruthy();
  }
});

test("a phone shows more than three enemies above the dock", async ({ page }) => {
  await mockTableApi(page, { seat: "gm", npcs: 12 });
  await open(page, "/gm", { width: 390, height: 750, text: 16 });
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const dock = (await page.locator(".dock").boundingBox())?.y ?? 0;
  const bottoms = await page.locator(".npc").evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().bottom));
  expect(bottoms.filter((bottom) => bottom <= dock + 0.5).length).toBeGreaterThan(3);
});

test("a laptop shows the scene over the enemies and a rail for the party and the tools, without tabs", async ({ page }) => {
  await mockTableApi(page, { seat: "gm", npcs: 12 });
  await open(page, "/gm", LAPTOP);
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  const none = { x: 0, y: 0, width: 0, height: 0 };
  const box = async (selector: string) => (await page.locator(selector).boundingBox()) ?? none;
  const [scene, enemies, rail, nav] = [await box('[data-part="scene"]'), await box("#panel-enemies"), await box(".gm-rail"), await box(".bottom-nav")];
  expect(scene.y + scene.height).toBeLessThanOrEqual(enemies.y + 0.5);
  expect(enemies.width).toBeGreaterThan(rail.width);
  expect(rail.x).toBeGreaterThanOrEqual(enemies.x + enemies.width);
  // The sections stand at the left, which leaves the height to the table.
  expect(nav.x + nav.width).toBeLessThanOrEqual(enemies.x + 0.5);
  expect(nav.height).toBeGreaterThan(nav.width);
  // The list and the rail scroll: the page itself does not.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(1);
  const [bar, list] = [await box(".hit-bar"), await box(".npcs > ul")];
  expect(list.y + list.height).toBeLessThanOrEqual(bar.y + 0.5);
});

test("a roster row is one line on a laptop", async ({ page }) => {
  await mockTableApi(page, { seat: "gm" });
  await open(page, "/gm", LAPTOP);
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const heights = await page.locator(".npc").evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
  expect(Math.max(...heights)).toBeLessThanOrEqual(50);
});

test("every pool and the conditions are in the first screen of a short phone", async ({ page }) => {
  // A two-line name and one condition; a sheet with more than that may scroll.
  await mockTableApi(page, { conditions: 1 });
  await open(page, "/play", { width: 360, height: 640, text: 16 });
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  const dock = (await page.locator(".dock").boundingBox())?.y ?? 0;
  for (const part of [page.locator(".sheet-strip"), ...(await page.locator(".pool").all())]) {
    const box = await part.boundingBox();
    expect(box && box.y >= 0 && box.y + box.height <= dock + 0.5, JSON.stringify(box)).toBeTruthy();
  }
});

test("the party pool stays put when the damage panel opens", async ({ page }) => {
  await mockTableApi(page);
  await open(page, "/party", { width: 390, height: 844, text: 16 });
  const step = page.getByRole("button", { name: "Resolve dice: one more" });
  // The party may be longer than the screen: the tap itself must not be what scrolls it.
  await page.getByRole("button", { name: "Hurt", exact: true }).scrollIntoViewIfNeeded();
  const before = await step.boundingBox();
  await page.getByRole("button", { name: "Hurt", exact: true }).click();
  await expect(page.locator(".over")).toBeVisible();
  expect(await step.boundingBox()).toEqual(before);
});

for (const size of [
  { name: "360x640", width: 360, height: 640, text: 16 },
  { name: "390x844", width: 390, height: 844, text: 16 },
]) {
  test(`new conditions and a reveal never move the first Hurt button, ${size.name}`, async ({ page }) => {
    const table = await mockTableApi(page, { conditions: 0 });
    await open(page, "/play", size);
    const hurt = page.getByRole("button", { name: /Hurt.*Vigour/ });
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
    const before = await hurt.boundingBox();
    for (let count = 1; count <= 5; count++) {
      table.push((view) => {
        view.characters[0]?.conditions?.push({ instance: `new${count}`, text: `Condition number ${count}` });
      });
      await expect(page.locator(".sheet-strip .fit .chip")).toHaveCount(count);
      expect(await hurt.boundingBox()).toEqual(before);
    }
    table.push((view) => view.facts.push({ id: "new", text: "The bell is hollow." }));
    await expect(page.getByRole("button", { name: /What you know/ })).toBeVisible();
    expect(await hurt.boundingBox()).toEqual(before);
    // What does not fit is scrolled to sideways, and opens with everything else.
    await page.getByRole("button", { name: "Condition number 5", exact: true }).click();
    await expect(page.locator(".over .chip").filter({ hasText: "Condition number 5" })).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await hurt.boundingBox()).toEqual(before);
    await expect(page.getByRole("button", { name: "Add condition" })).toBeInViewport();
  });
}


for (const size of SIZES) {
  test(`pools stay where they are when the scene gets zones, ${size.name}`, async ({ page }) => {
    const table = await mockTableApi(page);
    await open(page, "/play", size);
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
    const where = page.locator(".place-line");
    const hurt = page.getByRole("button", { name: /Hurt.*Vigour/ });
    await hurt.scrollIntoViewIfNeeded();
    table.push((view) => (view.zones = []));
    await expect(where).toHaveCount(0);
    const before = await hurt.boundingBox();
    table.push((view) => (view.zones = [{ id: "z1", name: "Gate", characters: [] }]));
    await expect(where).toBeVisible();
    expect(await hurt.boundingBox()).toEqual(before);
  });
}

// A phone with its bars, a long name, four pools and a goal of many words.
for (const goal of ["set", "roll"] as const) {
  test(`conditions, pools, goal and both actions fit 390x750 without scrolling, goal ${goal}`, async ({ page }) => {
    await mockTableApi(page, { goal });
    await open(page, "/play", PHONE);
    await expect(page.getByText("Synced", { exact: true })).toBeVisible();
    await expect(page.locator(".pool")).toHaveCount(4);
    const dock = (await page.locator(".dock").boundingBox())?.y ?? 0;
    for (const part of [page.locator(".sheet-strip"), ...(await page.locator(".pool").all()), page.locator(".goal-line")]) {
      const box = await part.boundingBox();
      expect(box && box.y >= 0 && box.y + box.height <= dock + 0.5, JSON.stringify({ box, dock })).toBeTruthy();
    }
    for (const name of ["Skills and gear", "Declare a test"]) {
      await expect(page.locator(".dock").getByText(name)).toBeInViewport({ ratio: 1 });
    }
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
}

test("a line that cuts conditions off says how many there are and opens them", async ({ page }) => {
  await mockTableApi(page);
  await open(page, "/play", PHONE);
  const all = page.getByRole("button", { name: "All 2 conditions" });
  await all.click();
  await expect(page.locator(".over .chip").filter({ hasText: "Soaked through" })).toBeVisible();
});

test("conditions stay in one line on a tall phone", async ({ page }) => {
  await mockTableApi(page);
  await open(page, "/play", { width: 390, height: 844, text: 16 });
  const chips = page.locator(".sheet-strip .fit .chip");
  await expect(chips).toHaveCount(2);
  const tops = await chips.evaluateAll((all) => all.map((chip) => Math.round(chip.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});

test("the damage is sent without scrolling the panel of a short phone", async ({ page }) => {
  await mockTableApi(page);
  await open(page, "/party", { width: 360, height: 640, text: 16 });
  await page.getByRole("button", { name: "Hurt", exact: true }).click();
  await page.getByRole("radio", { name: "Someone else" }).check();
  await expect(page.getByRole("button", { name: /^Hurt 1/ })).toBeInViewport({ ratio: 1 });
});

const REMINDER = {
  id: "r1",
  ability: "Lamplight Vow of the Seventh Stair",
  actor: "Osk Ferrow",
  type: "cta",
  text: "Add a die to the roll while the lamp is lit, and say which side of the causeway you stand on.",
  range: { distance: 10, unit: "m" },
  cost: { pool: "spark", amount: 1 },
} as const;

/** Not a pointer click: that would scroll first, and a slip ignores taps for a moment after it appears. */
const putOff = (page: Page) => page.getByRole("button", { name: "Later" }).dispatchEvent("click");

for (const size of SIZES) {
  test(`pools stay where they are when a reminder arrives, ${size.name}`, async ({ page }) => {
    const table = await mockTableApi(page);
    await open(page, "/play", size);
    await expect(page.getByRole("button", { name: "Declare a test" })).toBeVisible();
    const hurt = page.getByRole("button", { name: /Hurt.*Vigour/ });
    await hurt.scrollIntoViewIfNeeded();
    const before = await hurt.boundingBox();
    const dock = async () => (await page.locator(".dock").boundingBox())?.height;
    const height = await dock();

    table.push((view) => view.reminders.push({ ...REMINDER }));
    await expect(page.locator(".over .slip")).toBeVisible();
    expect(await hurt.boundingBox()).toEqual(before);
    await expect(page.locator("main")).not.toHaveAttribute("inert");

    await putOff(page);
    await expect(page.getByText("1 reminder waiting.")).toBeVisible();
    expect(await hurt.boundingBox()).toEqual(before);
    // Below 19em the strip wraps, so only there may the dock grow.
    if (size.width / size.text >= 19) expect(await dock()).toBe(height);
  });
}

for (const size of SIZES) {
  for (const [name, open_] of [
    ["slip", async () => undefined],
    [
      "list",
      async (page: Page) => {
        await putOff(page);
        // The result panel lies over the strip until it is closed.
        await page.getByRole("button", { name: "Close" }).dispatchEvent("click");
        await page.getByRole("button", { name: "Open", exact: true }).click();
      },
    ],
    [
      "result",
      async (page: Page) => {
        await putOff(page);
      },
    ],
  ] as const) {
    test.describe(`sheet with the reminder ${name}, ${size.name}`, () => {
      test.beforeEach(async ({ page }) => {
        const table = await mockTableApi(page);
        await open(page, "/play", size);
        await expect(page.getByRole("button", { name: "Declare a test" })).toBeVisible();
        table.push((view) => {
          view.reminders.push({ ...REMINDER }, { ...REMINDER, id: "r2", quiet: true });
          view.tests.push({ id: "t9", character: "wren", test: "saving-throw", mine: true });
        });
        await expect(page.locator(".over .slip")).toBeVisible();
        // The second reminder is quiet, so putting off the first uncovers the result.
        await open_(page);
      });

      screenChecks(size.width);
    });
  }
}

test("a short phone is taken to what is missing before a character is played", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await mockTableApi(page, { seat: "none" });
  await page.goto("/claim");
  await page.locator(".card:not(.choice-card) input[type=radio]").first().check();
  await page.getByRole("button", { name: /^Look at / }).click();
  await page.getByRole("button", { name: /^Play / }).click();
  const name = page.getByLabel("Your name");
  await expect(name).toBeFocused();
  await expect(name).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("alert")).toBeInViewport({ ratio: 1 });
});

test("the header of Choices keeps its buttons on the first row at 320px", async ({ page }) => {
  await mockTableApi(page);
  await open(page, "/choices", { width: 320, height: 640, text: 16 });
  await expect(page.getByText("Synced", { exact: true })).toBeVisible();
  const back = await page.getByRole("link", { name: "Back to sheet" }).boundingBox();
  for (const name of ["Search", "Menu"]) {
    const button = await page.getByRole("button", { name }).boundingBox();
    expect(button?.y, name).toBeLessThan((back?.y ?? 0) + (back?.height ?? 0));
  }
});

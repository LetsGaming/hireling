// Admin screens. The harness has no importer and issues no setup code, so admin answers are stubbed
// in the browser. Tests marked `test.fail` state the correct behaviour of a confirmed defect.
import { expect, type Page, type Route, test } from "@playwright/test";

type Stub = unknown | ((route: Route) => unknown);

async function stub(page: Page, answers: Record<string, Stub>, signedIn = () => true, hasAdmin = true) {
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/admin/state") return route.fulfill({ json: { hasAdmin, signedIn: signedIn() } });
    const key = `${route.request().method()} ${path}`;
    if (!(key in answers)) return route.fulfill({ status: 404, json: { error: "Not found." } });
    const answer = answers[key];
    if (typeof answer === "function") return (answer as (route: Route) => unknown)(route);
    return route.fulfill({ json: answer });
  });
}

const campaign = {
  name: "Older table",
  roomCode: "AAAAAA",
  systemId: "game",
  system: "Game",
  version: 1,
  latest: 1,
  setting: { open: true, known: false, book: true },
  seats: [{ kind: "gm", character: null, player: "Gwen", pin: false }],
  characters: [],
};
const campaignRoutes = {
  "GET /api/admin/campaigns/older": campaign,
  "GET /api/admin/adventure-profiles": [{ id: "p", name: "Profile" }],
  "GET /api/admin/reference-profiles": [],
  "GET /api/admin/campaigns/older/documents": [],
};
const sheetRoutes = {
  "GET /api/admin/campaigns": [
    { id: "newer", name: "Newer table", roomCode: "BBBBBB" },
    { id: "older", name: "Older table", roomCode: "AAAAAA" },
  ],
  "GET /api/admin/sheet-profiles": [{ id: "s", name: "Sheets" }],
  "POST /api/admin/campaigns/newer/characters/import": {
    id: "r",
    characters: [
      { index: 0, name: "Wren", matches: [], warnings: [{ field: "Hit Points", message: "No maximum on the sheet." }] },
    ],
  },
};
const pdf = { name: "sheet.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n") };

const entry = {
  list: "abilities",
  id: "night-watch",
  confidence: "high",
  reason: null,
  page: null,
  audience: "player",
  status: "pending",
  edited: false,
  body: { id: "night-watch", label: "Night Watch", text: "You never sleep." },
};
const reviewRoutes = {
  "GET /api/admin/imports/job": { status: "done", playerEdition: true, fileName: "book.pdf" },
  "GET /api/admin/imports/job/entries": [entry],
};

async function editEntry(page: Page) {
  await page.goto("/admin/imports/job/review?entry=0");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
}

test("setup refuses a short password and a mismatch before asking the server", async ({ page }) => {
  await stub(page, {}, () => false, false);
  await page.goto("/admin/setup");
  await page.getByLabel("Setup code").fill("ABCD");
  await page.locator("input[name=password]").fill("short");
  await page.getByRole("button", { name: "Create the admin" }).click();
  await expect(page.getByRole("alert")).toContainText("Use at least 10 characters.");
  await page.locator("input[name=password]").fill("long enough one");
  await page.locator("input[name=repeat]").fill("long enough two");
  await page.getByRole("button", { name: "Create the admin" }).click();
  await expect(page.getByRole("alert")).toContainText("The two passwords do not match.");
});

test("browser back from an edited entry asks before losing the edit", async ({ page }) => {
  await stub(page, reviewRoutes);
  await page.goto("/admin/imports/job/review");
  await page.locator('[data-entry="0"]').click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.locator("[name=label]").fill("Changed");
  await page.goBack();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.locator("[name=label]")).toHaveValue("Changed");
});

test("sheet import keeps the campaign the admin came from", async ({ page }) => {
  await stub(page, { ...campaignRoutes, ...sheetRoutes });
  await page.goto("/admin/campaigns/older");
  await page.getByRole("link", { name: "Import character sheets" }).click();
  await expect(page.locator("select[name=campaign]")).toHaveValue("older");
});

test("a lapsed session during an edit is said", async ({ page }) => {
  let signedIn = true;
  await stub(
    page,
    {
      ...reviewRoutes,
      "PUT /api/admin/imports/job/entries/abilities/night-watch": (route: Route) => {
        signedIn = false;
        return route.fulfill({ status: 401, json: { error: "Admin sign-in required." } });
      },
    },
    () => signedIn,
  );
  await editEntry(page);
  await page.locator("[name=label]").fill("Changed");
  await page.getByRole("button", { name: "Save and accept" }).click();
  await expect(page.getByRole("link", { name: "Sign in in a new tab" })).toBeVisible({ timeout: 3000 });
  await expect(page.locator("[name=label]")).toHaveValue("Changed");
});

test("a sign-in the browser does not keep says why", async ({ page }) => {
  await stub(page, { "POST /api/admin/login": {} }, () => false);
  await page.goto("/admin/sign-in");
  await page.locator("input[name=password]").fill("long enough one");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("did not keep the sign-in");
});

test("a name of spaces is refused when the entry is saved", async ({ page }) => {
  test.fail();
  await stub(page, { ...reviewRoutes, "PUT /api/admin/imports/job/entries/abilities/night-watch": {} });
  const saves: string[] = [];
  page.on("request", (request) => request.method() === "PUT" && saves.push(request.url()));
  await editEntry(page);
  await page.locator("[name=label]").fill("   ");
  await page.getByRole("button", { name: "Save and accept" }).click();
  // Nothing to wait for when the name is refused, so the save gets a moment in which to leave.
  await page.waitForTimeout(1000);
  expect(saves).toEqual([]);
});

test("sheet warnings name what they are about", async ({ page }) => {
  test.fail();
  await stub(page, sheetRoutes);
  await page.goto("/admin/characters");
  await page.locator("input[name=file]").setInputFiles(pdf);
  await page.getByRole("button", { name: "Read the sheets" }).click();
  await expect(page.locator("fieldset li").first()).toContainText("Hit Points");
});

test("after Start over the empty file picker is what gets read", async ({ page }) => {
  test.fail();
  await stub(page, sheetRoutes);
  await page.goto("/admin/characters");
  await page.locator("input[name=file]").setInputFiles(pdf);
  await page.getByRole("button", { name: "Read the sheets" }).click();
  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("button", { name: "Read the sheets" }).click();
  await expect(page.getByRole("alert")).toContainText("Choose a PDF file first.", { timeout: 3000 });
});

test("a new GM code stays in view", async ({ page }) => {
  test.fail();
  await page.setViewportSize({ width: 390, height: 844 });
  await stub(page, { ...campaignRoutes, "POST /api/admin/campaigns/older/gm-code": { code: "CODE234567" } });
  await page.goto("/admin/campaigns/older");
  await page.getByRole("button", { name: "Move the GM seat to another phone" }).click();
  await expect(page.locator(".gm-code")).toBeInViewport({ timeout: 3000 });
});

test("stored documents stay visible while the importer is down", async ({ page }) => {
  test.fail();
  const down = (route: Route) => route.fulfill({ status: 500, json: { statusCode: 500 } });
  await stub(page, {
    ...campaignRoutes,
    "GET /api/admin/reference-profiles": down,
    "GET /api/admin/campaigns/older/documents": [{ id: "d", kind: "setting", name: "Gazetteer", sections: 3 }],
  });
  await page.goto("/admin/campaigns/older");
  await expect(page.getByText("Gazetteer").first()).toBeVisible({ timeout: 3000 });
});

test("the way to sign-in from setup is not a dead link", async ({ page }) => {
  test.fail();
  await stub(
    page,
    { "POST /api/admin/setup": (route: Route) => route.fulfill({ status: 403, json: { error: "Wrong code." } }) },
    () => false,
    false,
  );
  await page.goto("/admin/setup");
  await page.getByLabel("Setup code").fill("ABCD");
  await page.locator("input[name=password]").fill("long enough one");
  await page.locator("input[name=repeat]").fill("long enough one");
  await page.getByRole("button", { name: "Create the admin" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  const link = page.getByRole("link", { name: "Sign in instead" });
  if (await link.count()) {
    await link.click();
    await expect(page).toHaveURL(/sign-in/, { timeout: 3000 });
  }
});

test("Try again clears the failed load from the campaign page", async ({ page }) => {
  test.fail();
  let calls = 0;
  await stub(page, {
    ...campaignRoutes,
    "GET /api/admin/campaigns/older": (route: Route) =>
      calls++ === 0 ? route.fulfill({ status: 500, json: { statusCode: 500 } }) : route.fulfill({ json: campaign }),
  });
  await page.goto("/admin/campaigns/older");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Room code" })).toBeVisible();
  await expect(page.getByText("The server answered 500.")).toBeHidden({ timeout: 3000 });
});

test("replacing an adventure can be backed out of without any profile", async ({ page }) => {
  test.fail();
  await stub(page, {
    ...campaignRoutes,
    "GET /api/admin/adventure-profiles": [],
    "GET /api/admin/campaigns/older/adventure": { scenes: 1, threats: 1, tests: 1, facts: 1 },
  });
  await page.goto("/admin/campaigns/older");
  await page.getByRole("button", { name: "Replace the adventure" }).click();
  await expect(page.getByRole("button", { name: "Keep the current one" })).toBeVisible({ timeout: 3000 });
});

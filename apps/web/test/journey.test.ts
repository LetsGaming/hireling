// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import App from "../src/App.vue";
import { createAppRouter } from "../src/router.ts";

type Reply = { status?: number; body?: unknown };

let calls: { key: string; body: unknown }[] = [];
let routes: Record<string, Reply>;
let mounted: VueWrapper | undefined;

const campaign = {
  name: "The causeway",
  roomCode: "ABC234",
  systemId: "emberdeep",
  system: "Emberdeep",
  version: 1,
  latest: 2,
  setting: { open: true, known: false, book: false },
  seats: [
    { kind: "player", character: "wren", player: "Ana", pin: true },
    { kind: "player", character: "osk", player: "Mira", pin: false },
  ],
  characters: [
    { id: "wren", name: "Wren", claimed: true },
    { id: "osk", name: "Osk", claimed: true },
    { id: "tam", name: "Tam", claimed: false },
  ],
};

beforeEach(() => {
  calls = [];
  routes = {
    "GET /api/admin/state": { body: { hasAdmin: true, signedIn: true } },
    "GET /api/systems": { body: [] },
    "GET /api/admin/campaigns": { body: [] },
    "GET /api/admin/campaigns/c1": { body: campaign },
    "GET /api/admin/imports": { body: [] },
  };
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const key = `${init.method ?? "GET"} ${path}`;
    calls.push({ key, body: init.body });
    const reply = routes[key] ?? { status: 401, body: { error: "Join with a room code first." } };
    const status = reply.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(reply.body ?? {}), { status });
  });
});
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.unstubAllGlobals();
});

async function open(path: string) {
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  await router.isReady();
  mounted = mount(App, { global: { plugins: [router] }, attachTo: document.body });
  await flushPromises();
  return { app: mounted, router };
}

async function click(app: VueWrapper, name: string) {
  const found = app.findAll("button").find((b) => b.text() === name);
  if (!found) throw new Error(`no button ${name}: ${app.findAll("button").map((b) => b.text()).join(" | ")}`);
  await found.trigger("click");
  await flushPromises();
}

const next = (app: VueWrapper) => app.get(".todo .is-next");

describe("the admin checklist", () => {
  test("starts at the rulebook and says that a GM is optional", async () => {
    const { app } = await open("/admin");
    expect(next(app).text()).toContain("Do this next.");
    expect(next(app).get(".btn.primary").attributes("href")).toBe("/admin/import");
    expect(app.text()).toContain("A GM is optional.");
    expect(app.text()).toContain("One person alone can play");
  });

  test("points at the review of a book that was read but not saved", async () => {
    routes["GET /api/admin/imports"] = {
      body: [{ id: "j1", profile: "p", status: "done", createdAt: "2026-12-12T10:00:00Z", fileName: "book.pdf" }],
    };
    const { app } = await open("/admin");
    const action = next(app).get(".btn.primary");
    expect(action.text()).toBe("Review");
    expect(action.attributes("href")).toBe("/admin/imports/j1/review");
  });

  test("moves on to a campaign, then lists it", async () => {
    routes["GET /api/systems"] = { body: [{ id: "emberdeep", name: "Emberdeep" }] };
    const { app } = await open("/admin");
    expect(next(app).find('a[href="/campaigns/new?from=admin"]').exists()).toBe(true);
    expect(next(app).find('a[href="/admin/invite"]').exists()).toBe(true);
    app.unmount();
    routes["GET /api/admin/campaigns"] = { body: [{ id: "c1", name: "The causeway", roomCode: "ABC234" }] };
    const again = await open("/admin");
    expect(again.app.get('.campaigns a[href="/admin/campaigns/c1"]').text()).toContain("2 players, no GM");
    expect(again.app.find(".todo .is-next").exists()).toBe(false);
  });

  test("has a way to the start page from every admin screen", async () => {
    const { app, router } = await open("/admin");
    for (const path of ["/admin", "/admin/invite", "/admin/campaigns/c1", "/admin/import", "/admin/characters"]) {
      await router.push(path);
      await flushPromises();
      expect(app.find('header a[href="/"]').exists(), path).toBe(true);
    }
  });
});

test("an invite code made on a loopback address offers no steps to send", async () => {
  (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL("http://localhost:8080/");
  routes["POST /api/admin/invites"] = { body: { invite: "K7M2Q9XDAB" } };
  const { app } = await open("/admin/invite");
  await click(app, "Create invite code");
  expect(app.text()).toContain("network address instead, such as http://192.168.1.20:8080.");
  expect(app.find(".howto").exists()).toBe(false);
  expect(app.text()).not.toContain("Copy code and steps");
});

test("an invite code comes with what its receiver has to do, ready to copy", async () => {
  (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL("http://table.lan:8080/");
  const copied = vi.fn(async () => undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText: copied } });
  routes["POST /api/admin/invites"] = { body: { invite: "K7M2Q9XDAB" } };
  const { app } = await open("/admin/invite");
  await click(app, "Create invite code");
  const steps = app.get(".howto").text();
  expect(steps).toContain(`Open ${location.origin} on your phone.`);
  expect(steps).toContain("Tap Start a campaign.");
  expect(steps).toContain("Enter the code K7M2Q9XDAB");
  await click(app, "Copy code and steps");
  expect(copied).toHaveBeenCalledWith(expect.stringContaining("2. Tap Start a campaign."));
});

describe("managing a campaign", () => {
  test("shows the room code, resets a PIN after asking and takes the newer version", async () => {
    routes["POST /api/admin/campaigns/c1/pin-reset"] = { status: 204 };
    routes["POST /api/admin/campaigns/c1/update"] = { body: { version: 2 } };
    const { app } = await open("/admin/campaigns/c1");
    expect(app.get(".join-code").text()).toContain("ABC234");
    expect(app.text()).toContain("Tam");
    await click(app, "Reset PIN of Ana (Wren)");
    expect(app.text()).toContain("Reset the PIN of Ana (Wren)?");
    expect(calls.some((c) => c.key.includes("pin-reset"))).toBe(false);
    await click(app, "Reset PIN");
    expect(JSON.parse(String(calls.find((c) => c.key.includes("pin-reset"))?.body))).toEqual({ character: "wren" });
    expect(app.text()).toContain("Ana has no PIN now.");
    await click(app, "Update to the new version");
    await click(app, "Update the table now");
    expect(calls.some((c) => c.key === "POST /api/admin/campaigns/c1/update")).toBe(true);
  });

  test("deletes only once the name is typed", async () => {
    routes["DELETE /api/admin/campaigns/c1"] = { status: 204 };
    const { app, router } = await open("/admin/campaigns/c1");
    await click(app, "Delete this campaign");
    const confirm = () => app.findAll("button").find((b) => b.text() === "Delete The causeway");
    expect(confirm()?.element.disabled).toBe(true);
    await app.get("input[name=confirm]").setValue("The causeway");
    expect(confirm()?.element.disabled).toBe(false);
    await click(app, "Delete The causeway");
    expect(router.currentRoute.value.name).toBe("admin");
  });
});

describe("the start page", () => {
  test("says to set up first on a new server", async () => {
    const { app } = await open("/");
    expect(app.text()).toContain("Nothing is set up yet");
    expect(app.find('a[href="/admin"]').exists()).toBe(true);
    expect(app.find('a[href="/campaigns/new"]').exists()).toBe(false);
  });

  test("offers to continue to a phone that joined and took no seat", async () => {
    routes["GET /api/systems"] = { body: [{ id: "emberdeep", name: "Emberdeep" }] };
    routes["GET /api/table"] = {
      body: { campaign: { name: "The causeway", roomCode: "ABC234" }, owner: false, hasGm: false, gmPin: false, mine: null, characters: [] },
    };
    const { app } = await open("/");
    expect(app.get('a[href="/claim"]').text()).toContain("Continue: choose your character");
    expect(app.find('a[href="/campaigns/new"]').exists()).toBe(true);
  });
});

test("a campaign offers the GM seat first only to who plays as GM", async () => {
  routes["GET /api/systems"] = { body: [{ id: "emberdeep", name: "Emberdeep" }] };
  routes["POST /api/campaigns"] = { status: 201, body: { id: "c1", roomCode: "ABC234" } };
  const { app } = await open("/campaigns/new?from=admin");
  expect(app.text()).toContain("A GM is optional.");
  await app.get("input[name=campaign]").setValue("The causeway");
  await app.get("input[value=gm]").setValue();
  await app.get("form").trigger("submit");
  await flushPromises();
  expect(app.get(".created .btn.primary").text()).toBe("I am the GM, open the table");
  expect(app.find('a[href="/admin"]').exists()).toBe(true);
});

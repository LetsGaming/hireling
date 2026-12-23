// @vitest-environment happy-dom
import type { Command, Lobby, SessionView } from "@hireling/shared";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
import { dayOf, whenOf } from "../src/table/journal.ts";
import { definition, gmView, lobby, playerView } from "./table-data.ts";

interface Call {
  method: string;
  path: string;
  body: unknown;
}

class FakeSocket {
  static all: FakeSocket[] = [];
  sent: { type: string; id: string; command: Command }[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  constructor() {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data) as FakeSocket["sent"][number]);
  }
  close() {}
  receive(message: object) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

let calls: Call[] = [];
/** The requests that stated an accepted GM warning, with the campaign named. */
let warnedCalls: [path: string, campaign: string][] = [];
let mounted: VueWrapper | undefined;
type Answer = { status?: number; body?: unknown };
/** A function where the answer changes with what was sent before. */
let replies: Record<string, Answer | (() => Answer | Promise<Answer>)>;
/** For a server that hangs. */
const never = () => new Promise<Answer>(() => {});

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  FakeSocket.all = [];
  calls = [];
  warnedCalls = [];
  replies = {
    "GET /api/table": { body: lobby() },
    "GET /api/table/definition": { body: definition },
    "GET /api/table/journal": { body: [] },
    "GET /api/table/campaigns": { body: [] },
    "GET /api/table/contents": { body: { sections: [], terms: [] } },
  };
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const stated = (init.headers as Record<string, string> | undefined)?.["x-hireling-gm-warning"];
    if (stated) warnedCalls.push([path, stated]);
    const found = replies[`${method} ${path}`];
    if (!found) throw new Error(`no reply for ${method} ${path}`);
    const reply = await (typeof found === "function" ? found() : found);
    const status = reply.status ?? (reply.body === undefined ? 204 : 200);
    return new Response(status === 204 ? null : JSON.stringify(reply.body), { status });
  });
});
afterEach(async () => {
  (window as unknown as { happyDOM: { setViewport(size: object): void } }).happyDOM.setViewport({ width: 1024, height: 768 });
  mounted?.unmount();
  mounted = undefined;
  // Each test loads its own store; a running one would keep reconnecting into the next test.
  const { resetSession } = await import("../src/table/session.ts");
  resetSession();
  vi.unstubAllGlobals();
});

async function open(path: string) {
  const [{ default: App }, { createAppRouter }] = await Promise.all([
    import("../src/App.vue"),
    import("../src/router.ts"),
  ]);
  const router = createAppRouter(createMemoryHistory());
  await router.push(path);
  mounted = mount(App, { global: { plugins: [router] }, attachTo: document.body });
  await flushPromises();
  return { app: mounted, router };
}

const socket = () => FakeSocket.all.at(-1) as FakeSocket;
async function arrive(view: SessionView) {
  socket().receive({ type: "view", revision: 1, view });
  await flushPromises();
}
const commands = () => socket().sent.filter((m) => m.type === "command");
const previewOfWren = {
  id: "wren",
  name: "Wren Aldous",
  fields: { calling: "Lamp Warden" },
  intro: "Keeps the lamps.",
  attributes: { nerve: 3 },
  abilities: [{ id: "ferry-sense", label: "Ferry Sense" }],
  items: [{ id: "boat-hook", label: "Boat hook" }],
  pools: { vigour: { max: 8 } },
};
/** What acts on an enemy beyond its line waits behind its name. */
const openRow = (app: VueWrapper, label: string) =>
  app
    .findAll(".npc")
    .find((row) => row.find(".npc-name").text() === label)
    ?.get("button.npc-expand")
    .trigger("click");

const button = (app: VueWrapper, name: string | RegExp) => {
  const found = app
    .findAll("button")
    .find((b) => {
      const text = b.attributes("aria-label") ?? b.text();
      return typeof name === "string" ? text === name : name.test(text);
    });
  if (!found) throw new Error(`no button ${String(name)}`);
  return found;
};
const touchOnly = () => {
  const real = window.matchMedia.bind(window);
  vi.stubGlobal("matchMedia", (query: string) =>
    query.includes("pointer: coarse") ? { matches: true, addEventListener() {}, removeEventListener() {} } : real(query),
  );
};
/** A phone's width, where the GM table starts with every card shut. */
const narrow = () => (window as unknown as { happyDOM: { setViewport(size: object): void } }).happyDOM.setViewport({ width: 390, height: 844 });
async function offline() {
  socket().onclose?.({ code: 1006 });
  await flushPromises();
}

describe("the sheet", () => {
  test("with room the parts of the sheet stand as cards beside the pools", async () => {
    const real = window.matchMedia.bind(window);
    vi.stubGlobal("matchMedia", (query: string) =>
      query.includes("68em") || query.includes("48em") ? { matches: true, addEventListener() {}, removeEventListener() {} } : real(query),
    );
    const { app } = await open("/play");
    await arrive(playerView());
    expect(app.find(".sheet.roomy .sheet-side-skills").exists()).toBe(true);
    expect(app.find('[role="tablist"][aria-label="Sheet"]').exists()).toBe(false);
    expect(app.findAll(".sheet-side-kit a").map((a) => a.text())).toContain("Change the sheet");
    expect(app.find(".sheet-story").exists()).toBe(false);
    await button(app, "Story").trigger("click");
    expect(app.get('[role="dialog"]').text()).toContain("Story");
  });

  test("draws the pools and card from the view and the definition", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    expect(app.get("h1").text()).toContain("Wren Aldous");
    expect(app.text()).toContain("Lamp Warden");
    expect(app.findAll(".pool-name").map((n) => n.text())).toEqual(["Vigour", "Daze", "Spark", "Resolve dice party"]);
    expect(app.text()).toContain("taken, limit 4: spent");
  });

  test("sends a tap, marks the row and offers Undo after the ack", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Hurt: Vigour by one").trigger("click");
    expect(commands()[0]?.command).toEqual({
      type: "pool.change",
      target: { kind: "character", id: "wren" },
      pool: "vigour",
      delta: 1,
    });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e7"] });
    await arrive(playerView({ vigour: 3 }));
    expect(app.get(".dock").text()).toContain("Vigour now 3 of 8 lost");
    expect(app.get(".pool.changed").text()).toContain("Vigour");
    await button(app, "Undo").trigger("click");
    expect(commands()[1]?.command).toEqual({ type: "undo", event: "e7" });
  });

  test("locks party pools and conditions offline, and counts what waits", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await offline();
    expect(button(app, "Gain Resolve dice: one more").element.disabled).toBe(true);
    expect(button(app, "Add condition").element.disabled).toBe(true);
    expect(button(app, "Hurt: Vigour by one").element.disabled).toBe(false);
    await button(app, "Hurt: Vigour by one").trigger("click");
    expect(app.get(".dock").text()).toContain("Offline. 1 change waiting.");
    expect(app.get(".pool-value").text()).toContain("3/8");
  });

  test("shows a refused change with Retry and Discard", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Spend Spark: one less").trigger("click");
    socket().receive({ type: "refused", id: commands()[0]?.id, reason: "out-of-bounds" });
    await flushPromises();
    expect(app.get(".dock").text()).toContain("Spark −1 not sent:");
    await button(app, "Discard").trigger("click");
    expect(app.find(".dock .strip button").exists()).toBe(false);
  });

  test("adds a condition from the panel, which lies over the dock", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Add condition").trigger("click");
    expect(app.find(".dockwrap.covered").exists()).toBe(true);
    await button(app, /Shaken/).trigger("click");
    expect(commands()[0]?.command).toMatchObject({ type: "condition.add", condition: "shaken" });
    expect(app.find(".over").exists()).toBe(false);
  });

  test("says that something was revealed, and shows it over the dock", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await arrive({ ...playerView(), facts: [{ id: "f", text: "The bell is hollow." }] });
    expect(app.get(".dock").text()).toContain("Revealed to you");
    expect(app.text()).not.toContain("The bell is hollow.");
    await button(app, "Read").trigger("click");
    expect(app.get(".over").text()).toContain("The bell is hollow.");
    await button(app, "Close").trigger("click");
    expect(app.find(".over").exists()).toBe(false);
  });

  test("sends a GM who opens it to the table", async () => {
    const { router } = await open("/play");
    await arrive(gmView());
    expect(router.currentRoute.value.path).toBe("/gm");
  });
});

describe("party, sharing and journal", () => {
  test("shows only what arrived about the others", async () => {
    const { app } = await open("/party");
    await arrive(playerView());
    const own = app.get(".mates > li").text();
    expect(own).toContain("You share nothing beyond your card.");
    const mates = app.findAll(".mates > li").slice(1).map((li) => li.text()).join(" ");
    expect(mates).toContain("Mira. Shares Vigour");
    expect(mates).toContain("3 of 8 lost");
    expect(mates).not.toContain("Daze");
  });

  test("shares a section with chosen people", async () => {
    const { app } = await open("/share");
    await arrive(playerView());
    const vigour = app.findAll("fieldset").find((f) => f.get("legend").text().startsWith("Vigour"));
    await vigour?.findAll("input[type=radio]")[2]?.trigger("change");
    await vigour?.get("input[type=checkbox]").setValue(true);
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e7"] });
    await flushPromises();
    expect(commands().map((sent) => sent.command)).toEqual([
      { type: "share.set", section: "pool:vigour", audience: "owner" },
      { type: "share.set", section: "pool:vigour", audience: ["seat-osk"] },
    ]);
  });

  test("addresses a note to the GM alone while somebody runs the game", async () => {
    const { app } = await open("/journal");
    await arrive({ ...playerView(), gmSeat: "seat-gm" });
    await app.get(".compose input:not([type=radio])").setValue("I want the key.");
    await app.get(".compose input:not([type=radio])").trigger("focusin");
    const gm = app.findAll(".compose .segmented label").find((label) => label.text() === "GM");
    await gm?.get("input").trigger("change");
    await app.get(".compose").trigger("submit");
    expect(commands()[0]?.command).toEqual({ type: "note.add", text: "I want the key.", audience: ["seat-gm"] });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await flushPromises();
    expect(app.text()).toContain("Note added, seen by GM");
  });

  test("starts a new note as only yours", async () => {
    const { app } = await open("/journal");
    await arrive(playerView());
    await app.get(".compose input:not([type=radio])").setValue("Ask about the beacon.");
    await app.get(".compose").trigger("submit");
    expect(commands()[0]?.command).toEqual({ type: "note.add", text: "Ask about the beacon.", audience: "owner" });
  });
});

describe("the GM view", () => {
  const asGm = async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const opened = await open("/gm");
    await arrive(gmView());
    return opened;
  };

  test("adds a group on its own screen and returns to the table", async () => {
    const { app, router } = await asGm();
    await router.push("/enemies/add");
    await flushPromises();
    await app.get("input[name=npc-name]").setValue("Wight");
    await app.get("input[name=npc-count]").setValue(6);
    await app.get("input[name=npc-max]").setValue(3);
    await app.get(".npc-add").trigger("submit");
    await flushPromises();
    expect(commands()[0]?.command).toEqual({
      type: "npc.add",
      label: "Wight",
      count: 6,
      listed: false,
      pool: { id: "vigour", max: 3 },
    });
    expect(router.currentRoute.value.path).toBe("/gm");
  });

  test("renames an enemy, gives it a pool later, and removes it only after asking", async () => {
    const { app } = await asGm();
    const view = gmView();
    (view.npcs[1] as SessionView["npcs"][number]).pools = {};
    await arrive(view);
    await openRow(app, "Wight 2");
    await button(app, "Edit Wight 2").trigger("click");
    await app.get("input[name=npc-rename]").setValue("Warden");
    await app.get(".npc-edit-form").trigger("submit");
    expect(commands()[0]?.command).toEqual({ type: "npc.rename", npc: "w2", label: "Warden" });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await flushPromises();
    await button(app, "Edit Wight 2").trigger("click");
    await app.get("input[name=npc-pool-max]").setValue(4);
    await app.get(".npc-edit-form").trigger("submit");
    expect(commands()[1]?.command).toEqual({ type: "npc.pool", npc: "w2", pool: "vigour", max: 4 });
    socket().receive({ type: "ack", id: commands()[1]?.id, events: ["e2"] });
    await flushPromises();
    await button(app, "Edit Wight 2").trigger("click");
    await button(app, "Remove").trigger("click");
    expect(commands()).toHaveLength(2);
    await button(app, "Remove").trigger("click");
    expect(commands()[2]?.command).toEqual({ type: "npc.remove", npc: "w2" });
  });

  test("logs damage on several, one command each, as one undo", async () => {
    const { app } = await asGm();
    for (const box of app.findAll(".npc input[type=checkbox]").slice(1)) await box.setValue(true);
    await button(app, /^Hurt 1 on 2/).trigger("click");
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    socket().receive({ type: "ack", id: commands()[1]?.id, events: ["e2"] });
    await flushPromises();
    expect(commands().map((m) => m.command)).toMatchObject([
      { type: "damage.log", npc: "w2", pool: "vigour", amount: 1 },
      { type: "damage.log", npc: "keeper", pool: "vigour", amount: 1 },
    ]);
    await button(app, "Undo").trigger("click");
    expect(commands().at(-1)?.command).toEqual({ type: "undo", event: "e2" });
  });

  test("suggests down for a full pool and leaves it to the GM", async () => {
    const { app } = await asGm();
    await button(app, /^Mark down/).trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "npc.down", npc: "keeper", down: true });
  });

  test("suggests down on a phone without opening the row", async () => {
    narrow();
    const { app } = await asGm();
    await app.findAll("button[aria-expanded]").find((b) => b.text().startsWith("Enemies"))?.trigger("click");
    await button(app, /^Mark down/).trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "npc.down", npc: "keeper", down: true });
  });

  test("takes the damage keys from the roster while something is selected", async () => {
    const { app } = await asGm();
    const box = app.findAll(".npc input[type=checkbox]")[1];
    await box?.setValue(true);
    await box?.trigger("keydown", { key: "4" });
    expect(app.get(".hit-bar").text()).toContain("Hurt 4 on 1");
    expect(app.get(".hit-bar").text()).toContain("1 to 5 set the amount");
    await box?.trigger("keydown", { key: "Enter" });
    expect(commands()[0]?.command).toMatchObject({ type: "damage.log", npc: "w2", amount: 4 });
  });

  test("shows the sections that exist, and invites with who has a seat and a code to join by", async () => {
    const { app } = await asGm();
    expect(app.findAll(".bottom-nav a").map((a) => a.text())).toEqual(["Table", "Rules", "Party", "Journal"]);
    expect(app.find(".join-code").exists()).toBe(false);
    await button(app, "Invite players").trigger("click");
    expect(app.get(".invite-cover .table-list").text()).toContain("Wren Aldous");
    expect(app.get(".invite-cover .table-list").text()).toContain("Played by");
    expect(app.find(".invite-cover .join-code svg").exists()).toBe(true);
    expect(app.get(".invite-cover .join-code").text()).toContain("ABC234");
    await button(app, "Done").trigger("click");
    expect(app.find(".invite-cover").exists()).toBe(false);
  });

  test("offers the invitation first while nobody has joined", async () => {
    const empty = lobby({ manages: true, mine: "seat-gm", characters: [] });
    replies["GET /api/table"] = { body: empty };
    const { app } = await open("/gm");
    await arrive(gmView());
    const first = () => document.querySelector('[data-part="codes"] .btn.primary');
    expect(first()?.textContent).toContain("Invite players");
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const claimed = gmView();
    (claimed.characters[0] as SessionView["characters"][number]).seat = "seat-new";
    await arrive(claimed);
    expect(first()).toBeNull();
    expect(button(app, "Invite players").exists()).toBe(true);
  });

  test("says Offline once", async () => {
    const { app } = await asGm();
    await offline();
    expect(app.get("header").text().match(/Offline/g)).toHaveLength(1);
  });

  test("keeps pool names below their section in the outline", async () => {
    const { app } = await asGm();
    expect(app.find(".gm-character h4.pool-name").exists()).toBe(true);
    expect(app.find("h2.pool-name").exists()).toBe(false);
  });

  test("reveals a fact to the chosen player only", async () => {
    const { app } = await asGm();
    await app.get("textarea[name=fact]").setValue("The toll is a lie.");
    await app.get(".readers input[value=seat-osk]").setValue(true);
    await app.get(".reveal").trigger("submit");
    expect(commands()[0]?.command).toEqual({ type: "fact.add", text: "The toll is a lie.", to: ["seat-osk"] });
  });
});

describe("what a player can tell from the sheet", () => {
  test("names a threshold as a limit until it is crossed, then keeps its note", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    const daze = () => app.findAll(".pool")[1];
    expect(daze()?.get(".pool-word").text()).toBe("taken, limit 4: spent");
    expect(daze()?.find(".pool-note").exists()).toBe(false);
    const over = playerView();
    (over.characters[0] as SessionView["characters"][number]).pools["daze"] = { value: 5, max: 6 };
    await arrive(over);
    expect(daze()?.get(".pool-word").text()).toBe("taken");
    expect(daze()?.get(".pool-note").text()).toBe("Spent. Above 4.");
  });

  test("shows what you know only once there is something, without reserving a row for it", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    expect(app.find(".known").exists()).toBe(false);
    await arrive({ ...playerView(), facts: [{ id: "f", text: "The bell is hollow." }] });
    expect(app.get(".known").text()).toContain("What you know");
  });

  test("counts only what this device has not read, and remembers it", async () => {
    const { app } = await open("/play");
    const facts = [{ id: "f", text: "The bell is hollow." }];
    await arrive({ ...playerView(), facts });
    expect(app.get(".known b").text()).toBe("1 new");
    await app.get(".known").trigger("click");
    expect(app.get(".known-facts .new-fact").text()).toBe("New");
    await button(app, "Close").trigger("click");
    expect(app.find(".known b").exists()).toBe(false);
    expect(localStorage.getItem(`hireling.read-facts:${lobby().campaign.id}`)).toContain("f:");
    // A second fact, and new words of the first, are unread again.
    await arrive({ ...playerView(), facts: [...facts, { id: "g", text: "The toll is a lie." }] });
    expect(app.get(".known b").text()).toBe("1 new");
    await arrive({ ...playerView(), facts: [{ id: "f", text: "The bell is cracked." }] });
    expect(app.get(".known b").text()).toBe("1 new");
  });

  test("drops the notice of something new once it is taken back", async () => {
    const { app } = await open("/play");
    const facts = [{ id: "f", text: "The bell is hollow." }];
    await arrive({ ...playerView(), facts });
    await app.get(".known").trigger("click");
    await button(app, "Close").trigger("click");
    await arrive({ ...playerView(), facts: [...facts, { id: "g", text: "The toll is a lie." }] });
    expect(app.text()).toContain("Revealed to you.");
    await arrive({ ...playerView(), facts });
    expect(app.text()).not.toContain("Revealed to you.");
  });

  test("puts the conditions above the pools", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    const html = app.get("main").html();
    expect(html.indexOf("sheet-strip")).toBeLessThan(html.indexOf("pool-name"));
  });

  test("keeps condition names readable offline and says what is missing", async () => {
    const view = playerView();
    (view.characters[0] as SessionView["characters"][number]).conditions = [{ instance: "c", condition: "shaken" }];
    const { app } = await open("/play");
    await arrive(view);
    await offline();
    expect(app.get(".chips .chip").text()).toContain("Shaken");
    expect(app.get(".chips").text()).toContain("needs a connection");
    expect(app.get(".chips").text()).not.toContain("remove");
  });

  test("keeps Undo while something new was revealed", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Hurt: Vigour by one").trigger("click");
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e7"] });
    await arrive({ ...playerView({ vigour: 3 }), facts: [{ id: "f", text: "The bell is hollow." }] });
    expect(button(app, "Read")).toBeDefined();
    expect(button(app, "Undo")).toBeDefined();
  });

  test("does not give up a seat the server still says this phone has", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    // A proxy or an origin mismatch is refused with the same code as a lost seat.
    socket().onclose?.({ code: 4401 });
    await flushPromises();
    expect(app.text()).not.toContain("This phone holds no character");
    expect(app.text()).toContain("Offline");
    expect(app.text()).toContain("Wren");
  });

  test("shows no connection state on a phone that holds no seat", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    replies["GET /api/table"] = { body: lobby({ mine: null }) };
    socket().onclose?.({ code: 4401 });
    await flushPromises();
    expect(app.text()).toContain("This phone holds no character");
    expect(app.get("header").text()).not.toContain("Offline");
  });

  test.each([
    ["not-found", "Vigour hurt 1 not sent: it is gone, discard it.", false],
    ["not-allowed", "Vigour hurt 1 not sent: only the GM can do that.", false],
    ["invalid", "Vigour hurt 1 not sent: rejected, reload and try again.", false],
    ["failed", "Vigour hurt 1 not sent: server error, retry.", true],
  ])("names the cause of a refusal (%s) and offers Retry only if it can help", async (reason, message, retry) => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Hurt: Vigour by one").trigger("click");
    socket().receive({ type: "refused", id: commands()[0]?.id, reason });
    await flushPromises();
    expect(app.get(".dock").text()).toContain(message);
    expect(app.findAll(".dock .strip button").map((b) => b.text())).toEqual(retry ? ["Retry", "Discard"] : ["Discard"]);
  });

  test("offers no Retry while the pool is still at its limit", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Hurt: Vigour by one").trigger("click");
    socket().receive({ type: "refused", id: commands()[0]?.id, reason: "out-of-bounds" });
    await arrive(playerView({ vigour: 8 }));
    expect(app.get(".dock").text()).toContain("not sent: at its limit.");
    expect(app.findAll(".dock .strip button").map((b) => b.text())).toEqual(["Discard"]);
    await arrive(playerView({ vigour: 6 }));
    expect(app.findAll(".dock .strip button").map((b) => b.text())).toEqual(["Retry", "Discard"]);
  });

  test("deletes a note only after a second step", async () => {
    const view = playerView();
    view.notes = [{ id: "n", text: "Mine.", author: "seat-wren", mine: true, audience: "owner" }];
    const { app } = await open("/journal");
    await arrive(view);
    await button(app, "Delete note").trigger("click");
    expect(commands()).toHaveLength(0);
    expect(app.text()).toContain("Delete this note? This cannot be undone.");
    await button(app, "Keep it").trigger("click");
    expect(app.text()).not.toContain("Delete this note? This cannot be undone.");
    await button(app, "Delete note").trigger("click");
    await button(app, "Delete").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "note.remove", note: "n" });
  });

  test("keeps the note composer in the dock", async () => {
    const { app } = await open("/journal");
    await arrive(playerView());
    expect(app.find(".dock .compose").exists()).toBe(true);
  });
});

describe("the damage log", () => {
  const withNpc = (): SessionView => ({
    ...playerView(),
    npcs: [{ id: "keeper", label: "Toll keeper" }],
    tally: [{ against: "Toll keeper", total: 4 }],
  });

  test("shows the player's own totals and logs a hit on a listed name", async () => {
    const { app } = await open("/party");
    await arrive(withNpc());
    expect(app.get(".dealt").text()).toContain("Damage you dealt");
    expect(app.get(".dealt").text()).toContain("Toll keeper");
    expect(app.get(".dealt").text()).toContain("4");
    await button(app, "Hurt").trigger("click");
    await app.get(".over input[value=keeper]").trigger("change");
    await button(app, "3").trigger("click");
    await button(app, "Hurt 3").trigger("click");
    expect(commands()[0]?.command).toEqual({
      type: "damage.log",
      against: "Toll keeper",
      npc: "keeper",
      pool: "vigour",
      amount: 3,
    });
    expect(app.find(".over").exists()).toBe(false);
  });

  test("takes a typed name when nobody is listed, and calls the tally the party's without a GM", async () => {
    const { app } = await open("/party");
    await arrive({ ...playerView(), hasGm: false });
    expect(app.get(".dealt").text()).toContain("Damage the party dealt");
    await button(app, "Hurt").trigger("click");
    await app.get(".over input[name=other]").setValue("Bandit");
    await app.get(".over input[type=number]").setValue(7);
    await button(app, "Hurt 7").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "damage.log", against: "Bandit", pool: "vigour", amount: 7 });
  });

  test("still takes a typed name when others are listed", async () => {
    const { app } = await open("/party");
    await arrive(withNpc());
    await button(app, "Hurt").trigger("click");
    expect(app.find(".over input[name=other]").exists()).toBe(false);
    await app.get(".over input[value='']").trigger("change");
    await app.get(".over input[name=other]").setValue("Bandit");
    await button(app, "Hurt 1").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "damage.log", against: "Bandit", pool: "vigour", amount: 1 });
  });

  test("needs a connection", async () => {
    const { app } = await open("/party");
    await arrive(withNpc());
    await offline();
    expect(button(app, "Hurt").element.disabled).toBe(true);
  });
});

describe("conditions on the sheet", () => {
  test("opens all of them from the strip and keeps Add in its row", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    expect(app.get(".sheet-strip").findAll(".chip.add")).toHaveLength(1);
  });
});

describe("skills, portraits and scenes", () => {
  const scenes = [
    { id: "s1", name: "Toll house", current: true },
    { id: "s2", name: "Ferry", current: false },
  ];

  test("shows the skill totals and the portrait served by this instance", async () => {
    narrow();
    const { app } = await open("/play");
    const view = playerView();
    const wren = view.characters[0] as SessionView["characters"][number];
    wren.skills = { rowing: 4 };
    wren.portrait = "/api/table/portraits/p1";
    await arrive(view);
    expect(app.get(".sheet-skills").text()).toContain("Rowing4");
    expect(app.get(".sheet-story img").attributes("src")).toBe("/api/table/portraits/p1");
  });

  test("never loads a picture from elsewhere", async () => {
    const { app } = await open("/character");
    const view = playerView();
    (view.characters[0] as SessionView["characters"][number]).portrait = "https://example.org/p.png";
    await arrive(view);
    expect(app.find("img").exists()).toBe(false);
  });

  test("lets the GM add and switch scenes, and warns what the first one leaves behind", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app, router } = await open("/gm");
    await arrive(gmView());
    expect(app.get(".scene-card").text()).toContain("3 entries here now belong to no scene");
    expect(app.get(".scene-card").text()).toContain("Change the scene and this one is kept");
    await router.push("/scenes/new");
    await flushPromises();
    await app.get("input[name=scene-name]").setValue("Toll house");
    await app.get("#scene-new").trigger("submit");
    await flushPromises();
    expect(commands()[0]?.command).toEqual({ type: "scene.add", name: "Toll house" });
    expect(router.currentRoute.value.path).toBe("/gm");
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await arrive({ ...gmView(), scenes });
    expect(app.get(".scene-card").text()).not.toContain("belong to no scene");
    await router.push("/scenes");
    await flushPromises();
    await button(app, "Use this scene: Ferry").trigger("click");
    expect(commands()[1]?.command).toEqual({ type: "scene.open", scene: "s2" });
  });

  test("renames a scene, and removes one only after asking", async () => {
    const { app } = await open("/scenes");
    await arrive({ ...gmView(), scenes });
    await button(app, "Edit Ferry").trigger("click");
    await app.get("input[name=scene-name]").setValue("Ferry landing");
    await app.get(".scene-rename").trigger("submit");
    expect(commands()[0]?.command).toEqual({ type: "scene.rename", scene: "s2", name: "Ferry landing" });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await arrive({ ...gmView(), scenes });
    await button(app, "Edit Ferry").trigger("click");
    await button(app, "Remove scene").trigger("click");
    expect(app.text()).toContain("The enemies in it are removed too.");
    expect(commands()).toHaveLength(1);
    await button(app, "Remove").trigger("click");
    expect(commands()[1]?.command).toEqual({ type: "scene.remove", scene: "s2" });
  });

  test("keeps scenes for the players only when there is no GM", async () => {
    const { app, router } = await open("/party");
    await arrive({ ...playerView(), scenes });
    expect(app.find(".scene-card").exists()).toBe(false);
    await arrive({ ...playerView(), hasGm: false, scenes });
    await router.push("/scenes");
    await flushPromises();
    await button(app, "Use this scene: Ferry").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "scene.open", scene: "s2" });
  });
});

describe("joining", () => {
  const free: Lobby = lobby({
    mine: null,
    characters: [
      { id: "wren", name: "Wren Aldous", fields: { calling: "Lamp Warden" }, heldBy: null, pin: false },
      { id: "osk", name: "Osk Ferrow", fields: {}, heldBy: "Mira", pin: true },
      { id: "bryn", name: "Bryn Cotter", fields: {}, heldBy: "Jo", pin: false },
    ],
  });

  test("takes the room code from the link and goes on to the characters", async () => {
    replies["GET /api/table"] = { status: 401, body: { error: "Join with a room code first." } };
    replies["POST /api/join"] = {};
    const { app, router } = await open("/join?code=abc234");
    expect(app.get<HTMLInputElement>("input[name=code]").element.value).toBe("ABC234");
    replies["GET /api/table"] = { body: free };
    await app.get("input[name=player]").setValue("Ana");
    await app.get("form").trigger("submit");
    await flushPromises();
    expect(calls).toContainEqual({ method: "POST", path: "/api/join", body: { roomCode: "ABC234" } });
    expect(router.currentRoute.value.path).toBe("/claim");
    expect(app.text()).toContain("Taken by Mira");
  });

  test("shows a character nobody has held before taking it, and then its open choices", async () => {
    replies["GET /api/table"] = { body: free };
    replies["GET /api/table/characters/wren/preview"] = { body: previewOfWren };
    replies["POST /api/table/claim"] = {};
    const { app, router } = await open("/claim");
    await app.get("input[name=player]").setValue("Ana");
    await app.get(".card:not(.choice-card) input[type=radio]").trigger("change");
    await button(app, "Look at Wren Aldous").trigger("click");
    await flushPromises();
    const shown = app.get(".preview").text();
    for (const part of ["Keeps the lamps.", "Lamp Warden", "Nerve", "Ferry Sense", "Boat hook", "Vigour"]) {
      expect(shown).toContain(part);
    }
    expect(shown).not.toContain("Background");
    expect(app.find(".preview a").exists()).toBe(false);
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);

    await app.get("form").trigger("submit");
    await flushPromises();
    expect(calls).toContainEqual({
      method: "POST",
      path: "/api/table/claim",
      body: { playerName: "Ana", character: "wren" },
    });
    expect(router.currentRoute.value.fullPath).toBe("/choices?first=1");
    await arrive(playerView());
    expect(router.currentRoute.value.path).toBe("/play");
  });

  test("stays on the choices of a character just taken until they are skipped", async () => {
    const view = playerView();
    Object.assign(view.characters[0] as object, {
      background: [{ heading: "Aims", text: "", choose: 1, choices: [{ text: "Light it.", kept: false }] }],
    });
    const { app, router } = await open("/choices?first=1");
    await arrive(view);
    expect(router.currentRoute.value.path).toBe("/choices");
    expect(app.get(".dock a").text()).toBe("Skip for now");
  });

  test("goes back to the list when somebody took the character meanwhile", async () => {
    replies["GET /api/table"] = { body: free };
    replies["GET /api/table/characters/wren/preview"] = { status: 403, body: { error: "not-allowed" } };
    const { app, router } = await open("/claim?step=preview&c=wren");
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/claim");
    expect(app.text()).toContain("taken or removed that character");
  });

  test("asks before taking over, and never tries a guarded character without its PIN", async () => {
    replies["GET /api/table"] = { body: free };
    replies["POST /api/table/claim"] = {};
    const { app, router } = await open("/claim");
    await app.get("input[name=player]").setValue("Ana");
    await app.findAll(".card:not(.choice-card) input[type=radio]")[1]?.trigger("change");
    await button(app, "Take over Bryn Cotter").trigger("click");
    await flushPromises();
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
    expect(app.get("h1").text()).toContain("Take over Bryn Cotter?");

    await router.push("/claim?step=pin&c=osk");
    await flushPromises();
    await app.get("input[type=password]").setValue("123456");
    await app.get("form").trigger("submit");
    await flushPromises();
    expect(calls).toContainEqual({
      method: "POST",
      path: "/api/table/claim",
      body: { playerName: "Ana", character: "osk", pin: "123456", takeOver: true },
    });
  });

  test("offers a PIN for a character nobody holds and sends it with the claim", async () => {
    replies["GET /api/table"] = { body: free };
    replies["GET /api/table/characters/wren/preview"] = { body: previewOfWren };
    replies["POST /api/table/claim"] = {};
    const { app } = await open("/claim");
    await app.get("input[name=player]").setValue("Ana");
    expect(app.find(".claim-pin").exists()).toBe(false);
    await app.get(".card:not(.choice-card) input[type=radio]").setValue(true);
    await button(app, "Look at Wren Aldous").trigger("click");
    await flushPromises();
    expect(app.get(".claim-pin").text()).toContain("reads your private notes");
    await app.get(".claim-pin input").setValue("123");
    await app.get("form").trigger("submit");
    expect(app.text()).toContain("A PIN has 6 characters or more.");
    await app.get(".claim-pin input").setValue("123456");
    await app.get("form").trigger("submit");
    await flushPromises();
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({
      playerName: "Ana",
      character: "wren",
      pin: "123456",
    });
  });

  test("starts a long introduction cut short", async () => {
    const intro = "Keeps the lamps of the causeway lit. ".repeat(5);
    replies["GET /api/table"] = {
      body: { ...free, characters: [{ id: "wren", name: "Wren", fields: {}, intro, heldBy: null, pin: false }] },
    };
    const { app } = await open("/claim");
    expect(app.get(".intro").classes()).toContain("clamped");
    await button(app, "Show more of Wren").trigger("click");
    expect(app.get(".intro").classes()).not.toContain("clamped");
  });
});

describe("starting a campaign", () => {
  test("opens the campaign page of the admin after making it", async () => {
    replies["GET /api/systems"] = { body: [{ id: "demo", name: "Demo system" }] };
    replies["GET /api/admin/state"] = { body: { hasAdmin: true, signedIn: true } };
    replies["POST /api/campaigns"] = { status: 201, body: { id: "c", roomCode: "ABC234" } };
    const { app, router } = await open("/campaigns/new?from=admin");
    await app.get("input[name=campaign]").setValue("The causeway");
    await app.get("input[name=gm-password]").setValue("lantern causeway");
    await app.get("form").trigger("submit");
    await flushPromises();
    await vi.dynamicImportSettled();
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/admin/campaigns/c");
  });
});

describe("settings", () => {
  test("changes a PIN with the old one, and hides the introduction", async () => {
    replies["GET /api/table"] = {
      body: lobby({ characters: [{ id: "wren", name: "Wren Aldous", fields: {}, heldBy: "Ana", pin: true, mine: true }] }),
    };
    replies["POST /api/table/pin"] = {};
    const { app } = await open("/settings");
    await arrive(playerView());
    const [current, next, again] = app.findAll("input[type=password]");
    await current?.setValue("111111");
    await next?.setValue("222222");
    await again?.setValue("222222");
    await app.get("form").trigger("submit");
    await flushPromises();
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ pin: "222222", current: "111111" });
    const intro = app.findAll(".setting").find((s) => s.text().includes("introduction"));
    await intro?.get("input").setValue(false);
    expect(commands()[0]?.command).toEqual({ type: "share.set", section: "intro", audience: "owner" });
  });
});

const vow: SessionView["reminders"][number] = {
  id: "r1",
  ability: "Lamplight Vow",
  actor: "Osk Ferrow",
  type: "informational",
  text: "Add a die to the roll.",
  range: { distance: 10, unit: "m" },
};
const rekindle: SessionView["reminders"][number] = {
  id: "r2",
  ability: "Rekindle",
  actor: "Wren Aldous",
  type: "cta",
  text: "Roll again?",
  cost: { pool: "spark", amount: 1 },
};

const sheet = (): SessionView => {
  const view = playerView();
  const wren = view.characters[0] as SessionView["characters"][number];
  wren.abilities = [{ id: "vow", label: "Lamplight Vow" }];
  wren.items = [{ label: "Brass lamp" }];
  view.abilityRules = [{ character: "wren", ability: "vow", setting: "always", triggers: [] }];
  return view;
};

describe("what was written on the sheet", () => {
  test("is shown with the card details, skills and background", async () => {
    narrow();
    const view = sheet();
    const wren = view.characters[0] as SessionView["characters"][number];
    Object.assign(wren, {
      fields: { calling: "Lamp Warden", keywords: ["Warden", "Lamplit"] },
      intro: "Rows at night.",
      skills: { rowing: 2 },
      background: [{ heading: "Secrets", text: "Owes a token." }],
      portrait: "/api/table/portraits/p1",
    });
    const { app } = await open("/play");
    await arrive(view);
    const details = app.get(".sheet").text();
    for (const part of ["Calling", "Lamp Warden", "Warden", "Lamplit", "Rows at night.", "Rowing", "Owes a token."]) {
      expect(details).toContain(part);
    }
    expect(app.get(".sheet-story img").attributes("src")).toBe("/api/table/portraits/p1");
  });
});

describe("reminders", () => {
  test("asks about the range over the dock without blocking the sheet", async () => {
    const { app } = await open("/play");
    await arrive({ ...playerView(), reminders: [vow] });
    expect(app.get(".over").text()).toContain("Lamplight Vow");
    expect(app.get(".over").text()).toContain("Within 10 m?");
    expect(app.get("main").attributes("inert")).toBeUndefined();
    await button(app, "Not in range").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "reminder.answer", reminder: "r1", yes: false });
    expect(app.find(".over").exists()).toBe(false);
  });

  test("asks about range and cost in one answer", async () => {
    const { app } = await open("/play");
    await arrive({ ...playerView(), reminders: [{ ...vow, cost: { pool: "spark", amount: 1 } }] });
    expect(app.findAll(".slip-answers button").map((b) => b.text())).toEqual(["In range: spend 1 Spark", "Not in range"]);
  });

  test("pays a cost on confirm, and only dismisses what cannot be paid", async () => {
    const { app } = await open("/play");
    await arrive({ ...playerView(), reminders: [rekindle] });
    await button(app, "Spend 1 Spark").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "reminder.answer", reminder: "r2", yes: true });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e3"] });
    await arrive(playerView());
    expect(app.get(".dock").text()).toContain("Rekindle: 1 Spark spent");
    const broke = { ...playerView(), reminders: [{ ...rekindle, id: "r3", cost: { pool: "spark", amount: 2 } }] };
    await arrive(broke);
    expect(app.get(".over").text()).toContain("Not enough Spark left.");
    expect(app.findAll(".slip-answers button").map((b) => b.text())).toEqual(["Dismiss"]);
  });

  test("lists a quiet one without a slip", async () => {
    const { app } = await open("/play");
    await arrive({ ...playerView(), reminders: [{ ...vow, quiet: true }] });
    expect(app.find(".over").exists()).toBe(false);
    expect(app.get(".dock").text()).toContain("1 reminder waiting.");
    await button(app, "Open").trigger("click");
    expect(app.get(".over").text()).toContain("Add a die to the roll.");
  });

  test("keeps one that was put off, and says offline that answering needs a connection", async () => {
    const { app } = await open("/play");
    await arrive({ ...playerView(), reminders: [vow] });
    await button(app, "Later").trigger("click");
    expect(app.find(".over").exists()).toBe(false);
    expect(app.get(".dock").text()).toContain("1 reminder waiting.");
    await offline();
    await button(app, "Open").trigger("click");
    expect(app.get(".over").text()).toContain("Answering needs a connection.");
    expect(app.find(".over .slip-answers").exists()).toBe(false);
  });

  test("shows after the app was opened again what arrived before", async () => {
    const first = await open("/play");
    await arrive({ ...playerView(), reminders: [vow] });
    first.app.unmount();
    const { app } = await open("/play");
    expect(app.get(".over").text()).toContain("Lamplight Vow");
  });
});

describe("declaring a test", () => {
  const declared = (over: Partial<SessionView["tests"][number]> = {}): SessionView["tests"][number] => ({
    id: "t1",
    character: "wren",
    test: "saving-throw",
    mine: true,
    ...over,
  });

  test("takes two taps for the own character, then offers the result", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Declare a test").trigger("click");
    await button(app, /^Saving Throw/).trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "test.declare", who: { character: "wren" }, test: "saving-throw" });
    expect(app.find(".over").exists()).toBe(false);
    await arrive({ ...playerView(), tests: [declared()] });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await flushPromises();
    expect(app.get(".over").text()).toContain("Declared for Wren Aldous.");
    await button(app, "Failed").trigger("click");
    expect(commands().at(-1)?.command).toEqual({ type: "test.outcome", declared: "t1", outcome: "failed" });
  });

  test("declares for someone else and for the whole table, with a skill if one is used", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Declare a test").trigger("click");
    await app.get(".over input[value=other]").setValue(true);
    await button(app, /^Saving Throw/).trigger("click");
    expect(commands()[0]?.command).toMatchObject({ who: { character: "osk" } });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await flushPromises();
    await button(app, "Declare a test").trigger("click");
    await app.get(".over input[value=table]").setValue(true);
    await button(app, /^Skill Test/).trigger("click");
    expect(commands()).toHaveLength(1);
    await button(app, /^Rowing/).trigger("click");
    expect(commands()[1]?.command).toEqual({
      type: "test.declare",
      who: { table: true },
      test: "skill-test",
      skill: "rowing",
    });
  });

  test("names a condition on the tests it changes and offers only the declared results", async () => {
    const view = playerView();
    (view.characters[0] as SessionView["characters"][number]).conditions = [{ instance: "c", condition: "shaken" }];
    const { app } = await open("/play");
    await arrive(view);
    await button(app, "Declare a test").trigger("click");
    expect(button(app, /^Saving Throw/).text()).toContain("Shaken");
    expect(button(app, /^Skill Test/).text()).not.toContain("Shaken");
    await arrive({ ...view, tests: [declared({ test: "skill-test" })] });
    expect(app.get(".over .open-test .outcomes").findAll("button").map((b) => b.text())).toEqual(["Passed", "Skip"]);
  });

  test("says again what applies to the declared test", async () => {
    const view = playerView();
    (view.characters[0] as SessionView["characters"][number]).conditions = [{ instance: "c", condition: "shaken" }];
    const { app } = await open("/play");
    await arrive(view);
    await button(app, "Declare a test").trigger("click");
    await button(app, /^Saving Throw/).trigger("click");
    await arrive({ ...view, tests: [declared()] });
    const text = app.get(".over").text().replace(/\s+/g, " ");
    expect(text).toContain("Uses Nerve.");
    expect(text).toContain("Shaken −1 applies to you.");
  });

  test("declares a skill of the own sheet from the first list", async () => {
    const view = playerView();
    const wren = view.characters[0] as SessionView["characters"][number];
    wren.skills = { rowing: 2 };
    wren.own = [{ id: "own-1", kind: "skill", label: "Whistling", value: 1 }];
    const { app } = await open("/play");
    await arrive(view);
    await button(app, "Declare a test").trigger("click");
    await button(app, /^Whistling/).trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "test.declare", who: { character: "wren" }, test: "skill-test", skill: "own-1" });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await arrive({ ...view, tests: [declared({ test: "skill-test", skill: "own-1", skillName: "Whistling" })] });
    expect(app.get(".over").text()).toContain("Skill Test (Whistling)");
    await button(app, "Close").trigger("click");
    await button(app, "Declare a test").trigger("click");
    await app.get(".over input[value=other]").setValue(true);
    expect(app.get(".over").text()).not.toContain("Your skills");
  });

  test("offers a declared test without a result again after a reload", async () => {
    const { app } = await open("/play");
    await arrive({
      ...playerView(),
      tests: [declared(), declared({ id: "t2", outcome: "passed" }), declared({ id: "t3", character: "osk", mine: false })],
    });
    // Arriving with the screen, it is not asked about by itself.
    expect(app.find(".over").exists()).toBe(false);
    expect(app.get(".dock").text()).toContain("Open test: Saving Throw");
    await button(app, "Open test: Saving Throw").trigger("click");
    expect(app.get(".over").text()).toContain("Declared for Wren Aldous.");
    expect(app.get(".over").text()).not.toContain("more after this");
    await button(app, "Failed").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "test.outcome", declared: "t1", outcome: "failed" });
    expect(app.text()).not.toContain("Open test");
  });

  test("says how many tests wait after this one, as a sentence of its own", async () => {
    const { app } = await open("/play");
    await arrive({ ...playerView(), tests: [declared(), declared({ id: "t2" })] });
    if (!app.find(".over").exists()) await button(app, "Open tests: 2").trigger("click");
    expect(app.get(".over").text()).toContain(". 1 more after this.");
  });

  test("brings the reminders put off back with the open test", async () => {
    const { app } = await open("/play");
    await arrive({
      ...playerView(),
      tests: [declared()],
      reminders: [{ id: "r1", ability: "a", actor: "Wren Aldous", type: "informational", text: "Keep the lamp high." }],
    });
    await app.get(".over > *").trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app.text()).not.toContain("Keep the lamp high.");
    expect(app.get(".dock").text()).toContain("Open test: Saving Throw");
    await button(app, "Open test: Saving Throw").trigger("click");
    expect(app.get(".over").text()).toContain("Keep the lamp high.");
  });

  test("needs a connection", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await offline();
    expect(button(app, /^Declare a test/).element.disabled).toBe(true);
  });

  test("shows the GM who declared, passed and failed, and sends to chosen players", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    await arrive({
      ...gmView(),
      tests: [
        declared({ mine: false, outcome: "passed" }),
        declared({ id: "t2", character: "osk", mine: false, outcome: "failed" }),
        declared({ id: "t3", mine: false }),
      ],
    });
    const rows = app.findAll(".declared").map((row) => row.get(".declared-head").text());
    expect(rows).toEqual(["Wren Aldous", "Osk Ferrow: Saving ThrowFailed", "Wren Aldous: Saving ThrowPassed"]);
    await button(app, "Declare a test").trigger("click");
    await app.get(".over input[value=chosen]").setValue(true);
    await app.get(".over input[value=osk]").setValue(true);
    await button(app, /^Saving Throw/).trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "test.declare", who: { characters: ["osk"] }, test: "saving-throw" });
  });
});

describe("changing the sheet", () => {
  const ack = async (at: number) => {
    socket().receive({ type: "ack", id: commands()[at]?.id, events: [`e${at + 1}`] });
    await flushPromises();
  };
  const sent = async (count: number) => {
    for (let at = 0; at < count; at++) await ack(at);
    return commands().map((m) => m.command);
  };

  test("asks before a written section is removed", async () => {
    const { app } = await open("/edit");
    const view = sheet();
    (view.characters[0] as SessionView["characters"][number]).background = [{ heading: "Secrets", text: "Kept." }];
    await arrive(view);
    await button(app, "Remove section Secrets").trigger("click");
    expect(commands()).toEqual([]);
    await button(app, "Keep it").trigger("click");
    await button(app, "Remove section Secrets").trigger("click");
    await button(app, "Remove").trigger("click");
    expect(commands()[0]?.command).toMatchObject({ type: "character.background", sections: [] });
  });

  test("saves each part of the card as it is left", async () => {
    const { app } = await open("/edit");
    await arrive(sheet());
    expect(app.get("h1").text()).toBe("Card");
    const field = (label: string) => {
      const found = app.findAll("label.field").find((l) => l.text().startsWith(label));
      if (!found) throw new Error(`no field ${label}`);
      return found.get("input, textarea");
    };
    await field("Name").setValue("Wren of the Stair");
    await field("Calling").setValue("Ferry Warden");
    await field("Keywords").setValue("Warden, Lamplit");
    await app.get('[data-list="Keywords"]').trigger("submit");
    await field("Introduction").setValue("Rows at night.");
    await app.get("[data-add=background] input").setValue("Secrets");
    await app.get("[data-add=background] textarea").setValue("Owes the keeper a token.");
    await app.get("[data-add=background]").trigger("submit");
    expect(await sent(5)).toEqual([
      { type: "character.name", character: "wren", name: "Wren of the Stair" },
      { type: "character.field", character: "wren", field: "calling", value: "Ferry Warden" },
      { type: "character.field", character: "wren", field: "keywords", value: ["Warden", "Lamplit"] },
      { type: "character.intro", character: "wren", text: "Rows at night." },
      {
        type: "character.background",
        character: "wren",
        sections: [{ heading: "Secrets", text: "Owes the keeper a token." }],
      },
    ]);
  });

  test("goes through the steps and saves what was still being typed", async () => {
    const { app, router } = await open("/edit?step=abilities");
    await arrive(sheet());
    await app.get("[data-add=ability] input").setValue("Night Eyes");
    await button(app, "Next: Items").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query["step"]).toBe("items");
    expect(commands()[0]?.command).toEqual({
      type: "entry.add",
      character: "wren",
      kind: "ability",
      label: "Night Eyes",
    });
    await button(app, "Back").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query["step"]).toBe("abilities");
    await router.push("/edit?step=pools");
    await flushPromises();
    await button(app, "Finish").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/play");
  });

  test("adds and removes entries and sets a maximum, a value and a skill", async () => {
    const { app, router } = await open("/edit?step=items");
    await arrive(sheet());
    await app.get("[data-add=item] input").setValue("Rope");
    await app.get("[data-add=item]").trigger("submit");
    expect(commands()[0]?.command).toEqual({ type: "entry.add", character: "wren", kind: "item", label: "Rope" });
    await ack(0);
    await button(app, "Remove Brass lamp").trigger("click");
    expect(commands()[1]?.command).toEqual({
      type: "entry.remove",
      character: "wren",
      kind: "item",
      index: 0,
      label: "Brass lamp",
    });
    await ack(1);
    await router.push("/edit?step=pools");
    await flushPromises();
    await app.get("[data-pool=vigour] input").setValue(9);
    expect(commands()[2]?.command).toEqual({ type: "pool.max", character: "wren", pool: "vigour", max: 9 });
    await ack(2);
    await router.push("/edit?step=attributes");
    await flushPromises();
    await app.get("[data-value=nerve] input").setValue(4);
    expect(commands()[3]?.command).toEqual({ type: "attribute.set", character: "wren", attribute: "nerve", value: 4 });
    await ack(3);
    await router.push("/edit?step=skills");
    await flushPromises();
    await app.get("[data-value=rowing] input").setValue(2);
    expect(commands()[4]?.command).toEqual({ type: "skill.set", character: "wren", skill: "rowing", value: 2 });
  });

  test("fills a pool that starts full when it is added, and takes a pool off", async () => {
    const view = sheet();
    delete (view.characters[0] as SessionView["characters"][number]).pools["spark"];
    const { app } = await open("/edit?step=pools");
    await arrive(view);
    expect(app.get("[data-pool=spark]").text()).toContain("Not on this sheet.");
    await app.get("[data-pool=spark] input").setValue(3);
    await ack(0);
    expect(commands().map((m) => m.command)).toEqual([
      { type: "pool.max", character: "wren", pool: "spark", max: 3 },
    ]);
    await button(app, "Remove Daze").trigger("click");
    expect(commands()[1]?.command).toEqual({ type: "pool.remove", character: "wren", pool: "daze" });
  });

  test("adds a defined ability and item by their ids", async () => {
    const { app, router } = await open("/edit?step=abilities");
    await arrive(sheet());
    await button(app, "Add Ferry Sense").trigger("click");
    expect(commands()[0]?.command).toMatchObject({ type: "entry.add", label: "Ferry Sense", ref: "ferry-sense" });
    await ack(0);
    await router.push("/edit?step=items");
    await flushPromises();
    await button(app, "Add Boat hook").trigger("click");
    expect(commands()[1]?.command).toMatchObject({ kind: "item", label: "Boat hook", ref: "boat-hook" });
  });

  test("writes a keyword condition, also about whoever is testing", async () => {
    const { app } = await open("/edit?step=abilities");
    await arrive(sheet());
    await button(app, /^Add a rule/).trigger("click");
    await app.get("select[name=scope]").setValue("party");
    await app.get("select[name=only]").setValue("keyword:warden");
    await app.get("select[name=subject]").setValue("actor");
    await app.get("textarea[name=text]").setValue("Stand firm.");
    await app.get(".rule-form").trigger("submit");
    expect(commands()[0]?.command).toMatchObject({
      triggers: [{ condition: { keyword: { subject: "actor", has: "warden" } } }],
    });
  });

  test("writes a rule and sets how loud it is", async () => {
    const { app } = await open("/edit?step=abilities");
    await arrive(sheet());
    await app.get(".setting-pick").setValue("quiet");
    expect(commands()[0]?.command).toEqual({
      type: "reminder.setting",
      character: "wren",
      ability: "vow",
      setting: "quiet",
    });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await flushPromises();
    await button(app, /^Add a rule/).trigger("click");
    await app.get("textarea[name=text]").setValue("Add a die.");
    await app.get(".rule-form").trigger("submit");
    expect(commands()[1]?.command).toEqual({
      type: "triggers.set",
      ability: "vow",
      triggers: [
        {
          event: { test: "saving-throw", on: "declared" },
          scope: { kind: "self" },
          condition: null,
          type: "informational",
          text: "Add a die.",
        },
      ],
    });
  });

  test("offers a player no threshold or other-character condition for a rule that reaches others", async () => {
    const { app } = await open("/edit?step=abilities");
    await arrive(sheet());
    await button(app, /^Add a rule/).trigger("click");
    const when = () => app.get("select[name=when]").findAll("option").map((o) => o.text());
    await app.get("select[name=only]").setValue("pool:spark");
    expect(when()).toContain("Daze goes above its limit");
    expect(app.find("select[name=subject]").exists()).toBe(true);
    await app.get("select[name=scope]").setValue("party");
    expect(when()).not.toContain("Daze goes above its limit");
    expect(app.find("select[name=subject]").exists()).toBe(false);
  });

  test("leaves a rule of the GM's alone", async () => {
    const view = sheet();
    view.abilityRules[0]?.triggers.push({
      event: { test: "saving-throw", on: "declared" },
      scope: { kind: "party" },
      condition: { pool: { subject: "actor", id: "spark", atLeast: 1 } },
      type: "informational",
      text: "The GM wrote this.",
    });
    const { app } = await open("/edit?step=abilities");
    await arrive(view);
    expect(app.text()).toContain("Only the GM can change these rules.");
    expect(app.findAll("button").filter((b) => /^(Add a rule|Edit|Remove rule)/.test(b.text()))).toEqual([]);
  });

  test("lets the GM change any character, and needs a connection", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/edit?character=osk&step=abilities");
    await arrive(gmView());
    expect(app.text()).toContain("Osk Ferrow");
    await app.get("[data-add=ability] input").setValue("Ferry Sense");
    await app.get("[data-add=ability]").trigger("submit");
    expect(commands()[0]?.command).toMatchObject({ type: "entry.add", character: "osk", kind: "ability" });
    await offline();
    expect(app.get("[data-add=ability] button").element).toHaveProperty("disabled", true);
    expect(app.text()).toContain("Changing the sheet needs a connection.");
  });
});

describe("keeping the screen on", () => {
  test("is off at first, holds a lock when asked, and is absent where it cannot be done", async () => {
    const without = await open("/settings");
    await arrive(playerView());
    expect(without.app.text()).not.toContain("Keep the screen on");
    without.app.unmount();

    const release = vi.fn(async () => undefined);
    const request = vi.fn(async () => ({ release }));
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
    const { device, startDevice } = await import("../src/table/device.ts");
    startDevice();
    const { app } = await open("/settings");
    await arrive(playerView());
    const box = app.findAll(".setting").find((s) => s.text().includes("Keep the screen on"))?.get("input");
    expect((box?.element as HTMLInputElement).checked).toBe(false);
    expect(request).not.toHaveBeenCalled();
    await box?.setValue(true);
    await flushPromises();
    expect(request).toHaveBeenCalledWith("screen");
    device.keepAwake = false;
    await flushPromises();
    expect(release).toHaveBeenCalled();
    Reflect.deleteProperty(navigator, "wakeLock");
  });
});

const hit = (id: string, title: string, over: object = {}) => ({ id, title, summary: `${title} in short.`, ...over });
const rule = (id: string, title: string, over: object = {}) => ({
  ...hit(id, title),
  text: "First paragraph.\n\nSecond paragraph.",
  sections: [],
  connected: [],
  ...over,
});
const SEARCH = "GET /api/table/rules?q=";
const link = (app: VueWrapper, name: string | RegExp) => {
  const found = app.findAll("a").find((a) => (typeof name === "string" ? a.text() === name : name.test(a.text())));
  if (!found) throw new Error(`no link ${String(name)}`);
  return found;
};
/** Longer than the pause the search field waits for. */
async function typed() {
  await new Promise((resolve) => setTimeout(resolve, 300));
  await flushPromises();
}

describe("navigation", () => {
  test("offers the four sections, Search and a menu, and no pause or end", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    expect(app.findAll(".bottom-nav a").map((a) => a.text())).toEqual(["Sheet", "Rules", "Party", "Journal"]);
    await button(app, "Menu").trigger("click");
    expect(app.findAll(".menu-list a").map((a) => a.text())).toEqual(["Switch character", "Settings", "Help", "Leave", "Start page"]);
    await app.get(".head-menu").trigger("keydown", { key: "Escape" });
    expect(app.find(".menu-list").exists()).toBe(false);
  });

  test("opens the search ready to type", async () => {
    replies[SEARCH] = { body: [] };
    const { app, router } = await open("/play");
    await arrive(playerView());
    await button(app, "Search").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/rules");
    expect(document.activeElement?.id).toBe("rule-search");
  });

  test("gives the GM Party and Journal", async () => {
    const { app, router } = await open("/party");
    await arrive(gmView());
    expect(router.currentRoute.value.path).toBe("/party");
    expect(app.text()).not.toContain("Hurt");
    await router.push("/journal");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/journal");
  });

  test("cuts the introduction of another character short on the Party screen", async () => {
    const { app } = await open("/party");
    const view = playerView();
    const intro = "Keeps the lamps of the causeway lit. ".repeat(5);
    await arrive({ ...view, characters: view.characters.map((c) => (c.id === "osk" ? { ...c, intro } : c)) });
    expect(app.get(".mates .intro").classes()).toContain("clamped");
    await button(app, "Show more of Osk Ferrow").trigger("click");
    expect(app.get(".mates .intro").classes()).not.toContain("clamped");
    expect(button(app, "Show less of Osk Ferrow").attributes("aria-expanded")).toBe("true");
  });

  test("shows no Search on a screen without a seat", async () => {
    const { app } = await open("/");
    expect(app.text()).not.toContain("Search");
    expect(app.text()).not.toContain("Menu");
  });

  test("asks how far to leave", async () => {
    const { app, router } = await open("/leave");
    await arrive(playerView());
    expect(app.text()).toContain("Back to the start page");
    await link(app, /^Let go of this character/).trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/leave/free");
    expect(app.text()).toContain("Let go of Wren Aldous?");
  });
});

describe("looking up a rule", () => {
  test("browses, searches as typed, keeps the question on the way back and remembers what was read", async () => {
    replies[SEARCH] = { body: [hit("harm", "Harm and recovery")] };
    replies[`${SEARCH}daz`] = { body: [hit("daze", "Daze", { page: 12, changed: true })] };
    replies["GET /api/table/rules/daze"] = {
      body: rule("daze", "Daze", {
        page: 12,
        changed: true,
        original: { title: "Daze", summary: "Old.", text: "The book says this." },
        partOf: { id: "harm", title: "Harm and recovery" },
        connected: [{ type: "modifies", direction: "from", id: "spent", title: "Spent" }],
      }),
    };
    const { app, router } = await open("/rules");
    await arrive(playerView());
    expect(app.get("[data-part=browse] h2").text()).toBe("Contents");
    expect(app.text()).not.toContain("Looked up this session");

    await app.get("input[type=search]").setValue("daz");
    await typed();
    expect(router.currentRoute.value.query["q"]).toBe("daz");
    expect(app.get(".hits").text()).toContain("Edited for this table");

    await link(app, /^Daze/).trigger("click");
    await flushPromises();
    expect(app.get("h1").text()).toBe("Daze");
    expect(app.findAll(".rule-body > p.prose, .rule-body > .prose > p").map((p) => p.text())).toEqual([
      "Daze in short.",
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(app.get(".original").text()).toContain("The book says this.");
    expect(app.text()).toContain("Changes this");
    expect(link(app, "Open book page 12").attributes("href")).toBe("/api/table/book?page=12");
    expect(app.text()).not.toContain("Turn off");

    router.back();
    await flushPromises();
    expect((app.get("input[type=search]").element as HTMLInputElement).value).toBe("daz");
    await app.get("input[type=search]").setValue("");
    await typed();
    expect(app.text()).toContain("Looked up this session");
  });

  test("says when nothing is found and carries the question to the journal", async () => {
    replies[SEARCH] = { body: [] };
    replies[`${SEARCH}grapnel`] = { body: [] };
    const { app, router } = await open("/rules?q=grapnel");
    await arrive(playerView());
    expect(app.text()).toContain('No rule by the name "grapnel"');
    expect(app.text()).not.toContain("Add a missing rule");
    await link(app, "Make a note of it").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/journal");
    expect((app.get(".add-note input").element as HTMLInputElement).value).toBe("Look up: grapnel");
  });

  test("says that it needs a connection", async () => {
    replies[SEARCH] = { body: [] };
    const { app } = await open("/rules");
    await arrive(playerView());
    await offline();
    expect(app.text()).toContain("Searching the rules needs a connection.");
  });

  test("lets the GM turn a rule off and add a missing one", async () => {
    replies["GET /api/table/rules/daze"] = { body: rule("daze", "Daze") };
    replies["PUT /api/table/rules/daze"] = {};
    const { app, router } = await open("/rules/daze");
    await arrive(gmView());
    await button(app, "Turn off").trigger("click");
    await flushPromises();
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ off: true });

    await router.push("/rules-add?title=Grapnel");
    await flushPromises();
    await app.get("textarea").setValue("A hook on a rope.");
    // The id is made up by the phone, so the reply is found by its shape.
    const answer = globalThis.fetch;
    vi.stubGlobal("fetch", (path: string, init: RequestInit = {}) => {
      if (init.method === "PUT") replies[`PUT ${path}`] = {};
      if (path.startsWith("/api/table/rules/grapnel-")) replies[`GET ${path}`] ??= { body: rule("new", "Grapnel") };
      return answer(path, init);
    });
    await app.get("#rule-form").trigger("submit");
    await flushPromises();
    const written = calls.filter((c) => c.method === "PUT").at(-1);
    expect(written?.path).toMatch(/^\/api\/table\/rules\/grapnel-[0-9a-f]{8}$/);
    expect(written?.body).toEqual({
      body: { title: "Grapnel", summary: "A hook on a rope.", text: "A hook on a rope.", audience: "player" },
    });
  });

  test("makes the GM say who can read an edited rule", async () => {
    replies["GET /api/table/rules/daze"] = { body: rule("daze", "Daze") };
    const { app } = await open("/rules/daze/edit");
    await arrive(gmView());
    await app.get("#rule-form").trigger("submit");
    await flushPromises();
    expect(app.text()).toContain("Say who can read it.");
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  test("asks before the table's text is given up for the book's", async () => {
    replies["GET /api/table/rules/daze"] = { body: rule("daze", "Daze", { changed: true, audience: "player" }) };
    replies["DELETE /api/table/rules/daze"] = {};
    const { app } = await open("/rules/daze/edit");
    await arrive(gmView());
    await button(app, "Use the book text again").trigger("click");
    await flushPromises();
    expect(app.text()).toContain("Your table's text is deleted. This cannot be undone.");
    expect(document.activeElement?.textContent?.trim()).toBe("Keep ours");
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    await button(app, "Keep ours").trigger("click");
    await flushPromises();
    expect(document.activeElement?.textContent?.trim()).toBe("Use the book text again");
    await button(app, "Use the book text again").trigger("click");
    await button(app, "Use the book text").trigger("click");
    await flushPromises();
    expect(calls.some((c) => c.method === "DELETE")).toBe(true);
  });

  test("asks before unsaved words are discarded", async () => {
    replies["GET /api/table/rules/daze"] = { body: rule("daze", "Daze") };
    const { app, router } = await open("/rules/daze/edit");
    await arrive(gmView());
    await app.get("textarea").setValue("Ours.");
    await link(app, "Back").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/rules/daze/edit");
    expect(app.text()).toContain("Discard changes?");
    await button(app, "Keep editing").trigger("click");
    expect((app.get("textarea").element as HTMLTextAreaElement).value).toBe("Ours.");
    await link(app, "Back").trigger("click");
    await flushPromises();
    await button(app, "Discard").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/rules/daze");
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  test("leaves an untouched form without asking", async () => {
    replies["GET /api/table/rules/daze"] = { body: rule("daze", "Daze") };
    const { app, router } = await open("/rules/daze/edit");
    await arrive(gmView());
    await link(app, "Back").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/rules/daze");
  });

  test.each([
    ["is shown first", { text: "The long words." }, ["Daze in short.", "The long words."]],
    ["is not repeated", { text: "Daze in short. And more." }, ["Daze in short. And more."]],
    ["is not repeated when it was cut", { summary: "Daze in…", text: "Daze in full." }, ["Daze in full."]],
    ["stands alone", { text: undefined }, ["Daze in short."]],
    ["only names the sections", { text: undefined, sections: [{ id: "a", title: "Above" }] }, []],
  ])("the short answer %s", async (_case, over, shown) => {
    replies["GET /api/table/rules/daze"] = { body: rule("daze", "Daze", over) };
    const { app } = await open("/rules/daze");
    await arrive(playerView());
    expect(app.findAll(".rule-body > p.prose, .rule-body > .prose > p").map((p) => p.text())).toEqual(shown);
  });

  test("does not pass off old results as the answer to a new question", async () => {
    replies[`${SEARCH}daz`] = { body: [hit("daze", "Daze")] };
    replies[`${SEARCH}hook`] = { body: [hit("boat-hook", "Boat hook")] };
    const answer = globalThis.fetch;
    const held: (() => void)[] = [];
    vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
      if (path.startsWith("/api/table/rules?")) await new Promise<void>((resolve) => held.push(resolve));
      return answer(path, init);
    });
    const release = async () => {
      held.splice(0).forEach((go) => go());
      await flushPromises();
    };
    const { app, router } = await open("/rules?q=daz");
    await arrive(playerView());
    expect(app.text()).toContain("Searching.");
    await release();
    expect(app.get(".hits").text()).toContain("Daze");
    await router.replace("/rules?q=hook");
    await flushPromises();
    expect(app.text()).toContain("Searching.");
    expect(app.find(".hits").exists()).toBe(false);
    await release();
    expect(app.get(".hits").text()).toContain("Boat hook");
  });

  test("is one tap from the sheet: pools, conditions and what is written on it", async () => {
    narrow();
    replies["GET /api/table/rules/daze"] = { body: rule("daze", "Daze") };
    const view = playerView();
    const wren = view.characters[0] as SessionView["characters"][number];
    wren.conditions = [{ instance: "c", condition: "shaken" }];
    wren.skills = { rowing: 2 };
    wren.abilities = [{ id: "ferry-sense", label: "Ferry Sense" }];
    wren.items = [{ id: "boat-hook", label: "Boat hook" }];
    wren.fields = { ...wren.fields, keywords: ["Warden"] };
    const { app, router } = await open("/play");
    await arrive(view);
    const links = () => app.findAll("a").map((a) => a.attributes("href"));
    for (const id of ["daze", "shaken"]) expect(links()).toContain(`/rules/${id}`);
    expect(links()).not.toContain("/rules/vigour");
    for (const id of ["nerve", "rowing", "warden"]) expect(links()).toContain(`/rules/${id}`);
    // An ability and an item open over the sheet, which leads on to their rule.
    for (const [kind, id] of [["abilities", "ferry-sense"], ["gear", "boat-hook"]]) {
      await app.get(`.sheet-${kind} button`).trigger("click");
      await flushPromises();
      expect(app.get('[role="dialog"] a').attributes("href")).toBe(`/rules/${id}`);
      await app.get('[role="dialog"] .panel-head button').trigger("click");
      await flushPromises();
    }
    expect(button(app, /^Remove Shaken/).element.disabled).toBe(false);
    await app.get("a.pool-title").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/rules/daze");
  });

  test("opens the entry from a reminder and puts the reminder off", async () => {
    replies["GET /api/table/rules/ferry-sense"] = { body: rule("ferry-sense", "Ferry Sense") };
    const view = playerView();
    view.reminders = [{ id: "r", ability: "Ferry Sense", actor: "Wren Aldous", type: "informational", text: "Listen." }];
    const { app, router } = await open("/play");
    await arrive(view);
    await link(app, "Read the rule").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/rules/ferry-sense");
    expect(app.find(".over .slip").exists()).toBe(false);
  });
});

describe("choosing a character without a name", () => {
  const free = lobby({
    mine: null,
    characters: [
      { id: "wren", name: "Wren Aldous", fields: {}, heldBy: null, pin: false },
      { id: "osk", name: "Osk Ferrow", fields: {}, heldBy: null, pin: true },
    ],
  });

  test("moves to the name field and says there what is missing", async () => {
    replies["GET /api/table"] = { body: free };
    replies["GET /api/table/characters/wren/preview"] = { body: previewOfWren };
    const scrolled = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => undefined);
    const { app } = await open("/claim");
    await app.get(".card:not(.choice-card) input[type=radio]").setValue(true);
    await button(app, "Look at Wren Aldous").trigger("click");
    await flushPromises();
    await app.get("form").trigger("submit");
    await flushPromises();
    const name = app.get<HTMLInputElement>("input[name=player]");
    expect(document.activeElement).toBe(name.element);
    expect(scrolled.mock.contexts).toContain(name.element);
    expect(name.attributes("aria-invalid")).toBe("true");
    expect(app.get(`#${name.attributes("aria-describedby")}`).text()).toBe("Enter your name.");
    await name.setValue("Ana");
    expect(app.find(".field-problem").exists()).toBe(false);
    scrolled.mockRestore();
  });

  test("docks a new character until one is picked, and names a locked one", async () => {
    replies["GET /api/table"] = { body: free };
    const { app, router } = await open("/claim");
    expect(app.text()).toContain("PIN needed");
    await app.get(".card:not(.choice-card) input[type=radio]").setValue(true);
    expect(app.get(".dock").text()).not.toContain("Add my sheet");
    await router.push("/claim?step=gm");
    await router.push("/claim");
    await flushPromises();
  });

  test("shows the PIN on request", async () => {
    replies["GET /api/table"] = { body: free };
    replies["GET /api/table/characters/wren/preview"] = { body: previewOfWren };
    const { app } = await open("/claim?step=preview&c=wren");
    await flushPromises();
    expect(app.find("input[type=password]").exists()).toBe(true);
    await app.get(".pin-field input[type=checkbox]").setValue(true);
    expect(app.find("input[type=password]").exists()).toBe(false);
  });
});

describe("a picture off a phone", () => {
  test("is made smaller before it is sent", async () => {
    const drawImage = vi.fn();
    vi.stubGlobal("createImageBitmap", async () => ({ width: 4000, height: 3000, close: () => undefined }));
    const context = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue({ drawImage, fillRect: () => undefined } as unknown as CanvasRenderingContext2D);
    const blob = vi
      .spyOn(HTMLCanvasElement.prototype, "toBlob")
      .mockImplementation((done, type) => done(new Blob(["small"], { type: type ?? "" })));
    const { tableApi } = await import("../src/table/api.ts");
    const sent = vi.spyOn(tableApi, "portrait").mockResolvedValue(undefined);
    const { app } = await open("/edit");
    await arrive(playerView());
    const input = app.get<HTMLInputElement>("input[type=file]");
    const large = new File([new Uint8Array(3 * 1024 * 1024)], "photo.png", { type: "image/png" });
    Object.defineProperty(input.element, "files", { value: [large] });
    await input.trigger("change");
    await flushPromises();
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1024, 768);
    expect(sent.mock.calls[0]?.[1]).toMatchObject({ type: "image/jpeg", size: 5 });
    expect(app.text()).toContain("Picture saved.");
    context.mockRestore();
    blob.mockRestore();
  });
});

describe("what the book does not name", () => {
  const ack = async (at: number) => {
    socket().receive({ type: "ack", id: commands()[at]?.id, events: [`e${at + 1}`] });
    await flushPromises();
  };
  const written = (): SessionView => {
    const view = sheet();
    const wren = view.characters[0] as SessionView["characters"][number];
    wren.skills = { rowing: 2 };
    wren.own = [
      { id: "own-1", kind: "attribute", label: "Luck", value: 4 },
      { id: "own-2", kind: "skill", label: "Whistling", value: 1 },
    ];
    wren.items = [{ label: "Lantern oil", note: "3" }];
    wren.abilities = [{ id: "vow", label: "Lamplight Vow", text: "Helps a companion nearby." }];
    wren.pools["own-3"] = { value: 1, max: 4, label: "Favours" };
    return view;
  };

  test("is added, changed and removed on the steps", async () => {
    const { app, router } = await open("/edit?step=attributes");
    await arrive(written());
    await app.get("[data-value=own-1] input").setValue("5");
    await app.get("[data-value=own-1] button").trigger("click");
    await app.get("[data-add=own-attribute] input").setValue("Grit");
    await app.findAll("[data-add=own-attribute] input")[1]?.setValue("0");
    await app.get("[data-add=own-attribute]").trigger("submit");
    await router.push("/edit?step=skills");
    await flushPromises();
    await app.get("[data-value=rowing] button").trigger("click");
    await router.push("/edit?step=abilities");
    await flushPromises();
    await app.get("[data-add=ability] input").setValue("Night Eyes");
    await app.get("[data-add=ability] textarea").setValue("Sees in the dark.");
    await app.get("[data-add=ability]").trigger("submit");
    await router.push("/edit?step=items");
    await flushPromises();
    expect(app.text()).toContain("3");
    await app.get("[data-add=item] input").setValue("Rope");
    await app.get("[data-add=item] label:nth-of-type(2) input").setValue("2");
    await app.get("[data-add=item]").trigger("submit");
    await router.push("/edit?step=pools");
    await flushPromises();
    await button(app, "Remove Favours").trigger("click");
    const [name, max] = app.findAll("[data-add=pool] input");
    await name?.setValue("Omens");
    await max?.setValue("3");
    await app.get("[data-add=pool]").trigger("submit");
    for (let at = 0; at < 8; at++) await ack(at);
    const own = { character: "wren" };
    expect(commands().map((m) => m.command)).toEqual([
      { type: "own.set", ...own, id: "own-1", value: 5 },
      { type: "own.set", ...own, id: "own-1", value: null },
      { type: "own.add", ...own, kind: "attribute", label: "Grit", value: 0 },
      { type: "skill.set", ...own, skill: "rowing", value: null },
      { type: "entry.add", ...own, kind: "ability", label: "Night Eyes", note: "Sees in the dark." },
      { type: "entry.add", ...own, kind: "item", label: "Rope", note: "2" },
      { type: "pool.remove", ...own, pool: "own-3" },
      { type: "pool.add", ...own, label: "Omens", max: 3 },
    ]);
  });

  test("is read on the sheet with its notes", async () => {
    const { app } = await open("/play");
    await arrive(written());
    const details = app.get(".sheet").text();
    for (const part of ["4Luck", "Whistling1", "Lantern oilx3", "Helps a companion nearby."]) {
      expect(details).toContain(part);
    }
    expect(app.findAll(".pool-name").map((n) => n.text())).toContain("Favours");
  });

  test("has its pools on the party and GM screens", async () => {
    const { app, router } = await open("/party");
    const view = written();
    const osk = view.characters[1] as SessionView["characters"][number];
    osk.pools["own-4"] = { value: 2, max: 2, label: "Debts" };
    await arrive(view);
    expect(app.findAll(".mate-pools").map((p) => p.text()).join(" ")).toContain("Debts 2 of 2 held");
    await router.push("/share");
    await flushPromises();
    expect(app.text()).toContain("Favours");
  });
});

describe("text not yet added", () => {
  test("stays a draft while a rule is read, and is added on the next step", async () => {
    replies["GET /api/table/rules/boat-hook"] = { status: 404, body: { error: "not-found" } };
    const { app, router } = await open("/edit?step=items");
    await arrive(sheet());
    await app.get("[data-add=item] input").setValue("Ro");
    await app.get("input[type=search]").setValue("boat");
    await app.get(".read-rule").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/rules/boat-hook");
    expect(commands()).toEqual([]);
    router.back();
    await flushPromises();
    expect(app.get<HTMLInputElement>("[data-add=item] input").element.value).toBe("Ro");
    expect(app.get<HTMLInputElement>("input[type=search]").element.value).toBe("boat");
    await button(app, "Next: Pools").trigger("click");
    await flushPromises();
    expect(commands().map((m) => m.command)).toEqual([
      { type: "entry.add", character: "wren", kind: "item", label: "Ro" },
    ]);
  });
});

describe("leaving the steps", () => {
  test("goes back to where they were opened from and says the sheet is saved", async () => {
    const { app, router } = await open("/play");
    await arrive(sheet());
    await router.push("/edit?step=pools");
    await flushPromises();
    await button(app, "Finish").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/play");
    expect(app.get(".dock").text()).toContain("Sheet saved.");
    await router.push("/edit");
    await flushPromises();
    await button(app, "Back").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/play");
  });
});

describe("a session", () => {
  const paused = (view: SessionView): SessionView => ({ ...view, session: { number: 4, status: "paused" } });
  const ended = (view: SessionView): SessionView => ({ ...view, session: { number: 4, status: "ended" } });

  test("is paused from the menu by the GM", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app, router } = await open("/gm");
    await arrive(gmView());
    await button(app, "Menu").trigger("click");
    await link(app, "Pause or end session").trigger("click");
    await flushPromises();
    await button(app, /^Pause/).trigger("click");
    await flushPromises();
    expect(commands()[0]?.command).toEqual({ type: "session.pause" });
    expect(router.currentRoute.value.path).toBe("/gm");
  });

  test("tells a player on every screen that it is paused, and offers no way to resume it", async () => {
    const { app, router } = await open("/play");
    await arrive(paused(playerView()));
    expect(app.get("h1").text()).toBe("Paused");
    expect(app.get(".session-state").text()).toBe("Session 4 is paused. The GM resumes it.");
    expect(app.text()).not.toContain("Resume session");
    expect(app.find(".pool").exists()).toBe(false);
    await button(app, /^Open the sheet/).trigger("click");
    expect(app.find(".pool").exists()).toBe(true);
    expect(app.get(".session-banner").text()).toContain("Session 4 is paused");
    await router.push("/party");
    await flushPromises();
    expect(app.get(".session-banner").text()).toContain("Session 4 is paused");
    await button(app, "Menu").trigger("click");
    expect(app.findAll(".menu-list a").map((a) => a.text())).toEqual(["Switch character", "Settings", "Help", "Leave", "Start page"]);
  });

  test("lets any player resume at a table without a GM", async () => {
    const { app } = await open("/play");
    await arrive(paused({ ...playerView(), hasGm: false }));
    await button(app, /^Resume session/).trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "session.resume" });
  });

  test("is ended only after the summary", async () => {
    const { app, router } = await open("/session");
    await arrive({ ...playerView(), hasGm: false });
    await button(app, /^End session/).trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/session/end");
    expect(app.text()).toContain("Kept for next time");
    expect(commands()).toHaveLength(0);
    await button(app, "End session").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "session.end" });
  });

  test("starts the next one with the resets a person left ticked", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app, router } = await open("/gm");
    await arrive({ ...ended(gmView()), resets: ["vigour", "spark"] });
    expect(app.get("h1").text()).toBe("Session 4 ended");
    await button(app, /^Start session 5/).trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/session/start");
    expect(app.text()).toContain("Spark back to full");
    expect(app.text()).toContain("Wren Aldous: 1 to 2");
    await app.get("input[value=vigour]").setValue(false);
    await button(app, "Start session 5").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "session.start", reset: ["spark"] });
  });

  test("keeps a line for next time and shows it with the time to everyone", async () => {
    const { app, router } = await open("/session/end");
    await arrive({ ...playerView(), hasGm: false });
    await app.get("input[name=session-note]").setValue("  The token is still missing.  ");
    await button(app, "End session").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "session.end", note: "The token is still missing." });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    const since = "2026-03-02T19:30:00.000Z";
    const note = "The token is still missing.";
    await arrive({ ...playerView(), session: { number: 1, status: "ended", since, note } });
    await router.push("/play");
    await flushPromises();
    expect(app.text()).toContain(`"${note}"`);
    expect(app.get(".screen-subtitle").text()).toContain(`Ended ${whenOf(since)}`);
    expect(app.find(".choice.primary").exists()).toBe(false);
  });

  test("marks the next step, and dates the last session where the next one starts", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app, router } = await open("/gm");
    const since = "2026-03-02T19:30:00.000Z";
    await arrive({ ...gmView(), session: { number: 4, status: "paused", since } });
    expect(app.get(".choice.primary").text()).toContain("Resume session");
    expect(app.get(".screen-subtitle").text()).toBe(`Session 4, since ${whenOf(since)}`);
    const note = "Ask about the beacon.";
    const lastPlayed = "2026-02-23T19:30:00.000Z";
    await arrive({ ...gmView(), session: { number: 4, status: "ended", since, lastPlayed, note } });
    expect(app.get(".dock .btn.primary").text()).toBe("Start session 5");
    await router.push("/session/start");
    await flushPromises();
    expect(app.get(".screen-subtitle").text()).toBe(`Last time: ${dayOf(since)}`);
    expect(app.text()).toContain(`"${note}"`);
    await arrive({ ...gmView(), session: { number: 5, status: "open", lastPlayed: since } });
    await router.push("/session");
    await flushPromises();
    expect(app.get(".screen-subtitle").text()).toBe(`Running, last played ${dayOf(since)}`);
  });

  test("does not call the text of an adventure's scene the GM's own notes", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    await arrive({
      ...gmView(),
      scenes: [{ id: "s1", name: "Toll house", current: true, notes: "Book text.", source: "adventure:0:Toll house" }],
    });
    await button(app, "Scene").trigger("click");
    expect(app.get(".scene-card").text()).toContain("Scene notes");
    expect(app.get(".scene-card").text()).not.toContain("Your notes");
  });

  test("keeps the GM's notes on a scene", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app, router } = await open("/scenes/new");
    await arrive(gmView());
    await app.get("input[name=scene-name]").setValue("Toll house");
    await app.get("textarea[name=scene-notes]").setValue("The keeper lies.");
    await app.get("#scene-new").trigger("submit");
    await flushPromises();
    expect(commands()[0]?.command).toEqual({ type: "scene.add", name: "Toll house", notes: "The keeper lies." });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await arrive({ ...gmView(), scenes: [{ id: "s1", name: "Toll house", current: true, notes: "The keeper lies." }] });
    expect(router.currentRoute.value.path).toBe("/gm");
    expect(app.get(".scene-card").text()).not.toContain("The keeper lies.");
    await button(app, "Scene").trigger("click");
    await button(app, "Your notes").trigger("click");
    expect(app.get(".scene-notes").text()).toBe("The keeper lies.");
    expect(app.get(".scene-card").text()).not.toContain("A scene is the place");
  });

  test("says that it needs a connection", async () => {
    const { app } = await open("/session");
    await arrive({ ...playerView(), hasGm: false });
    await offline();
    expect(button(app, /^Pause/).element.disabled).toBe(true);
    expect(app.text()).toContain("Needs a connection");
  });
});

describe("the journal", () => {
  const at = "2026-03-02T19:30:00.000Z";
  const record = [
    { id: "e1", at, session: 1, kind: "note", text: "The keeper wants a token." },
    { id: "e2", at, session: 1, kind: "session", what: "ended" },
    { id: "e3", at, session: 2, kind: "session", what: "started" },
    { id: "e4", at, session: 2, kind: "condition", who: "Wren Aldous", ref: "shaken", what: "added" },
    { id: "e5", at, session: 2, kind: "pool", who: "Wren Aldous", ref: "vigour", amount: 2 },
    { id: "e6", at, session: 2, kind: "note", text: "Removed since." },
  ];

  test("names what happened this session and keeps past sessions apart", async () => {
    replies["GET /api/table/journal"] = { body: record };
    const { app, router } = await open("/journal");
    await arrive({ ...playerView(), session: { number: 2, status: "open" } });
    const today = app.get(".entries").text();
    expect(today).toContain("Session 2 started");
    expect(today).toContain("Wren Aldous gained: Shaken");
    expect(today).toContain("Wren Aldous: Vigour hurt 2");
    expect(today).not.toContain("Removed since.");
    expect(today).not.toContain("The keeper wants a token.");
    await link(app, /^Session 1/).trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/journal/1");
    expect(app.get(".entries").text()).toContain("The keeper wants a token.");
    expect(app.get(".entries").text()).toContain("Osk Ferrow's note");
  });

  test("puts the newest first and links to past sessions from the top", async () => {
    replies["GET /api/table/journal"] = { body: record };
    const { app } = await open("/journal");
    await arrive({ ...playerView(), session: { number: 2, status: "open" } });
    const today = app.get(".entries").text();
    expect(today.indexOf("Vigour +2")).toBeLessThan(today.indexOf("Session 2 started"));
    const link = app.get(".past-link");
    expect(link.element.compareDocumentPosition(app.get(".entries").element)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await link.trigger("click");
    expect(document.activeElement?.id).toBe("past");
  });

  test("keeps the notes and says so without a connection", async () => {
    replies["GET /api/table/journal"] = { status: 500, body: {} };
    const { app } = await open("/journal");
    await arrive(playerView());
    await offline();
    expect(app.text()).toContain("The journal needs a connection.");
    expect(app.get(".entries").text()).toContain("The keeper wants a token.");
  });
});

describe("running the game from the character list", () => {
  const signedOut = () => (replies["GET /api/admin/state"] = { body: { hasAdmin: true, signedIn: false } });
  const sentTo = (path: string) => calls.filter((c) => c.method === "POST" && c.path === path).map((c) => c.body);

  test("asks for the GM password, then takes the seat", async () => {
    signedOut();
    let manages = false;
    replies["GET /api/table"] = () => ({ body: lobby({ mine: null, hasGm: false, manages }) });
    replies["POST /api/table/unlock"] = () => {
      manages = true;
      return {};
    };
    replies["POST /api/table/claim"] = {};
    const { app, router } = await open("/claim");
    await link(app, /I run this game/).trigger("click");
    await flushPromises();
    expect(app.get("input[name=gm-password]").attributes("autocomplete")).toBe("current-password");
    await app.get("input[name=gm-password]").setValue("lantern causeway");
    await app.get("#gm-form").trigger("submit");
    await flushPromises();
    expect(sentTo("/api/table/unlock")).toEqual([{ password: "lantern causeway" }]);
    expect(app.find('a[href="/campaigns/c1"]').exists()).toBe(true);
    await app.get("input[name=player]").setValue("Robin");
    await button(app, "Take the GM seat").trigger("click");
    await flushPromises();
    expect(sentTo("/api/table/claim")).toEqual([{ playerName: "Robin", gm: true }]);
    expect(router.currentRoute.value.path).toBe("/gm");
  });

  test("says a wrong password at its field", async () => {
    signedOut();
    replies["GET /api/table"] = { body: lobby({ mine: null }) };
    replies["POST /api/table/unlock"] = { status: 403, body: { error: "wrong-password" } };
    const { app } = await open("/claim?step=gm");
    await app.get("input[name=gm-password]").setValue("not the password");
    await app.get("#gm-form").trigger("submit");
    await flushPromises();
    expect(app.get(".field-problem").text()).toContain("Wrong password.");
  });

  test("says that an older campaign has no password yet", async () => {
    signedOut();
    replies["GET /api/table"] = { body: lobby({ mine: null, hasPassword: false }) };
    const { app } = await open("/claim?step=gm");
    expect(app.text()).toContain("This campaign has no GM password yet.");
    expect(app.find("input[name=gm-password]").exists()).toBe(false);
  });

  test("asks before it takes a GM seat that another phone holds", async () => {
    signedOut();
    replies["GET /api/table"] = { body: lobby({ mine: null, manages: true }) };
    replies["POST /api/table/claim"] = { status: 409, body: { error: "taken" } };
    const { app, router } = await open("/claim?step=gm");
    await app.get("input[name=player]").setValue("Robin");
    await button(app, "Take the GM seat").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ step: "takeover", c: "gm" });
    expect(sentTo("/api/table/claim")).toEqual([{ playerName: "Robin", gm: true }]);
    replies["POST /api/table/claim"] = {};
    await button(app, "Take the GM seat over").trigger("click");
    await flushPromises();
    expect(sentTo("/api/table/claim")[1]).toEqual({ playerName: "Robin", gm: true, takeOver: true });
  });
});

describe("GM material without the GM seat", () => {
  const scene = { audience: "gm", title: "The toll house", page: 3, text: "Kept from players.", npcs: [], tests: [], facts: [] };
  const warned = (path: string) => warnedCalls.filter(([asked]) => asked === path).map(([, campaign]) => campaign);
  const managing = async () => {
    replies["GET /api/table"] = { body: lobby({ mine: null, manages: true }) };
    replies["GET /api/admin/campaigns/c1"] = {
      body: {
        name: "Demo campaign",
        roomCode: "ABC234",
        systemId: "demo",
        system: "Demo system",
        version: 1,
        latest: 1,
        hasPassword: true,
        setting: { open: true, known: false, book: false },
        adventure: true,
        seats: [],
        characters: [],
      },
    };
    replies["GET /api/table/adventure"] = { body: { audience: "gm", title: "The toll", scenes: [scene] } };
    replies["GET /api/table/rules/hidden-door"] = {
      body: { id: "hidden-door", title: "Hidden door", summary: "Behind the hearth.", audience: "gm", sections: [], connected: [] },
    };
    const opened = await open("/campaigns/c1");
    const show = async () => {
      await button(opened.app, "Open GM material").trigger("click");
      expect(opened.app.text()).toContain("This shows what only the GM should know.");
      await button(opened.app, "Show the adventure").trigger("click");
      await flushPromises();
      // The server closes the connection of a phone without a seat.
      FakeSocket.all.at(-1)?.onclose?.({ code: 4401 });
      await flushPromises();
    };
    return { ...opened, show };
  };

  test("asks every time, and says so with every request it makes while open", async () => {
    const { app, router, show } = await managing();
    await button(app, "Open GM material").trigger("click");
    await button(app, "Keep it hidden").trigger("click");
    await flushPromises();
    expect(warned("/api/table/adventure")).toEqual([]);

    await show();
    expect(router.currentRoute.value.path).toBe("/adventure");
    expect(app.text()).toContain("The toll house");
    expect(warned("/api/table/adventure")).toContain("c1");

    await router.push("/adventure/0");
    await flushPromises();
    expect(app.text()).toContain("Kept from players.");
    expect(app.text()).toContain("needs the GM seat");
    expect(app.findAll("button").map((b) => b.text())).not.toContain("Use this scene");

    await router.push("/rules/hidden-door");
    await flushPromises();
    expect(app.text()).toContain("Behind the hearth.");
    expect(warned("/api/table/rules/hidden-door")).toEqual(["c1"]);
    expect(app.text()).toContain("Edit this rule");
    expect(JSON.stringify({ ...localStorage })).not.toContain("hearth");

    await link(app, /^Close$/).trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/campaigns/c1");
    expect(app.findAll("button").map((b) => b.text())).not.toContain("Show the adventure");

    warnedCalls = [];
    await router.push("/rules/hidden-door");
    await flushPromises();
    expect(warnedCalls).toEqual([]);
  });

  test("keeps an edited rule editable when Close asks about it first", async () => {
    const { app, router, show } = await managing();
    await show();
    await router.push("/rules/hidden-door/edit");
    await flushPromises();
    await app.get("textarea").setValue("Ours.");
    await link(app, /^Close$/).trigger("click");
    await flushPromises();
    expect(app.text()).toContain("Discard changes?");
    await button(app, "Keep editing").trigger("click");
    expect((app.get("textarea").element as HTMLTextAreaElement).value).toBe("Ours.");
  });

  test("keeps nothing read through it on the phone, also once the GM seat is known", async () => {
    const { app, router } = await managing();
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    await button(app, "Open GM material").trigger("click");
    await button(app, "Show the rules").trigger("click");
    await flushPromises();
    await arrive(gmView());
    await router.push("/rules/hidden-door");
    await flushPromises();
    expect(app.text()).toContain("Behind the hearth.");
    expect(JSON.stringify({ ...localStorage })).not.toContain("hearth");
  });

  test("ticks no scene as used, which a seat without the GM's view cannot know", async () => {
    const { app } = await managing();
    replies["GET /api/table"] = { body: lobby({ manages: true }) };
    await button(app, "Open GM material").trigger("click");
    await button(app, "Show the adventure").trigger("click");
    await flushPromises();
    const view = playerView();
    await arrive({ ...view, scenes: [{ id: "s1", name: "The toll house", source: "adventure:0" }] } as SessionView);
    const row = app.get(".adventure-list li");
    expect(row.text()).toContain("The toll house");
    // Only the arrow that leads on: a used scene has its tick in front.
    expect(row.findAll("svg")).toHaveLength(1);
  });

  test("is over once a play screen is shown", async () => {
    const { router, show } = await managing();
    await show();
    await router.push("/party");
    warnedCalls = [];
    await router.push("/adventure");
    await flushPromises();
    expect(warnedCalls).toEqual([]);
  });
});

describe("saved names", () => {
  const asGm = async (path: string) => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const opened = await open(path);
    await arrive(gmView());
    return opened;
  };
  const posted = () => calls.filter((c) => c.method === "POST" && c.path === "/api/table/assets").map((c) => c.body);
  const hound = { id: "a1", kind: "enemy", name: "Toll hound", version: 1, pools: { vigour: 4, daze: 2 } };

  test("the GM saves an enemy from the Edit panel under the name of its group", async () => {
    replies["POST /api/table/assets"] = { status: 201, body: { id: "a1" } };
    const { app } = await asGm("/gm");
    await openRow(app, "Wight 2");
    await button(app, "Edit Wight 2").trigger("click");
    await button(app, "Save to use again").trigger("click");
    await flushPromises();
    expect(posted()).toEqual([{ npc: "w2", name: "Wight" }]);
    expect(app.get(".npc-saved").text()).toBe("Wight saved to use again.");
  });

  test("offers saved and book enemies for part of a name and fills every maximum", async () => {
    replies["GET /api/table/assets?q=toll"] = {
      body: [hound, { kind: "enemy", name: "Toll wraith", version: 1, pools: { vigour: 7 }, fromBook: true }],
    };
    const { app } = await asGm("/enemies/add");
    await app.get("input[name=npc-name]").setValue("toll");
    await flushPromises();
    expect(app.findAll(".choice").map((c) => c.text())).toEqual([
      expect.stringContaining("Saved. Vigour 4, Daze 2"),
      expect.stringContaining("From the book. Vigour 7"),
    ]);
    await app.findAll(".choice")[0]?.trigger("click");
    await flushPromises();
    expect(app.findAll(".choice")).toHaveLength(0);
    expect((app.get("input[name=npc-name]").element as HTMLInputElement).value).toBe("Toll hound");
    await app.get("input[name=npc-max]").setValue(5);
    await app.get(".npc-add").trigger("submit");
    expect(commands()[0]?.command).toMatchObject({
      label: "Toll hound",
      pool: { id: "vigour", max: 5 },
      extra: [{ id: "daze", max: 2 }],
    });
  });

  test("a player notes a name and deletes one only after asking", async () => {
    replies["GET /api/table/assets?saved=true"] = {
      body: [{ id: "a2", kind: "enemy", name: "Marsh thing", version: 1, by: "Wren", mine: true }],
    };
    replies["POST /api/table/assets"] = { status: 201, body: { id: "a3" } };
    replies["DELETE /api/table/assets/a2"] = { status: 204 };
    const { app } = await open("/saved");
    await arrive(playerView());
    await app.get("input[name=saved-name]").setValue("Reed walker");
    await app.get("textarea[name=saved-note]").setValue("Came from the reeds.");
    await app.get(".saved-new").trigger("submit");
    await flushPromises();
    expect(posted()).toEqual([{ kind: "enemy", name: "Reed walker", note: "Came from the reeds." }]);
    await button(app, "Delete Marsh thing").trigger("click");
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    await button(app, "Delete").trigger("click");
    await flushPromises();
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/api/table/assets/a2")).toBe(true);
    await offline();
    expect(app.text()).toContain("Saved names need a connection.");
    expect(button(app, "Save the name").element.disabled).toBe(true);
  });

  test("a player cannot delete a name another player saved, and sees who did", async () => {
    replies["GET /api/table/assets?saved=true"] = {
      body: [{ id: "a4", kind: "enemy", name: "Bog troll", version: 1, by: "Osk" }, { id: "a5", kind: "item", name: "Lamp", version: 1, by: "Wren", mine: true }],
    };
    const { app } = await open("/saved");
    await arrive(playerView());
    await flushPromises();
    expect(app.text()).toContain("Saved by Osk");
    expect(app.text()).toContain("Saved by you");
    expect(app.findAll("button").some((b) => b.text() === "Delete Bog troll")).toBe(false);
    expect(app.findAll("button").some((b) => b.text() === "Delete Lamp")).toBe(true);
  });

  test("copies the words of a journal note only when the party already reads them", async () => {
    replies["GET /api/table/assets?saved=true"] = { body: [] };
    const view = playerView();
    view.notes = [
      { id: "n1", text: "The keeper wants a token.", author: "seat-osk", mine: false, audience: "party" },
      { id: "n2", text: "Owes the ferrywoman.", author: view.me.seat, mine: true, audience: "owner" },
    ];
    const { app, router } = await open("/journal");
    await arrive(view);
    expect(app.findAll("a").filter((a) => a.text() === "Save a name from this note")).toHaveLength(2);
    const note = () => (app.get("textarea[name=saved-note]").element as HTMLTextAreaElement).value;
    await router.push("/saved?from=n1");
    await flushPromises();
    expect(note()).toBe("The keeper wants a token.");
    await router.push("/journal");
    await router.push("/saved?from=n2");
    await flushPromises();
    expect(app.text()).toContain("Owes the ferrywoman.");
    expect(note()).toBe("");
  });
});

describe("an adventure", () => {
  const ADVENTURE = "GET /api/table/adventure";
  const scene = {
    title: "The ford house",
    page: 3,
    text: "Rain on the ford.",
    npcs: [{ name: "Reed stalker", count: 2, pools: { vigour: 4, daze: 3, "resolve-dice": 2 } }, { name: "Ferry hand" }],
    tests: [
      { category: "Saving Throw", difficulty: 3 },
      { category: "skill-test", skill: "Rowing" },
      { category: "Juggling" },
    ],
    facts: [{ title: "The bell", text: "It is hollow." }],
  };
  const atTable = (): SessionView => ({ ...gmView(), npcs: [], facts: [], scenes: [] });
  beforeEach(() => {
    replies[ADVENTURE] = { body: { scenes: [scene] } };
  });

  test("is offered on the GM table only when there is one", async () => {
    replies[ADVENTURE] = { status: 404, body: { error: "Not found." } };
    const { app } = await open("/gm");
    await arrive(atTable());
    expect(app.find('a[href="/adventure"]').exists()).toBe(false);
  });

  test("lists its scenes from the GM table", async () => {
    const { app, router } = await open("/gm");
    await arrive(atTable());
    await app.get('a[href="/adventure"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/adventure");
    expect(app.get('a[href="/adventure/0"]').text()).toContain("The ford house");
  });

  test("is never asked for by a player", async () => {
    await open("/adventure");
    await arrive(playerView());
    expect(calls.some((c) => c.path === "/api/table/adventure")).toBe(false);
  });

  const OPEN = "POST /api/table/adventure/scenes/0/open";

  test("asks the server to set the scene up, once", async () => {
    replies[OPEN] = { status: 204 };
    const { app } = await open("/adventure/0");
    await arrive(atTable());
    await button(app, "Use this scene").trigger("click");
    expect(button(app, "Use this scene").attributes("disabled")).toBeDefined();
    await flushPromises();
    expect(calls.filter((c) => c.path.endsWith("/scenes/0/open"))).toHaveLength(1);
    expect(commands()).toEqual([]);
  });

  test("says so when a scene is already set up, even renamed", async () => {
    replies[OPEN] = { status: 204 };
    const { app } = await open("/adventure/0");
    await arrive({ ...atTable(), scenes: [{ id: "s1", name: "Renamed", source: "adventure:0", current: false }] });
    expect(app.text()).toContain("Already set up.");
    await button(app, "Use this scene").trigger("click");
    await flushPromises();
    expect(app.text()).toContain("was already set up. Switched to it.");
  });

  test("offers the button again when the server could not set the scene up", async () => {
    replies[OPEN] = { status: 500, body: { error: "Broken." } };
    const { app } = await open("/adventure/0");
    await arrive(atTable());
    await button(app, "Use this scene").trigger("click");
    await flushPromises();
    expect(app.find("[role=alert]").exists()).toBe(true);
    expect(button(app, "Use this scene").attributes("disabled")).toBeUndefined();
  });

  test("declares a test of the scene for the whole table in one tap", async () => {
    const { app } = await open("/adventure/0");
    await arrive(atTable());
    expect(app.text()).toContain("Difficulty 3");
    expect(app.text()).toContain("Juggling. Not in the rulebook");
    await button(app, /^Skill Test \(Rowing\)/).trigger("click");
    expect(commands()[0]?.command).toEqual({
      type: "test.declare",
      who: { table: true },
      test: "skill-test",
      skill: "rowing",
    });
  });

  test("shows the GM what a test was called", async () => {
    const { app } = await open("/gm");
    await arrive({ ...atTable(), tests: [{ id: "t1", character: "wren", test: "saving-throw", name: "Juggling", mine: true }] });
    expect(app.get(".test-group h3").text()).toContain("Juggling, ");
  });

  test("keeps the passages of a scene folded by title and makes a fact of one only when asked", async () => {
    const { app } = await open("/adventure/0");
    await arrive(atTable());
    const passage = app.get("details.passage");
    expect(passage.get("summary").text()).toBe("The bell");
    expect((passage.element as HTMLDetailsElement).open).toBe(false);
    expect(commands()).toEqual([]);
    await button(app, "Make a fact: The bell").trigger("click");
    await button(app, "Make a fact: The bell").trigger("click");
    expect(commands().map((m) => m.command)).toEqual([{ type: "fact.add", text: "The bell: It is hollow.", to: [] }]);
    await arrive({ ...atTable(), facts: [{ id: "f", text: "The bell: It is hollow.", to: [] }] });
    // The new fact is open under its passage, to be trimmed and told.
    expect((passage.get("textarea[name=fact-change]").element as HTMLTextAreaElement).value).toBe("The bell: It is hollow.");
    expect(passage.find("select[name=fact-meant]").exists()).toBe(true);
    await button(app, "Close the fact of The bell").trigger("click");
    expect(passage.text()).toContain("Already a fact");
    expect(passage.find("button").exists()).toBe(false);
  });

  test("saves what was trimmed before telling the new fact", async () => {
    const { app } = await open("/adventure/0");
    await arrive(atTable());
    await button(app, "Make a fact: The bell").trigger("click");
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await arrive({ ...atTable(), facts: [{ id: "f", text: "The bell: It is hollow.", to: [] }] });
    await app.get("textarea[name=fact-change]").setValue("The bell is hollow and cracked.");
    await button(app, "Reveal to Osk Ferrow").trigger("click");
    const sent = () => commands().map((m) => m.command);
    expect(sent()[1]).toEqual({ type: "fact.edit", fact: "f", text: "The bell is hollow and cracked." });
    socket().receive({ type: "ack", id: commands()[1]?.id, events: ["e2"] });
    await flushPromises();
    expect(sent()[2]).toEqual({ type: "fact.reveal", fact: "f", to: ["seat-osk"] });
    expect(app.find("textarea[name=fact-change]").exists()).toBe(false);
  });

  test("offers the passages of the running scene where the GM reveals", async () => {
    const { app } = await open("/gm");
    await arrive(atTable());
    expect(app.find("details.passage").exists()).toBe(false);
    await arrive({ ...atTable(), scenes: [{ id: "s1", name: "Ford", source: "adventure:0:The ford house", current: true }] });
    const reveal = app.get('section[aria-labelledby="reveal"]');
    expect(reveal.text()).toContain("Passages of The ford house");
    await reveal.get('button[aria-label="Make a fact: The bell"]').trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "fact.add", text: "The bell: It is hollow.", to: [] });
  });

  const untracked = (label: string) => ({ id: label, label, listed: false, pools: {}, conditions: [], down: false });
  const withGroup = async () => {
    const { app } = await open("/gm");
    await arrive({ ...atTable(), npcs: [untracked("Marsh wight 1"), untracked("Marsh wight 2"), untracked("Ferry hand")] });
    await openRow(app, "Marsh wight 1");
    await button(app, "Edit Marsh wight 1").trigger("click");
    return app;
  };

  test("says which threats get no tracker", async () => {
    const { app } = await open("/adventure/0");
    await arrive(atTable());
    const threats = app.findAll(".scene-parts li");
    expect(threats[0]?.text()).not.toContain("No statblock");
    expect(threats[1]?.text()).toContain("No statblock of this name");
  });

  test("gives a group without a tracker the pools of the statblock the GM picks", async () => {
    replies["GET /api/table/assets?q=reed"] = {
      body: [{ kind: "enemy", name: "Reed stalker", version: 1, pools: { vigour: 4, daze: 3, "resolve-dice": 2 }, fromBook: true }],
    };
    const app = await withGroup();
    expect(commands()).toEqual([]);
    await app.get("input[name=npc-statblock]").setValue("reed");
    await flushPromises();
    await button(app, /^Reed stalker/).trigger("click");
    const sent = () => commands().map((m) => m.command);
    for (let i = 0; i < 4; i++) {
      socket().receive({ type: "ack", id: commands()[i]?.id, events: [`e${i}`] });
      await flushPromises();
    }
    expect(sent()).toEqual(
      ["Marsh wight 1", "Marsh wight 2"].flatMap((npc) => [
        { type: "npc.pool", npc, pool: "vigour", max: 4 },
        { type: "npc.pool", npc, pool: "daze", max: 3 },
      ]),
    );
  });

  test("types a maximum for one enemy of a group alone when asked", async () => {
    const app = await withGroup();
    await app.get("input[name=npc-group]").setValue(false);
    await app.get("input[name=npc-pool-max]").setValue(7);
    await app.get("input[name=npc-pool-max]").element.closest("form")?.requestSubmit();
    await flushPromises();
    expect(commands().map((m) => m.command)).toEqual([{ type: "npc.pool", npc: "Marsh wight 1", pool: "vigour", max: 7 }]);
  });

  test("declares a test the rulebook does not name as the type the GM picks, under the book's name", async () => {
    const { app } = await open("/adventure/0");
    await arrive(atTable());
    const declare = () => button(app, "Declare Juggling");
    expect(declare().attributes("disabled")).toBeDefined();
    await app.get("select[name=test-type]").setValue("skill-test");
    expect(declare().attributes("disabled")).toBeDefined();
    await app.get("select[name=test-skill]").setValue("rowing");
    await declare().trigger("click");
    await declare().trigger("click");
    expect(commands().map((m) => m.command)).toEqual([
      { type: "test.declare", who: { table: true }, test: "skill-test", skill: "rowing", name: "Juggling" },
    ]);
  });

  test("needs a connection", async () => {
    const { app } = await open("/adventure/0");
    await arrive(atTable());
    await offline();
    expect(app.text()).toContain("Using a scene or declaring a test needs a connection.");
    expect(button(app, "Use this scene").attributes("disabled")).toBeDefined();
  });
});

describe("closing the gaps", () => {
  const line = (over: object) => ({ id: "e4", at: "2026-01-01T20:00:00Z", session: 1, kind: "pool", ref: "vigour", amount: 1, ...over });
  const asGm = async (path: string) => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const opened = await open(path);
    await arrive(gmView());
    return opened;
  };

  test("links to the source from the start page and settings", async () => {
    replies["GET /api/systems"] = { body: [] };
    const { app, router } = await open("/");
    const source = () => app.find('a[href="https://github.com/LetsGaming/hireling"]').exists();
    expect(source()).toBe(true);
    await router.push("/settings");
    // The campaign is named to the store only now, which then connects afresh.
    await flushPromises();
    await arrive(playerView());
    expect(source()).toBe(true);
  });

  test("says who changed a shared thing and undoes it from the journal in two taps", async () => {
    replies["GET /api/table/journal"] = { body: [line({ who: "Wren Aldous", by: "Osk Ferrow", undo: true })] };
    const { app } = await asGm("/journal");
    expect(app.text()).toContain("Wren Aldous: Vigour hurt 1 (by Osk Ferrow)");
    await button(app, /^Undo:/).trigger("click");
    expect(commands()).toHaveLength(0);
    await button(app, "Undo it").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "undo", event: "e4" });
  });

  test("names the skill of a declared test", async () => {
    replies["GET /api/table/journal"] = {
      body: [line({ kind: "test", ref: "skill-test", skill: "rowing", what: "declared", who: "Wren Aldous" })],
    };
    const { app } = await open("/journal");
    await arrive(playerView());
    expect(app.text()).toContain("Wren Aldous: Skill Test (Rowing) declared");
  });

  test("says what was edited on a sheet and which enemy came", async () => {
    replies["GET /api/table/journal"] = {
      body: [
        line({ kind: "sheet", part: "skill", ref: "rowing", amount: 3, who: "Wren Aldous" }),
        line({ id: "e5", kind: "sheet", part: "background", ref: undefined, who: "Wren Aldous" }),
        line({ id: "e6", kind: "npc", what: "added", text: "Wight 1", undo: true }),
      ],
    };
    const { app } = await asGm("/journal");
    expect(app.text()).toContain("Wren Aldous: Rowing set to 3");
    expect(app.text()).toContain("Wren Aldous: Background changed");
    expect(app.text()).toContain("Wight 1 added to the table");
    expect(app.text()).not.toContain("Save to use again");
  });

  test("opens a combined line to its steps, undoes one, and finds words inside them", async () => {
    replies["GET /api/table/journal"] = {
      body: [
        line({
          who: "Wren Aldous",
          amount: 3,
          steps: [line({ who: "Wren Aldous", undo: true }), line({ id: "e5", who: "Wren Aldous", amount: 2 })],
        }),
        line({ id: "e6", kind: "setup", who: "Wren Aldous", steps: [line({ id: "e6", kind: "sheet", part: "background", text: "Aims", picked: "Keep the lamp" })] }),
      ],
    };
    const { app } = await asGm("/journal");
    expect(app.text()).toContain("Wren Aldous: Vigour hurt 3");
    expect(app.text()).toContain("2 changes");
    expect(app.text()).toContain("Wren Aldous: Choices made");
    expect(app.text()).toContain("Aims: Keep the lamp");
    await button(app, "Undo: Vigour hurt 1").trigger("click");
    await button(app, "Undo it").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "undo", event: "e4" });
    await app.find('.journal-search input').setValue("keep the lamp");
    expect(app.find(".journal-log").text()).toContain("Choices made");
    expect(app.find(".journal-log").text()).not.toContain("hurt 3");
  });

  test("offers no undo for a line the server did not allow", async () => {
    replies["GET /api/table/journal"] = { body: [line({})] };
    const { app } = await open("/journal");
    await arrive(playerView());
    expect(app.text()).toContain("Vigour hurt 1");
    expect(app.text()).not.toContain("Undo:");
  });

  test("says what somebody else just did to a shared pool", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    const next = playerView();
    next.sharedPools = { "resolve-dice": { value: 2, max: 5 } };
    next.sharedChanges = { "resolve-dice": { by: "Osk Ferrow", mine: false } };
    await arrive(next);
    expect(app.get(".dock").text()).toContain("Resolve dice now 2, by Osk Ferrow.");
  });

  test("says what somebody else did to the scene and to where a character is", async () => {
    const zones = (at: string) => [
      { id: "z1", name: "Dock", characters: at === "z1" ? ["wren"] : [] },
      { id: "z2", name: "Loft", characters: at === "z2" ? ["wren"] : [] },
    ];
    const gm = { by: "GM", mine: false };
    const { app } = await open("/play");
    await arrive({ ...playerView(), zones: zones("z1"), sceneChange: { count: 1, ...gm } });
    expect(app.get(".dock").text()).not.toContain("by GM");
    await arrive({ ...playerView(), zones: zones("z2"), sceneChange: { count: 1, ...gm }, placeChanges: { wren: gm } });
    expect(app.get(".dock").text()).toContain("You are now in Loft, by GM.");
    await arrive({ ...playerView(), sceneChange: { count: 2, ...gm } });
    expect(app.get(".dock").text()).toContain("New scene, by GM.");
  });

  test("saves an enemy that has left the table", async () => {
    replies["GET /api/table/journal"] = { body: [line({ kind: "npc", what: "removed", text: "Wight 1", npc: "w1" })] };
    replies["POST /api/table/assets"] = { status: 201, body: { id: "a" } };
    const { app } = await asGm("/journal");
    await button(app, /^Save to use again/).trigger("click");
    await flushPromises();
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ npc: "w1" });
    expect(app.text()).toContain("Saved to use again.");
  });

  test("adds enemies and their leader in one submit, undone as one", async () => {
    const { app, router } = await asGm("/gm");
    await router.push("/enemies/add");
    await flushPromises();
    await app.get("input[name=npc-name]").setValue("Wight");
    await app.get("input[name=npc-count]").setValue(6);
    await app.get("input[name=npc-max]").setValue(3);
    await app.get("input[name=npc-leader]").setValue("Barrow lord");
    await app.get(".npc-add").trigger("submit");
    await flushPromises();
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    socket().receive({ type: "ack", id: commands()[1]?.id, events: ["e2"] });
    await flushPromises();
    expect(commands().map((m) => m.command)).toMatchObject([
      { label: "Wight", count: 6, pool: { id: "vigour", max: 3 } },
      { label: "Barrow lord", count: 1, pool: { id: "vigour", max: 3 } },
    ]);
    await button(app, "Undo").trigger("click");
    expect(commands().at(-1)?.command).toEqual({ type: "undo", event: "e2" });
  });

  test("reveals a prepared fact to one player in two taps", async () => {
    const { app } = await asGm("/gm");
    const view = gmView();
    view.facts = [{ id: "f9", text: "Prepared.", to: [] }];
    await arrive(view);
    await button(app, "Reveal to Osk Ferrow").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "fact.reveal", fact: "f9", to: ["seat-osk"] });
  });

  test("marks the player a fact is meant for and puts them first", async () => {
    const { app } = await asGm("/gm");
    const view = gmView();
    view.facts = [{ id: "f9", text: "Prepared.", to: [], meant: "osk" }];
    await arrive(view);
    expect(app.get(".facts-known li").text()).toContain("Meant for Osk Ferrow");
    const first = app.get(".reveal-to button");
    expect(first.text()).toContain("Osk Ferrow");
    expect(first.classes()).toContain("primary");
    expect(commands()).toEqual([]);
  });

  test("says who a prepared fact is meant for without revealing it", async () => {
    const { app } = await asGm("/gm");
    const view = gmView();
    view.facts = [{ id: "f9", text: "Prepared.", to: [] }];
    await arrive(view);
    await button(app, "Change this fact").trigger("click");
    await app.get("select[name=fact-meant]").setValue("wren");
    await app.get(".fact-change").trigger("submit");
    expect(commands().map((m) => m.command)).toEqual([{ type: "fact.meant", fact: "f9", character: "wren" }]);
  });

  test("takes a revealed fact back only after asking", async () => {
    const { app } = await asGm("/gm");
    await arrive({ ...gmView(), facts: [{ id: "f9", text: "Told too soon.", to: ["seat-osk"] }] });
    expect(app.get(".facts-known li").text()).not.toContain("Remove");
    await button(app, "Take back this fact").trigger("click");
    expect(app.get(".fact-confirm").text()).toContain("from Osk Ferrow? They may already have read it");
    await button(app, "Keep it").trigger("click");
    expect(commands()).toEqual([]);
    await button(app, "Take back this fact").trigger("click");
    await button(app, "Take it back").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "fact.withdraw", fact: "f9" });
  });

  test("rewords a fact that players already know", async () => {
    const { app } = await asGm("/gm");
    await arrive({ ...gmView(), facts: [{ id: "f9", text: "The tol is a lie.", to: ["seat-osk"] }] });
    await button(app, "Change this fact").trigger("click");
    await app.get("textarea[name=fact-change]").setValue("The toll is a lie.");
    await app.get(".fact-change").trigger("submit");
    expect(commands().map((m) => m.command)).toEqual([{ type: "fact.edit", fact: "f9", text: "The toll is a lie." }]);
  });

  test("gives the admin's phone the rule controls at a table without a GM, and nobody else", async () => {
    replies["GET /api/table/rules/daze"] = { body: rule("daze", "Daze") };
    replies["GET /api/admin/state"] = { body: { hasAdmin: true, signedIn: false } };
    const view = { ...playerView(), hasGm: false };
    const { app, router } = await open("/rules/daze");
    await arrive(view);
    expect(app.text()).not.toContain("Turn off");
    replies["GET /api/admin/state"] = { body: { hasAdmin: true, signedIn: true } };
    await router.push("/play");
    await router.push("/rules/daze");
    await flushPromises();
    expect(app.text()).toContain("Turn off");
    expect(app.text()).toContain("Edit this rule");
  });
});

describe("the copy a phone keeps of the table", () => {
  const keep = (view: SessionView, at: number) =>
    localStorage.setItem("hireling.cache", JSON.stringify({ at, view, lobby: lobby(), definition }));

  test("is not shown to a GM who has been away for half a day", async () => {
    keep(gmView(), Date.now() - 13 * 60 * 60 * 1000);
    const { app } = await open("/gm");
    await offline();
    expect(app.text()).toContain("too old to show");
    expect(app.text()).not.toContain("WREN-SECRET");
  });

  test("is shown to a player however old it is", async () => {
    keep(playerView(), Date.now() - 13 * 60 * 60 * 1000);
    const { app } = await open("/play");
    await offline();
    expect(app.text()).not.toContain("too old to show");
    expect(app.text()).not.toContain("No copy of this table");
  });
});

describe("choices", () => {
  const aims = (kept: boolean) => ({
    heading: "Aims",
    text: kept ? "Light the beacon." : "",
    choose: 1,
    choices: [
      { text: "Light the beacon.", kept },
      { text: "Find the keeper.", kept: false },
    ],
  });
  const withBlocks = (background: SessionView["characters"][number]["background"]) => {
    const view = playerView();
    Object.assign(view.characters[0] as SessionView["characters"][number], { background });
    return view;
  };

  test("have an entry on the sheet, marked while one is still to be made", async () => {
    // On a phone: with room, the sheet beside the pools has its own way to the choices.
    narrow();
    const { app, router } = await open("/play");
    await arrive(withBlocks([aims(false)]));
    const entry = app.get('a[href="/choices"]');
    expect(entry.text()).toContain("Choices");
    expect(entry.text()).toContain("1 still open");
    await arrive(withBlocks([aims(true)]));
    // Nothing left to pick: the way there is with the story.
    expect(app.find('.play-lines a[href="/choices"]').exists()).toBe(false);
    await app.get('.sheet-story a[href="/choices"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/choices");
  });

  test("have no entry on a sheet without options", async () => {
    const { app } = await open("/play");
    await arrive(withBlocks([{ heading: "Secrets", text: "Owes a token." }]));
    expect(app.find('a[href="/choices"]').exists()).toBe(false);
  });

  test("are picked on their own screen", async () => {
    const { app } = await open("/choices");
    await arrive(withBlocks([{ heading: "Secrets", text: "Owes a token." }, aims(false)]));
    await app.findAll(".choice-block input")[1]?.setValue(true);
    expect(commands()[0]?.command).toEqual({
      type: "character.background",
      character: "wren",
      sections: [
        { heading: "Secrets", text: "Owes a token." },
        { ...aims(false), choices: [{ text: "Light the beacon.", kept: false }, { text: "Find the keeper.", kept: true }] },
      ],
    });
    await arrive(withBlocks([aims(true)]));
    expect((app.findAll(".choice-block input")[0]?.element as HTMLInputElement).checked).toBe(true);
    expect(app.find(".picked").exists()).toBe(false);
  });

  test("are sent without the text of the options, which the server works out", async () => {
    const { app } = await open("/choices");
    await arrive(withBlocks([aims(true)]));
    await app.findAll(".choice-block input")[1]?.setValue(true);
    expect((commands()[0]?.command as { sections: { text: string }[] }).sections[0]?.text).toBe("");
  });

  test("are not in the story, which does not say the introduction twice", async () => {
    narrow();
    const view = withBlocks([
      { heading: "Before", text: "You have kept the lamp on the seventh stair since the flood." },
      { heading: "Secrets", text: "Owes a token." },
      aims(true),
    ]);
    Object.assign(view.characters[0] as SessionView["characters"][number], {
      intro: "The keeper\n\nYou have kept the lamp on the seventh stair since the flood.",
    });
    const { app } = await open("/play");
    await arrive(view);
    expect(app.find(".choice-block").exists()).toBe(false);
    const details = app.get(".sheet-story .details").text();
    expect(details).toContain("Owes a token.");
    expect(details).not.toContain("Before");
    expect(details).not.toContain("Aims");
  });

  test("of another character are read, not picked, by the GM", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    const view = gmView();
    Object.assign(view.characters[0] as SessionView["characters"][number], {
      background: [{ heading: "Aims", text: "Light the beacon.", choices: [{ text: "Light the beacon.", kept: true }] }],
    });
    await arrive(view);
    const card = app.get(".gm-character");
    expect(card.text()).toContain("Light the beacon.");
    expect(card.find(".choice-block").exists()).toBe(false);
  });
});

describe("goals", () => {
  /** What the sheet says of the goal opens what can be done with it. */
  const openGoal = async (app: VueWrapper) => {
    await app.get(".goal-line").trigger("click");
    await flushPromises();
  };
  /** A phone sends the next change once the one before is answered. */
  const answered = async () => {
    socket().receive({ type: "ack", id: commands().at(-1)?.id as string, events: ["e1"] });
    await flushPromises();
  };
  const vow = { label: "Vow", block: "Vows", pool: "spark", amount: 1, die: 6, field: "calling" };
  const vows = {
    heading: " vows ",
    text: "",
    choose: 1,
    most: 1,
    choices: [
      { text: "Light the beacon.", kept: false },
      { text: "Find the keeper.", kept: false },
    ],
  };
  const sheetOf = (over: Partial<SessionView["characters"][number]>, view = playerView()) => {
    Object.assign(view.characters[0] as SessionView["characters"][number], over);
    return view;
  };
  beforeEach(() => {
    replies["GET /api/table/definition"] = {
      body: { ...definition, goal: vow, goalTables: [{ id: "t", value: "lamp warden", rows: [{ roll: 2, text: "Keep watch." }] }] },
    };
  });

  test("are not shown where the system has no goal kind", async () => {
    replies["GET /api/table/definition"] = { body: definition };
    const { app } = await open("/play");
    await arrive(sheetOf({ origin: "entered" }));
    expect(app.find(".play-goal").exists()).toBe(false);
  });

  test("of a sheet of one's own are set by the number rolled or typed, until achieved", async () => {
    const { app } = await open("/play");
    await arrive(sheetOf({ origin: "entered" }));
    expect(app.get(".goal-line").text()).toContain("None for this session yet");
    await openGoal(app);
    expect(app.findAll(".goal-die button").map((b) => b.text())).toEqual(["2"]);
    expect(app.get(".goal-set").text()).toContain("Roll again");
    await button(app, "2").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "goal.set", character: "wren", roll: 2 });
    await answered();
    await arrive(sheetOf({ origin: "entered", goal: { text: "Keep watch.", source: "roll" } }));
    // Set: the panel closes, and the line says it.
    expect(app.find(".play-goal").exists()).toBe(false);
    expect(app.get(".goal-line").text()).toContain("Keep watch.");
    await openGoal(app);
    expect(app.find(".goal-die").exists()).toBe(false);
    await button(app, "Change your Vow").trigger("click");
    await app.get(".goal-set input").setValue("Mend the net.");
    await app.get(".goal-set form").trigger("submit");
    expect(commands()[1]?.command).toEqual({ type: "goal.set", character: "wren", text: "Mend the net." });
    await arrive(sheetOf({ origin: "entered", goal: { text: "Keep watch.", source: "roll", achieved: true } }));
    expect(app.get(".goal-line").text()).toContain("Achieved: Keep watch.");
    expect(app.find(".goal-set").exists()).toBe(false);
    expect(app.get(".play-goal").text()).toContain("next session");
    expect(app.find(".goal-actions").exists()).toBe(false);
  });

  test("on a die with too many rows to tap take only a number the table has", async () => {
    const rows = Array.from({ length: 21 }, (_, at) => ({ roll: at * 2 + 1, text: `Goal ${at}.` }));
    replies["GET /api/table/definition"] = {
      body: { ...definition, goal: { ...vow, die: 100 }, goalTables: [{ id: "t", value: "lamp warden", rows }] },
    };
    const { app } = await open("/play");
    await arrive(sheetOf({ origin: "entered" }));
    await openGoal(app);
    await app.get('input[type="number"]').setValue("2");
    await app.get(".goal-set form").trigger("submit");
    expect(commands()).toEqual([]);
    expect(app.get(".goal-set").text()).toContain("no row for 2");
    await app.get('input[type="number"]').setValue("3");
    await app.get(".goal-set form").trigger("submit");
    expect(commands()[0]?.command).toEqual({ type: "goal.set", character: "wren", roll: 3 });
  });

  test("keep the ticks of the sheet apart from this session's goal", async () => {
    const ticked = { ...vows, choices: [{ text: "Light the beacon.", kept: true }] };
    const { app } = await open("/play");
    await arrive(sheetOf({ origin: "entered", background: [ticked], goal: { text: "Keep watch.", source: "roll" } }));
    await openGoal(app);
    expect(app.get(".goal-sheet h3").text()).toBe("Ticked on your sheet");
    expect(app.get(".goal-sheet").text()).toContain("Light the beacon.");
    expect(app.get(".goal-sheet").text()).not.toContain("Keep watch.");
  });

  test("show a button only while it can apply", async () => {
    const names = (app: VueWrapper) => app.findAll(".goal-actions button").map((b) => b.text());
    const goal = { text: "Light the beacon.", source: "sheet" } as const;
    const view = (over: Partial<SessionView["characters"][number]>) => {
      const table = sheetOf({ origin: "imported", ...over });
      table.hasGm = false;
      return table;
    };
    const { app } = await open("/play");
    await arrive(view({ goal: { ...goal, achieved: true } }));
    await openGoal(app);
    await arrive(view({}));
    // A goal that goes closes the panel; with none to set, the line has nothing more.
    await openGoal(app);
    expect(app.find(".goal-actions").exists()).toBe(false);
    await arrive(view({ goal }));
    await openGoal(app);
    expect(names(app)).toEqual(["Achieved", "Allow a new one"]);
    await arrive(view({ goal: { ...goal, achieved: true } }));
    expect(names(app)).toEqual(["Allow a new one"]);
    await arrive(view({ goal, goalAllowed: true }));
    expect(names(app)).toEqual(["Achieved"]);
  });

  test.each([
    [true, "Picked until achieved. The GM can allow a change.", "Achieved. The GM can allow a new one."],
    [false, "Picked until achieved. You can allow a change on your sheet.", "Achieved. You can allow a new one on your sheet."],
  ])("say who can allow another pick, GM %s", async (hasGm, held, achieved) => {
    const goal = { text: "Light the beacon.", source: "sheet" } as const;
    const view = (over: object) => {
      const table = sheetOf({ origin: "imported", background: [vows], goal: { ...goal, ...over } });
      table.hasGm = hasGm;
      return table;
    };
    const { app } = await open("/choices");
    await arrive(view({}));
    expect(app.get(".goal-pick").text()).toContain(held);
    await arrive(view({ achieved: true }));
    expect(app.get(".goal-pick").text()).toContain(achieved);
  });

  test("are only typed where the card value has no table", async () => {
    const { app } = await open("/play");
    await arrive(sheetOf({ origin: "entered", fields: {} }));
    await openGoal(app);
    expect(app.find(".goal-die").exists()).toBe(false);
    expect(app.find(".goal-set input").exists()).toBe(true);
  });

  test("are achieved and allowed by the owner while nobody runs the game", async () => {
    const view = sheetOf({ origin: "imported", goal: { text: "Light the beacon.", source: "sheet" } });
    view.hasGm = false;
    const { app } = await open("/play");
    await arrive(view);
    await openGoal(app);
    await button(app, "Achieved").trigger("click");
    await answered();
    await button(app, "Allow a new one").trigger("click");
    expect(commands().map((c) => c.command)).toEqual([
      { type: "goal.achieve", character: "wren" },
      { type: "goal.allow", character: "wren" },
    ]);
    await offline();
    expect(button(app, "Achieved").attributes("disabled")).toBeDefined();
    expect(app.get(".play-goal").text()).toContain("needs a connection");
  });

  test("cannot be achieved while the sheet lacks the pool they pay", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    await arrive(sheetOf({ origin: "imported", goal: { text: "Light the beacon.", source: "sheet" }, pools: {} }, gmView()));
    expect(button(app, "Achieved").attributes("disabled")).toBeDefined();
    expect(app.get(".goal-actions").text()).toContain("has no maximum here yet");
  });

  test("of a pre-made are picked with a second tap, and achieved ones not again", async () => {
    const { app } = await open("/choices");
    await arrive(sheetOf({ origin: "imported", background: [vows], goalsAchieved: ["Find the keeper."] }));
    const radios = app.findAll(".goal-pick input");
    expect(radios[1]?.attributes("disabled")).toBeDefined();
    expect(app.get(".goal-pick").text()).toContain("Done");
    await radios[0]?.setValue(true);
    expect(commands()).toEqual([]);
    await button(app, "Pick it").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "goal.pick", character: "wren", text: "Light the beacon." });
    await arrive(sheetOf({ origin: "imported", background: [vows], goal: { text: "Light the beacon.", source: "sheet" } }));
    expect(app.findAll(".goal-pick input").every((i) => i.attributes("disabled") !== undefined)).toBe(true);
  });

  test("show the block's note, wait for a change on its way and let a refused pick go", async () => {
    const { app } = await open("/choices");
    await arrive(sheetOf({ origin: "imported", background: [{ ...vows, note: "Choose with care." }] }));
    expect(app.get(".goal-pick").text()).toContain("Choose with care.");
    await app.findAll(".goal-pick input")[0]?.setValue(true);
    await button(app, "Pick it").trigger("click");
    expect(app.findAll(".goal-pick input").every((i) => i.attributes("disabled") !== undefined)).toBe(true);
    socket().receive({ type: "refused", id: commands().at(-1)?.id as string, reason: "not-allowed" });
    await flushPromises();
    expect(app.findAll(".goal-pick input").some((i) => (i.element as HTMLInputElement).checked)).toBe(false);
    expect(app.find(".goal-confirm").exists()).toBe(false);
  });

  test("can be left as they are when changing them", async () => {
    const { app } = await open("/play");
    await arrive(sheetOf({ origin: "entered", goal: { text: "Keep watch.", source: "roll" } }));
    await openGoal(app);
    await button(app, "Change your Vow").trigger("click");
    await button(app, "Keep my Vow").trigger("click");
    expect(app.find(".goal-set").exists()).toBe(false);
  });

  test("send a pre-made with none picked from the line to the picking, and count it once", async () => {
    // On a phone: with room, the sheet beside the pools has its own way to the choices.
    narrow();
    const { app, router } = await open("/play");
    await arrive(sheetOf({ origin: "imported", background: [vows] }));
    expect(app.get(".goal-line").attributes("href")).toBe("/choices");
    expect(app.findAll('.play-lines a[href="/choices"]')).toHaveLength(1);
    await app.get(".goal-line").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/choices");
  });

  test("say on the line that a new one may be picked", async () => {
    const goal = { text: "Light the beacon.", source: "sheet" } as const;
    const { app } = await open("/play");
    await arrive(sheetOf({ origin: "imported", background: [vows], goal }));
    expect(app.get(".goal-line").text()).not.toContain("New one allowed");
    await arrive(sheetOf({ origin: "imported", background: [vows], goal, goalAllowed: true }));
    expect(app.get(".goal-line").text()).toContain("New one allowed. Light the beacon.");
    await arrive(sheetOf({ origin: "imported", background: [vows], goal: { ...goal, achieved: true }, goalAllowed: true }));
    expect(app.get(".goal-line").text()).toContain("New one allowed. Achieved: Light the beacon.");
    await openGoal(app);
    expect(app.get('.play-goal a[href="/choices"]').text()).toBe("Pick your Vow");
  });

  test("keep what is typed while the scene's places change", async () => {
    const zoned = (at: string[]) => {
      const view = sheetOf({ origin: "entered" });
      view.zones = [{ id: "z1", name: "Gate", characters: at }];
      return view;
    };
    const { app } = await open("/play");
    await arrive(zoned([]));
    await openGoal(app);
    await app.get(".goal-set input:not([type])").setValue("Mend the net.");
    await arrive(zoned(["wren"]));
    await arrive(sheetOf({ origin: "entered" }));
    expect((app.get(".goal-set input:not([type])").element as HTMLInputElement).value).toBe("Mend the net.");
  });

  test("offer no pick on the sheet once every option is achieved", async () => {
    const { app } = await open("/play");
    await arrive(sheetOf({ origin: "imported", background: [vows], goalsAchieved: ["Light the beacon.", "Find the keeper."] }));
    expect(app.text()).not.toContain("Pick your Vow");
  });

  test("keep a pre-made just taken on its choices until one is picked", async () => {
    const { router } = await open("/choices?first=1");
    await arrive(sheetOf({ origin: "imported", background: [{ ...vows, choose: 0 }] }));
    expect(router.currentRoute.value.path).toBe("/choices");
  });

  test("hidden from the GM are still the GM's to mark", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    await arrive(sheetOf({ origin: "imported", goalHidden: "set" }, gmView()));
    expect(app.get(".gm-goal").text()).toContain("keeps its words from the GM");
    await button(app, "Achieved").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "goal.achieve", character: "wren" });
  });

  test("are added to a sheet of one's own as blocks with options", async () => {
    const { app } = await open("/edit?step=card");
    await arrive(sheetOf({ origin: "entered" }));
    const form = app.get('[data-add="options"]');
    await form.get("input").setValue("Bonds");
    await form.get("textarea").setValue("x".repeat(1001));
    expect(app.get('[data-add="options"]').text()).toContain("1000 characters");
    await app.get('[data-add="options"] textarea').setValue("To the ferry.\n\nTo the lamp.");
    await form.trigger("submit");
    expect(commands()[0]?.command).toEqual({
      type: "character.background",
      character: "wren",
      sections: [
        {
          heading: "Bonds",
          text: "",
          choices: [
            { text: "To the ferry.", kept: false },
            { text: "To the lamp.", kept: false },
          ],
          choose: 1,
          most: 1,
        },
      ],
    });
  });
});

describe("the sheet's place", () => {
  const zoned = (at: string | null) => {
    const view = playerView();
    view.zones = [
      { id: "z1", name: "Gate", characters: at === "z1" ? ["wren"] : [] },
      { id: "z2", name: "Loft", characters: at === "z2" ? ["wren"] : [] },
    ];
    return view;
  };

  test("is one line that opens the picker, which closes once the place is set", async () => {
    const { app } = await open("/play");
    await arrive(zoned(null));
    expect(app.get(".place-line").text()).toContain("No place picked");
    expect(app.get(".place-line .play-line-label").text()).toBe("Place");
    expect(app.find(".zone-choice").exists()).toBe(false);
    await app.get(".place-line").trigger("click");
    await button(app, "Gate").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "character.place", character: "wren", zone: "z1" });
    await arrive(zoned("z1"));
    expect(app.find(".zone-choice").exists()).toBe(false);
    expect(app.get(".place-line").text()).toContain("Gate");
  });

  test("closes its picker when someone else sets the place or the places go", async () => {
    const { app } = await open("/play");
    await arrive(zoned(null));
    await app.get(".place-line").trigger("click");
    await arrive(zoned("z2"));
    expect(app.find(".zone-choice").exists()).toBe(false);
    await app.get(".place-line").trigger("click");
    await arrive(playerView());
    expect(app.find(".zone-choice").exists()).toBe(false);
  });
});

describe("what waits for the server", () => {
  test("keeps the notes on the journal when the connection comes back and the record is read again", async () => {
    replies["GET /api/table/journal"] = never;
    const { app } = await open("/journal");
    await arrive(playerView());
    await offline();
    expect(app.get(".journal-columns").isVisible()).toBe(true);
    window.dispatchEvent(new Event("online"));
    await arrive(playerView());
    expect(app.get(".journal-columns").isVisible()).toBe(true);
    expect(app.text()).not.toContain("Loading the journal.");
  });

  test("shows the start screen after two seconds without an answer", async () => {
    vi.useFakeTimers();
    try {
      replies["GET /api/table"] = never;
      replies["GET /api/table/campaigns"] = never;
      replies["GET /api/systems"] = never;
      localStorage.setItem("hireling.campaigns", JSON.stringify([{ id: "c1", name: "The causeway", seat: "player" }]));
      const { app } = await open("/");
      expect(app.get(".screen-main").isVisible()).toBe(false);
      await vi.advanceTimersByTimeAsync(2000);
      await flushPromises();
      expect(app.get(".screen-main").isVisible()).toBe(true);
      expect(app.text()).toContain("The causeway");
      expect(app.find('a[href="/join"]').exists()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the GM table's tabs", () => {
  const table = async (path = "/gm", view = gmView(), at = lobby({ manages: true, mine: "seat-gm" })) => {
    replies["GET /api/table"] = { body: at };
    const opened = await open(path);
    await arrive(view);
    return opened;
  };
  const tab = (app: VueWrapper, name: string) => app.get(`#tab-${name.toLowerCase()}`);
  const selected = (app: VueWrapper) => app.get('[role="tab"][aria-selected="true"]').text();
  const shown = (app: VueWrapper, id: string) =>
    (app.get(`[role="tabpanel"][aria-labelledby="tab-${id}"]`).element as HTMLElement).style.display !== "none";

  test("start on the enemies and follow the arrow keys", async () => {
    const { app } = await table();
    expect(app.findAll('[role="tab"]').map((t) => t.text())).toEqual(["Enemies", "Characters", "Tools"]);
    expect(selected(app)).toBe("Enemies");
    expect(shown(app, "enemies")).toBe(true);
    expect(shown(app, "tools")).toBe(false);
    expect(tab(app, "Tools").attributes("tabindex")).toBe("-1");
    await tab(app, "Enemies").trigger("keydown", { key: "ArrowLeft" });
    expect(selected(app)).toBe("Tools");
    expect(document.activeElement).toBe(tab(app, "Tools").element);
    await tab(app, "Tools").trigger("keydown", { key: "ArrowRight" });
    expect(selected(app)).toBe("Enemies");
    await tab(app, "Enemies").trigger("keydown", { key: "End" });
    expect(shown(app, "tools")).toBe(true);
    await tab(app, "Tools").trigger("keydown", { key: "Home" });
    expect(selected(app)).toBe("Enemies");
  });

  test("keep the tab, an open card and an open fold when the screen is left and returned to", async () => {
    narrow();
    const { app, router } = await table();
    await tab(app, "Characters").trigger("click");
    const card = () => app.get(".gm-character .gm-open");
    expect(card().attributes("aria-expanded")).toBe("false");
    await card().trigger("click");
    await router.push("/party");
    await flushPromises();
    await router.push("/gm");
    await flushPromises();
    expect(selected(app)).toBe("Characters");
    expect(card().attributes("aria-expanded")).toBe("true");
  });

  test("keep the scene and both primary actions outside the panels", async () => {
    const { app } = await table();
    for (const action of [button(app, "Declare a test"), app.get('a[href="/enemies/add"]')]) {
      expect(action.element.closest('[role="tabpanel"]')).toBeNull();
    }
    expect(app.get("#scene").element.closest('[role="tabpanel"]')).toBeNull();
  });

  test("list every character as a card, those without a player last", async () => {
    const characters = lobby().characters.map((c) => (c.id === "wren" ? { ...c, heldBy: null } : c));
    const { app } = await table("/gm", gmView(), lobby({ manages: true, mine: "seat-gm", characters }));
    const cards = app.findAll(".gm-character").map((card) => card.text());
    expect(cards).toHaveLength(2);
    expect(cards[0]).toContain("Played by Mira");
    expect(cards[1]).toContain("Wren Aldous");
    expect(cards[1]).toContain("No player yet");
  });

  test("keep Reveal folded", async () => {
    const { app } = await table();
    expect(app.get<HTMLDetailsElement>('section[aria-labelledby="reveal"] details').element.open).toBe(false);
  });

  test("open the tab and the fold a link points into", async () => {
    const { app } = await table("/gm#reveal");
    expect(selected(app)).toBe("Tools");
    expect(app.get<HTMLDetailsElement>('section[aria-labelledby="reveal"] details').element.open).toBe(true);
  });
});

describe("the enemy rows", () => {
  const asGm = async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const opened = await open("/gm");
    await arrive(gmView());
    return opened;
  };

  test("are one line each on a phone, with marks, and open at a tap on the name", async () => {
    narrow();
    const { app } = await asGm();
    const row = app.get(".npc");
    expect(row.find(".npc-acts").exists()).toBe(false);
    expect(row.find(".track").exists()).toBe(false);
    const name = row.get("button.npc-expand");
    // Said to a screen reader as well as drawn.
    expect(name.text()).toContain("Wight 1, hidden from players, down");
    expect(app.get(".npc:nth-child(2) .npc-expand").text()).toContain("1 condition");
    expect(row.findAll(".npc-steps button")).toHaveLength(2);
    expect(name.attributes("aria-expanded")).toBe("false");
    await name.trigger("click");
    expect(name.attributes("aria-expanded")).toBe("true");
    expect(row.find(".npc-acts").exists()).toBe(true);
    expect(row.text()).toContain("Stand up");
    await name.trigger("click");
    expect(row.find(".npc-acts").exists()).toBe(false);
  });

  test("say in words whether players see an enemy, and what a press does", async () => {
    const { app } = await asGm();
    await openRow(app, "Toll keeper");
    expect(button(app, "Players see it: Toll keeper. Hide it").text()).toBe("Players see it");
    await openRow(app, "Wight 2");
    const hidden = button(app, "Hidden from players: Wight 2. Show it");
    expect(hidden.text()).toBe("Hidden");
    await hidden.trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "npc.list", npc: "w2", listed: true });
  });

  test("are all selected by one press, and none by the next", async () => {
    const { app } = await asGm();
    await app.get(".select-all").trigger("click");
    const boxes = app.findAll<HTMLInputElement>(".npc .pick input");
    expect(boxes.every((box) => box.element.checked)).toBe(true);
    await app.get(".select-all").trigger("click");
    expect(boxes.some((box) => box.element.checked)).toBe(false);
  });

  test("name their checkbox as selecting the enemy", async () => {
    const { app } = await asGm();
    expect(app.findAll(".npc .pick").map((pick) => pick.text())).toContain("Select Wight 2");
  });

  test("say what a count counts, and mark the row that just changed", async () => {
    const { app } = await asGm();
    const row = () => app.findAll(".npc").find((npc) => npc.text().includes("Wight 2"));
    await openRow(app, "Wight 2");
    expect(row()?.find(".value-word").text()).toBe("lost");
    // Also where an enemy has one tracker only: a number alone does not say of what.
    expect(row()?.find(".npc-pool-name").text()).toBe("Vigour");
    expect(app.find(".npc.changed").exists()).toBe(false);
    await button(app, "Hurt: Vigour by one for Wight 2").trigger("click");
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await flushPromises();
    expect(app.findAll(".npc.changed").map((npc) => npc.find(".npc-name").text())).toEqual(["Wight 2"]);
  });
});

describe("open tests on the GM table", () => {
  const declared = (id: string, character: string, test: string, outcome?: "passed"): SessionView["tests"][number] => ({
    id,
    character,
    test,
    mine: false,
    ...(outcome ? { outcome } : {}),
  });

  test("are grouped by test, and one group is skipped as one change", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    await arrive({
      ...gmView(),
      tests: [
        declared("t1", "wren", "saving-throw"),
        declared("t2", "osk", "saving-throw"),
        declared("t3", "wren", "skill-test"),
        declared("t4", "osk", "skill-test", "passed"),
      ],
    });
    const groups = app.findAll(".test-group");
    expect(groups.map((group) => group.get("h3").text())).toEqual(["Skill Test", "Saving Throw"]);
    expect(groups[1]?.findAll(".declared-head").map((row) => row.text())).toEqual(["Osk Ferrow", "Wren Aldous"]);
    expect(groups[0]?.findAll("button").map((b) => b.text())).not.toContain("Skip all");
    await button(app, "Skip all: Saving Throw").trigger("click");
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await flushPromises();
    expect(commands().map((m) => m.command)).toEqual([
      { type: "test.outcome", declared: "t2", outcome: "skipped" },
      { type: "test.outcome", declared: "t1", outcome: "skipped" },
    ]);
  });

  test("are counted on the Tools tab while they are open", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    await arrive({ ...gmView(), tests: [declared("t1", "wren", "saving-throw"), declared("t2", "osk", "skill-test", "passed")] });
    expect(app.get("#tab-tools").text()).toContain("1 open test");
    await arrive({ ...gmView(), tests: [declared("t2", "osk", "skill-test", "passed")] });
    expect(app.get("#tab-tools").text()).toBe("Tools");
  });
});

describe("wording", () => {
  const asGm = async (path: string) => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    replies["GET /api/table/adventure"] = {
      body: {
        scenes: [
          { title: "The toll house", page: 3, text: "", npcs: [], tests: [], facts: [] },
          { title: "", page: 9, text: "", npcs: [], tests: [], facts: [] },
        ],
      },
    };
    const opened = await open(path);
    await arrive(gmView());
    return opened;
  };

  test("says which adventure scenes are not used yet, and numbers an untitled one once", async () => {
    const { app } = await asGm("/adventure");
    expect(app.text()).toContain("Not used yet, page 3");
    expect(app.text()).not.toContain("Not set up");
    expect(app.text().match(/[Pp]age 9/g)).toHaveLength(1);
  });

  test("does not repeat the page of an untitled scene on its own screen", async () => {
    const { app } = await asGm("/adventure/1");
    expect(app.get("h1").text()).toBe("Page 9");
    expect(app.get(".screen-sub").text()).not.toContain("9");
  });

  test("calls the saved names by that name", async () => {
    replies["GET /api/table/assets?saved=1"] = { body: [] };
    const { app } = await asGm("/saved");
    expect(app.get("h1").text()).toBe("Saved names");
  });

  test("says what the condition button adds", async () => {
    const { app } = await asGm("/gm");
    const add = app.get(".gm-character .chip.add");
    expect(add.text().replace(/\s+/g, " ")).toBe("Add condition to Wren Aldous");
    expect(add.find(".sr").text()).toBe("to Wren Aldous");
  });
});

describe("the enemy editor", () => {
  const editing = async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    await arrive(gmView());
    await openRow(app, "Wight 2");
    await button(app, "Edit Wight 2").trigger("click");
    return app;
  };

  test("saves the name and the maximum with one button, as one change", async () => {
    const app = await editing();
    expect(app.findAll(".npc-edit button").map((b) => b.text())).not.toContain("Rename");
    await app.get("input[name=npc-rename]").setValue("Warden");
    await app.get("input[name=npc-pool-max]").setValue(5);
    await app.get(".npc-edit-form").trigger("submit");
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await flushPromises();
    expect(commands().map((m) => m.command)).toEqual([
      { type: "npc.rename", npc: "w2", label: "Warden" },
      { type: "npc.pool", npc: "w2", pool: "vigour", max: 5 },
    ]);
  });

  test("puts what is wrong at the field it is wrong in, and sends nothing", async () => {
    const app = await editing();
    const name = app.get("input[name=npc-rename]");
    const max = app.get("input[name=npc-pool-max]");
    await name.setValue(" ");
    await max.setValue("");
    await app.get(".npc-edit-form").trigger("submit");
    for (const [field, text] of [
      [name, "Give it a name."],
      [max, "A maximum is 1 to 999."],
    ] as const) {
      expect(field.attributes("aria-invalid")).toBe("true");
      const problem = app.get(`#${field.attributes("aria-describedby")}`);
      expect(problem.text()).toBe(text);
      expect(problem.classes()).toContain("field-problem");
    }
    expect(commands()).toEqual([]);
  });
});

describe("field errors", () => {
  const problemOf = (app: VueWrapper, selector: string) => {
    const field = app.get(selector);
    expect(field.attributes("aria-invalid")).toBe("true");
    // A field with a hint is described by its problem first.
    const problem = app.get(`#${field.attributes("aria-describedby")?.split(" ")[0]}`);
    expect(problem.classes()).toContain("field-problem");
    return problem.text();
  };

  test("in the settings are at the PIN field that is wrong", async () => {
    const { app } = await open("/settings");
    await arrive(playerView());
    await app.get("input[name=pin-new]").setValue("123");
    await app.get("form").trigger("submit");
    expect(problemOf(app, "input[name=pin-new]")).toBe("Use at least 6 characters.");
    await app.get("input[name=pin-new]").setValue("123456");
    await app.get("input[name=pin-again]").setValue("654321");
    await app.get("form").trigger("submit");
    expect(problemOf(app, "input[name=pin-again]")).toBe("The two PINs do not match.");
    expect(app.get("input[name=pin-new]").attributes("aria-invalid")).toBeUndefined();
  });

  test("on the enemy form are at their fields", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/enemies/add");
    await arrive(gmView());
    await app.get("input[name=npc-count]").setValue(99);
    await app.get("input[name=npc-max]").setValue(5000);
    await app.get(".npc-add").trigger("submit");
    expect(problemOf(app, "input[name=npc-name]")).toBe("Give it a name.");
    expect(problemOf(app, "input[name=npc-count]")).toBe("Add 1 to 50 at a time.");
    expect(problemOf(app, "input[name=npc-max]")).toBe("A maximum is 1 to 999, or empty.");
    expect(commands()).toEqual([]);
  });

  test("on a saved name are at the name", async () => {
    replies["GET /api/table/assets?saved=true"] = { body: [] };
    const { app } = await open("/saved");
    await arrive(playerView());
    await app.get(".saved-new").trigger("submit");
    expect(problemOf(app, "input[name=saved-name]")).toBe("Give it a name.");
  });
});

describe("why a button cannot be pressed", () => {
  const gm = async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    await arrive(gmView());
    return app;
  };

  test("is written beside Hurt, which keeps its name", async () => {
    const { app } = await open("/party");
    await arrive(playerView());
    await offline();
    expect(button(app, "Hurt").element.disabled).toBe(true);
    expect(app.get(".dock").text()).toContain("Hurting needs a connection.");
  });

  test("is written in the damage panel while nobody is named", async () => {
    const { app } = await open("/party");
    await arrive(playerView());
    await button(app, "Hurt").trigger("click");
    expect(app.get(".damage-foot").text()).toContain("Pick or type who was hurt.");
  });

  test("is written beside the GM's Declare a test", async () => {
    const app = await gm();
    await offline();
    expect(app.get(".gm-actions").text()).toContain("Declaring a test needs a connection.");
  });

  test("is written under a character's conditions", async () => {
    const app = await gm();
    await offline();
    expect(app.get(".gm-character .chips").text()).toContain("Changing conditions needs a connection.");
  });

  test("is written on the sheet for conditions and tests together", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await offline();
    expect(app.get(".dock").text()).toContain("Tests and conditions need a connection.");
  });
});

describe("the saved names screen", () => {
  test("says that it is loading, and boxes the removal question", async () => {
    replies["GET /api/table/assets?saved=true"] = { body: [{ id: "a1", kind: "item", name: "Lamp", version: 1 }] };
    const { app } = await open("/saved");
    expect(app.text()).not.toContain("Loading the saved names.");
    const answer = fetch;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
      if (path.includes("/assets")) await held;
      return answer(path, init);
    });
    await arrive(playerView());
    expect(app.text()).toContain("Loading the saved names.");
    release();
    await flushPromises();
    expect(app.text()).not.toContain("Loading the saved names.");
    await button(app, "Delete Lamp").trigger("click");
    expect(app.get(".saved-list [role=group]").classes()).toContain("saved-confirm");
  });

  test("leads back to the journal when it was opened from there", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    replies["GET /api/table/assets?saved=true"] = { body: [] };
    const { app, router } = await open("/journal");
    await arrive(gmView());
    await link(app, "Saved names").trigger("click");
    await flushPromises();
    expect(app.get(".screen-head a").attributes("href")).toBe("/journal");
    await router.push("/gm");
    await router.push("/saved");
    await flushPromises();
    expect(app.get(".screen-head a").attributes("href")).toBe("/gm");
  });
});

describe("the party", () => {
  const nobodyElse = () =>
    lobby({
      characters: [
        { id: "wren", name: "Wren Aldous", fields: {}, heldBy: "Ana", pin: false, mine: true },
        { id: "osk", name: "Osk Ferrow", fields: {}, heldBy: null, pin: false },
      ],
    });
  const bare = () => ({
    ...playerView(),
    characters: playerView().characters.map((c) => (c.mine ? c : { ...c, pools: {} })),
  });

  test("gives a person who shares nothing one status", async () => {
    const { app } = await open("/party");
    await arrive(bare());
    const osk = app.findAll(".mates > li").slice(1).map((li) => li.text()).join(" ");
    expect(osk).toContain("Mira");
    expect(osk).toContain("Private");
    expect(osk).not.toContain("Shares nothing");
  });

  test("lists a character without a player after the others, as a card of its own", async () => {
    replies["GET /api/table"] = { body: nobodyElse() };
    const { app } = await open("/party");
    await arrive(bare());
    const cards = app.findAll(".mates > li");
    expect(cards).toHaveLength(2);
    expect(cards[1]?.classes()).toContain("free");
    expect(cards[1]?.text()).toContain("No player yet");
    expect(cards[1]?.text()).not.toContain("Private");
  });

  test("invites players on a cover over the whole screen", async () => {
    const { app } = await open("/party");
    await arrive(playerView());
    expect(app.find(".join-code").exists()).toBe(false);
    await button(app, "Invite players").trigger("click");
    expect(app.get(".invite-cover .join-code").text()).toContain("ABC234");
    await button(app, "Done").trigger("click");
    expect(app.find(".invite-cover").exists()).toBe(false);
  });
});

describe("the session screen", () => {
  test("tells a player how the session stands", async () => {
    const { app } = await open("/session");
    await arrive(playerView());
    expect(app.get(".session-state").text()).toBe("Session 1 is running. The GM pauses or ends it.");
  });

  test("has the start of the next session in the dock once this one ended", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app, router } = await open("/session");
    await arrive({ ...gmView(), session: { number: 2, status: "ended" } });
    expect(app.find(".session-state").exists()).toBe(false);
    expect(app.findAll(".choice").map((c) => c.text()).join()).not.toContain("Start session");
    await app.get(".dock .btn.primary").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/session/start");
  });
});

describe("field hints", () => {
  test("describe their field and are no part of its name", async () => {
    const { app } = await open("/scenes/new");
    await arrive({ ...playerView(), hasGm: false });
    const notes = app.get("textarea[name=scene-notes]");
    const hint = app.get(`#${notes.attributes("aria-describedby")}`);
    expect(hint.text()).toBe("Everyone at the table sees these.");
    expect(hint.attributes("aria-hidden")).toBe("true");
  });
});

describe("what one tap and one key do", () => {
  const asGm = async (path = "/gm") => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const opened = await open(path);
    await arrive(gmView());
    return opened;
  };
  const press = async (key: string, more: KeyboardEventInit = {}) => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more }));
    await flushPromises();
  };
  const selected = (app: VueWrapper) => app.get('[role="tab"][aria-selected="true"]').text();

  test("Ctrl+Z takes back the last change on the sheet too", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Hurt: Vigour by one").trigger("click");
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e7"] });
    await arrive(playerView({ vigour: 3 }));
    await press("z", { ctrlKey: true });
    expect(commands()[1]?.command).toEqual({ type: "undo", event: "e7" });
  });

  test("an enemy's condition is removed by its cross alone", async () => {
    const { app } = await asGm();
    await openRow(app, "Wight 2");
    const chip = app.get(".npc:nth-of-type(2) .chip.linked");
    await chip.get(".chip-read").trigger("click");
    expect(commands()).toHaveLength(0);
    await chip.get(".chip-remove").trigger("click");
    expect(commands()[0]?.command).toEqual({
      type: "condition.remove",
      target: { kind: "npc", id: "w2" },
      instance: "c1",
    });
  });

  test("an enemy that is down says so and is stood up by name", async () => {
    const { app } = await asGm();
    expect(app.get(".npc .npc-state").text()).toBe("Down");
    await openRow(app, "Wight 1");
    await button(app, "Stand up: Wight 1").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "npc.down", npc: "w1", down: false });
  });

  test("marks a character whose player's phone is not connected", async () => {
    const { app } = await asGm();
    expect(app.find(".gm-away").exists()).toBe(false);
    await arrive({ ...gmView(), connected: [] });
    expect(app.get(".gm-character").text()).toContain("Not connected");
    const seats = gmView().characters.map((c) => c.seat).filter((seat): seat is string => seat !== null);
    await arrive({ ...gmView(), connected: seats });
    expect(app.find(".gm-away").exists()).toBe(false);
  });

  test("every card is shut at first, and one button opens and shuts them", async () => {
    const { app } = await asGm();
    const open_ = () => app.findAll(".gm-open").map((card) => card.attributes("aria-expanded"));
    expect(open_()).toEqual(["false", "false"]);
    await button(app, "Open all").trigger("click");
    expect(open_()).toEqual(["true", "true"]);
    await button(app, "Close all").trigger("click");
    expect(open_()).toEqual(["false", "false"]);
  });

  test("the scene's ways out wait behind one button", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    await arrive({ ...gmView(), scenes: [{ id: "s1", name: "The gate", current: true }] } as SessionView);
    expect(app.find('a[href="/scenes/new"]').exists()).toBe(false);
    await button(app, "Scene").trigger("click");
    expect(app.find('a[href="/scenes/new"]').exists()).toBe(true);
  });

  test("letters and digits work the table until they are switched off", async () => {
    const { app } = await asGm();
    await press("3");
    expect(selected(app)).toBe("Tools");
    await press("1");
    await press("d");
    expect(app.text()).toContain("Declare a test");
    expect(app.find(".over").exists()).toBe(true);
    const { device } = await import("../src/table/device.ts");
    await press("Escape");
    mounted?.unmount();
    device.keys = false;
    const again = await asGm();
    await press("3");
    expect(selected(again.app)).toBe("Enemies");
    device.keys = true;
  });

  test("the digits set the amount, not the tab, while an enemy is ticked", async () => {
    const { app } = await asGm();
    await app.findAll(".npc input[type=checkbox]")[1]?.setValue(true);
    await press("2");
    expect(selected(app)).toBe("Enemies");
  });

  const joined = () => lobby({ manages: true, mine: "seat-gm" });
  const invited = async () => {
    const opened = await asGm();
    await button(opened.app, "Invite players").trigger("click");
    await flushPromises();
    return opened;
  };

  test("the invitation stays when the first player joins", async () => {
    const empty = joined();
    empty.characters = empty.characters.map((c) => ({ ...c, heldBy: null }));
    replies["GET /api/table"] = { body: empty };
    const { app } = await open("/gm");
    await arrive(gmView());
    await button(app, "Invite players").trigger("click");
    await flushPromises();
    expect(app.find(".invite-cover").exists()).toBe(true);
    replies["GET /api/table"] = { body: joined() };
    socket().receive({ type: "view", revision: 2, view: { ...gmView(), revision: 2 } });
    await flushPromises();
    expect(app.get(".invite-cover .table-list").text()).toContain("Played by");
    await button(app, "Done").trigger("click");
    await flushPromises();
    expect(app.find(".invite-cover").exists()).toBe(false);
    expect(document.querySelector('[data-part="codes"] .btn.primary')).toBeNull();
  });

  test("Escape closes the big code first and the invitation after it", async () => {
    (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL("http://table.lan:8080/");
    const { app } = await invited();
    await button(app, "Show the code full screen").trigger("click");
    await flushPromises();
    expect(app.find(".join-code.big").exists()).toBe(true);
    await app.get(".join-code").trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app.find(".join-code.big").exists()).toBe(false);
    expect(app.find(".invite-cover").exists()).toBe(true);
    await app.get(".invite-cover").trigger("keydown", { key: "Escape" });
    await flushPromises();
    expect(app.find(".invite-cover").exists()).toBe(false);
  });

  test("single keys rest while the invitation covers the screen", async () => {
    const { app, router } = await invited();
    await press("3");
    await press("a");
    expect(selected(app)).toBe("Enemies");
    expect(router.currentRoute.value.path).toBe("/gm");
    await button(app, "Done").trigger("click");
    await press("3");
    expect(selected(app)).toBe("Tools");
  });

  test("single keys rest while the paused session covers the table", async () => {
    const { app, router } = await asGm();
    await arrive({ ...gmView(), session: { number: 1, status: "paused" } });
    await press("a");
    await press("3");
    expect(router.currentRoute.value.path).toBe("/gm");
    await arrive(gmView());
    expect(selected(app)).toBe("Enemies");
  });

  test("a new view leaves the tab the GM chose after following a link", async () => {
    const { app } = await asGm("/gm#reveal");
    expect(selected(app)).toBe("Tools");
    await press("1");
    await arrive(gmView());
    expect(selected(app)).toBe("Enemies");
  });

  test("a scene half written is still there after leaving", async () => {
    const { app, router } = await asGm("/scenes/new");
    await app.get("input[name=scene-name]").setValue("The gate");
    await router.push("/gm");
    await flushPromises();
    await router.push("/scenes/new");
    await flushPromises();
    expect(app.get<HTMLInputElement>("input[name=scene-name]").element.value).toBe("The gate");
  });

  test("an enemy half written is still there after leaving", async () => {
    const { app, router } = await asGm("/enemies/add");
    await app.get("input[name=npc-name]").setValue("Marsh hound");
    await app.get("input[name=npc-count]").setValue("3");
    await router.push("/gm");
    await flushPromises();
    await router.push("/enemies/add");
    await flushPromises();
    expect(app.get<HTMLInputElement>("input[name=npc-name]").element.value).toBe("Marsh hound");
    expect(app.get<HTMLInputElement>("input[name=npc-count]").element.value).toBe("3");
  });

  test("Help names the pools of the system with their marks", async () => {
    const { app } = await open("/help");
    await arrive(playerView());
    const named = app.findAll(".help-key b").map((name) => name.text());
    expect(named).toContain("Vigour");
    expect(app.text()).toContain("Only its cross removes it.");
  });

  test("Help explains the GM-only mark to the GM and the reminder slip to a player", async () => {
    const { app } = await open("/help");
    const named = () => app.findAll(".help-key b").map((name) => name.text());
    await arrive(playerView());
    expect(named()).toContain("Reminder");
    expect(named()).not.toContain("GM only");
    await arrive(gmView());
    expect(named()).toContain("GM only");
    expect(named()).not.toContain("Reminder");
  });

  test("Help covers tests and facts for the GM, and keys only where there is a keyboard", async () => {
    const { app } = await open("/help");
    await arrive(gmView());
    expect(app.text()).toContain("Declare a test: pick who takes it");
    expect(app.text()).toContain("tap Make a fact");
    expect(app.find("[data-part=keys]").exists()).toBe(true);
    mounted?.unmount();
    touchOnly();
    const { app: phone } = await open("/help");
    await arrive(gmView());
    expect(phone.find("[data-part=keys]").exists()).toBe(false);
  });

  test("Help describes each pool with the sheet's word for it", async () => {
    const { app } = await open("/help");
    await arrive(playerView());
    for (const pool of app.findAll(".help-key li").slice(0, 1)) expect(pool.text()).toMatch(/lost|taken|held|gained/);
  });

  test("Settings offers the keyboard switch only where there is a keyboard", async () => {
    touchOnly();
    const { app } = await open("/settings");
    await arrive(gmView());
    expect(app.text()).not.toContain("Keyboard shortcuts");
  });

  test("Help tells each role its own tasks", async () => {
    const { app } = await open("/help");
    await arrive(playerView());
    expect(app.text()).toContain("PIN and another phone");
    expect(app.text()).not.toContain("Another GM or another phone");
    await arrive(gmView());
    expect(app.text()).toContain("Another GM or another phone");
    expect(app.text()).not.toContain("PIN and another phone");
  });

  test("the browser title follows the heading once the table is known", async () => {
    await open("/help");
    await arrive(playerView());
    expect(document.title).toBe("Help | Hireling");
    const { app } = await open("/play");
    await arrive(playerView());
    expect(document.title).toBe(`${app.get("h1").text()} | Hireling`);
  });
});

describe("derived values", () => {
  const derived = [
    { id: "guard", label: "Guard", formula: { terms: [{ attribute: "nerve" }], plus: -1 } },
    { id: "pace", label: "Pace" },
    { id: "most-vigour", label: "Vigour", pool: "vigour", formula: { terms: [{ attribute: "nerve", factor: 2 }] } },
  ];
  const withValues = (stored?: Record<string, number>): SessionView => {
    const view = sheet();
    const wren = view.characters[0] as SessionView["characters"][number];
    wren.attributes = { nerve: 3 };
    if (stored) wren.derived = stored;
    return view;
  };
  beforeEach(() => {
    replies["GET /api/table/definition"] = { body: { ...definition, derived } };
  });

  test("shows what is written and calculates the rest", async () => {
    const { app } = await open("/play");
    await arrive(withValues({ pace: 6 }));
    const text = app.findAll(".sheet-stats").map((s) => s.text()).join();
    expect(text).toContain("2GuardCalculated");
    expect(text).toContain("6Pace");
    expect(text).not.toContain("Vigour");
  });

  test("types over a calculated value and goes back to it", async () => {
    const { app } = await open("/edit?step=attributes");
    await arrive(withValues());
    const field = () => app.get<HTMLInputElement>("[data-derived=guard] input");
    expect(field().element.value).toBe("2");
    await field().setValue(5);
    expect(commands()[0]?.command).toEqual({ type: "derived.set", character: "wren", id: "guard", value: 5 });
    socket().receive({ type: "ack", id: commands()[0]?.id, events: ["e1"] });
    await arrive(withValues({ guard: 5 }));
    expect(field().element.value).toBe("5");
    await button(app, "Use calculated (2) for Guard").trigger("click");
    expect(commands()[1]?.command).toEqual({ type: "derived.set", character: "wren", id: "guard", value: null });
  });

  test("takes off a written value that has no formula", async () => {
    const { app } = await open("/edit?step=attributes");
    await arrive(withValues({ pace: 6 }));
    await button(app, "Remove Pace").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "derived.set", character: "wren", id: "pace", value: null });
  });

  test("offers the calculated maximum of a pool", async () => {
    const { app } = await open("/edit?step=pools");
    await arrive(withValues());
    await button(app, "Use calculated (6) for Vigour").trigger("click");
    expect(commands()[0]?.command).toMatchObject({ type: "pool.max", pool: "vigour", max: 6 });
  });
});

describe("several campaigns on one phone", () => {
  const here = lobby().campaign.id;
  const remembered = [
    { id: here, name: "Causeway", active: true, seat: "player", character: "Wren" },
    { id: "other", name: "Ferry", active: false, seat: null },
  ];
  beforeEach(() => {
    replies["GET /api/systems"] = { body: [] };
    replies["GET /api/table/campaigns"] = { body: remembered };
  });

  test("lists them on the start page and switches, keeping what each has unsent", async () => {
    localStorage.setItem("hireling.unsent", "kept");
    const { app, router } = await open("/");
    // Kept from before campaigns were told apart: it is the one in use.
    expect(localStorage.getItem(`hireling.unsent:${here}`)).toBe("kept");
    expect(app.text()).toContain("You play Wren");
    replies["POST /api/table/campaigns/other/switch"] = {};
    replies["GET /api/table"] = { body: { ...lobby({ mine: null }), campaign: { id: "other", name: "Ferry", roomCode: "F" } } };
    await button(app, "Switch to Ferry").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/claim");
    expect(localStorage.getItem("hireling.campaign")).toBe("other");
    expect(localStorage.getItem(`hireling.unsent:${here}`)).toBe("kept");
  });

  test("removes one only after asking, and not without a connection", async () => {
    localStorage.setItem(`hireling.unsent:${here}`, JSON.stringify({ queue: [{}], failed: [] }));
    localStorage.setItem("hireling.campaign", here);
    const { app } = await open("/");
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await button(app, "Remove Causeway from this phone").trigger("click");
    expect(app.text()).toContain("Removing a campaign needs a connection.");
    online.mockRestore();
    await button(app, "Remove Causeway from this phone").trigger("click");
    expect(app.text()).toContain("1 unsent change is lost.");
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    replies[`DELETE /api/table/campaigns/${here}`] = {};
    replies["GET /api/table/campaigns"] = { body: remembered.slice(1) };
    replies["GET /api/table"] = { status: 401, body: { error: "Join with a room code first." } };
    await button(app, "Remove from this phone").trigger("click");
    await flushPromises();
    expect(app.text()).not.toContain("Causeway");
    expect(app.text()).toContain("Ferry");
    expect(app.text()).not.toContain("Continue");
    expect(localStorage.getItem(`hireling.unsent:${here}`)).toBeNull();
  });

  test("does not ask a phone that knows the name again, and offers to change it", async () => {
    localStorage.setItem("hireling.device", JSON.stringify({ playerName: "Ana" }));
    const { app } = await open("/join");
    expect(app.find('input[name="player"]').exists()).toBe(false);
    expect(app.text()).toContain("Your name: Ana");
    await button(app, "Change your name").trigger("click");
    expect(app.get<HTMLInputElement>('input[name="player"]').element.value).toBe("Ana");
  });

  test("leads a manager from the menu to the campaign and everyone back to the characters", async () => {
    replies["GET /api/table"] = { body: lobby({ manages: true }) };
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Menu").trigger("click");
    const links = app.findAll(".menu-list a").map((a) => [a.text(), a.attributes("href")]);
    expect(links).toContainEqual(["Switch character", "/claim"]);
    expect(links).toContainEqual(["Manage campaign", `/campaigns/${here}`]);
  });
});

describe("a seated GM of a campaign without a GM password", () => {
  test("can still open the table", async () => {
    const gm = lobby({ mine: "seat-gm", hasPassword: false });
    replies["GET /api/table"] = { body: { ...gm, characters: gm.characters.map((c) => ({ ...c, mine: false })) } };
    const { app } = await open("/claim?step=gm");
    expect(app.text()).toContain("no GM password yet");
    expect(app.get('.dock a[href="/gm"]').text()).toBe("Open the table");
  });
});

describe("an unreliable connection while changing campaigns", () => {
  const here = lobby().campaign.id;
  const remembered = [
    { id: here, name: "Causeway", active: true, seat: "player", character: "Wren" },
    { id: "other", name: "Ferry", active: false, seat: "player", character: "Tam" },
  ];
  beforeEach(() => {
    replies["GET /api/systems"] = { body: [] };
    replies["GET /api/table/campaigns"] = { body: remembered };
  });

  test("keeps unsent changes when the server switched but its answer was lost", async () => {
    const seat = playerView().me.seat;
    const item = { id: "q", action: "q", done: "Vigour", short: "Vigour +1", reason: "server" };
    const command = { type: "pool.change", target: { kind: "character", id: "wren" }, pool: "vigour", delta: 1 };
    const kept = JSON.stringify({ seat, queue: [], failed: [{ ...item, command }] });
    localStorage.setItem("hireling.campaign", here);
    localStorage.setItem(`hireling.cache:${here}`, JSON.stringify({ view: playerView(), lobby: lobby(), definition }));
    localStorage.setItem(`hireling.unsent:${here}`, kept);
    const { app, router } = await open("/");
    replies["POST /api/table/campaigns/other/switch"] = () => {
      replies["GET /api/table"] = { status: 401, body: { error: "Join with a room code first." } };
      throw new TypeError("lost");
    };
    await button(app, "Switch to Ferry").trigger("click");
    await flushPromises();
    await router.push("/play");
    await flushPromises();
    socket().onclose?.({ code: 4401 });
    await flushPromises();
    expect(localStorage.getItem(`hireling.unsent:${here}`)).toBe(kept);
    expect(router.currentRoute.value.path).toBe("/");
  });

  test("notes a switch and a removal in the list kept for later", async () => {
    const stored = () =>
      (JSON.parse(localStorage.getItem("hireling.campaigns") ?? "[]") as { id: string; active: boolean }[]).map(
        ({ id, active }) => [id, active],
      );
    await open("/");
    const [{ switchCampaign, removeCampaign }] = await Promise.all([import("../src/table/campaigns.ts")]);
    replies["POST /api/table/campaigns/other/switch"] = {};
    replies["GET /api/table"] = { body: { ...lobby(), campaign: { id: "other", name: "Ferry", roomCode: "F" } } };
    await switchCampaign("other");
    expect(stored()).toEqual([
      [here, false],
      ["other", true],
    ]);
    replies[`DELETE /api/table/campaigns/${here}`] = {};
    await removeCampaign(here);
    expect(stored()).toEqual([["other", true]]);
  });

  test("shows the campaigns last listed without a connection, and changes none", async () => {
    await open("/");
    mounted?.unmount();
    replies["GET /api/table/campaigns"] = () => {
      throw new TypeError("offline");
    };
    const { app } = await open("/");
    expect(app.text()).toContain("Ferry");
    await button(app, "Switch to Ferry").trigger("click");
    await flushPromises();
    expect(app.text()).toContain("Switching campaigns needs a connection.");
    await button(app, "Remove Ferry from this phone").trigger("click");
    await flushPromises();
    expect(app.text()).toContain("Removing a campaign needs a connection.");
    expect(calls.some((call) => call.method !== "GET")).toBe(false);
  });

  test("says how many unsent changes a lost seat took with it", async () => {
    localStorage.setItem("hireling.campaign", here);
    localStorage.setItem(`hireling.cache:${here}`, JSON.stringify({ view: playerView(), lobby: lobby(), definition }));
    localStorage.setItem(`hireling.unsent:${here}`, JSON.stringify({ seat: playerView().me.seat, queue: [{}, {}], failed: [] }));
    replies["POST /api/join"] = {};
    replies["GET /api/table"] = { body: lobby({ mine: null }) };
    const { app } = await open("/join?code=abc234");
    await app.get("input[name=player]").setValue("Ana");
    await app.get("#join-form").trigger("submit");
    await flushPromises();
    expect(app.text()).toContain("2 unsent changes were dropped");
  });

  test("keeps what is typed when the campaign stays the same", async () => {
    localStorage.setItem("hireling.campaign", here);
    replies["POST /api/join"] = {};
    await open("/");
    const [{ useDraft }, { joinCampaign }] = await Promise.all([
      import("../src/table/build/drafts.ts"),
      import("../src/table/campaigns.ts"),
    ]);
    const draft = useDraft("x");
    draft.value = "half a word";
    await joinCampaign("ABC234");
    expect(draft.value).toBe("half a word");
    replies["GET /api/table"] = { body: { ...lobby(), campaign: { id: "other", name: "Ferry", roomCode: "F" } } };
    await joinCampaign("F");
    expect(draft.value).toBe("");
  });

  test("starts even when the phone's storage is full", async () => {
    localStorage.setItem("hireling.cache", JSON.stringify({ lobby: lobby() }));
    const { adopt } = await import("../src/table/kept.ts");
    const full = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => adopt()).not.toThrow();
    full.mockRestore();
    expect(localStorage.getItem("hireling.cache")).not.toBeNull();
  });

  test("files a paused state looked past by campaign", async () => {
    const { peekKey } = await import("../src/table/running.ts");
    const session = { number: 1, status: "paused" as const };
    localStorage.setItem("hireling.campaign", here);
    const first = peekKey(session);
    localStorage.setItem("hireling.campaign", "other");
    expect(peekKey(session)).not.toBe(first);
  });
});

describe("a preview with nothing but hidden parts", () => {
  test("does not say that nothing is written", async () => {
    replies["GET /api/table"] = {
      body: lobby({ mine: null, characters: [{ id: "wren", name: "Wren Aldous", fields: {}, heldBy: null, pin: false }] }),
    };
    replies["GET /api/table/characters/wren/preview"] = {
      body: { id: "wren", name: "Wren Aldous", fields: {}, abilities: [], items: [], pools: {} },
    };
    const { app } = await open("/claim?step=preview&c=wren");
    expect(app.find(".preview").exists()).toBe(true);
    expect(app.text()).not.toContain("Nothing is written");
  });
});

describe("adding a sheet", () => {
  const known = {
    ...definition,
    presets: [{ id: "reed", label: "Reed Walker" }],
    derived: [{ id: "most-vigour", label: "Vigour", pool: "vigour", formula: { terms: [{ attribute: "nerve", factor: 2 }] } }],
  };
  /** A server that keeps what was saved, as the draft routes do. */
  function drafts(base = "/api/table/draft", start: Record<string, unknown> | null = null) {
    let kept = start;
    replies[`GET ${base}`] = () => (kept ? { body: kept } : { status: 404, body: { error: "not-found" } });
    replies[`PUT ${base}`] = () => {
      const sent = calls.at(-1)?.body as Record<string, unknown>;
      kept = { fields: {}, attributes: {}, abilities: [], items: [], background: [], pools: {}, ...kept, ...sent };
      return { body: kept };
    };
    replies[`DELETE ${base}`] = () => {
      kept = null;
      return {};
    };
  }
  const saved = () => calls.filter((c) => c.method === "PUT").map((c) => c.body as Record<string, unknown>);
  const field = (app: VueWrapper, label: string) => {
    const found = app.findAll("label").find((l) => l.text().startsWith(label));
    if (!found) throw new Error(`no field ${label}`);
    return found.get("input, textarea");
  };
  const type = async (app: VueWrapper, label: string, value: string) => {
    await field(app, label).setValue(value);
    await field(app, label).trigger("change");
    await flushPromises();
  };
  const press = async (app: VueWrapper, name: string | RegExp) => {
    await button(app, name).trigger("click");
    await flushPromises();
  };
  beforeEach(() => {
    replies["GET /api/table"] = { body: lobby({ mine: null }) };
    replies["GET /api/table/definition"] = { body: known };
  });

  test("starts at the first step and saves nothing before there is a name", async () => {
    drafts();
    const { app, router } = await open("/add");
    expect(router.currentRoute.value.fullPath).toBe("/add?step=about");
    expect(app.text()).toContain("Step 1 of 5");
    await type(app, "Calling", "Lamp Warden");
    await press(app, /^Next/);
    expect(app.text()).toContain("Give the character a name.");
    expect(saved()).toEqual([]);
    await type(app, "Name", "Pim");
    expect(saved()).toEqual([{ name: "Pim", fields: { calling: "Lamp Warden" } }]);
    await app.get("select[name=preset]").setValue("reed");
    await flushPromises();
    expect(saved()[1]).toEqual({ name: "Pim", preset: "reed" });
    await press(app, /^Next/);
    expect(router.currentRoute.value.fullPath).toBe("/add?step=numbers");
  });

  test("warns of a name already in the campaign and goes on all the same", async () => {
    drafts();
    const { app, router } = await open("/add");
    await type(app, "Name", "osk ferrow");
    expect(app.get(".name-note").text()).toContain("already called");
    await press(app, /^Next/);
    expect(router.currentRoute.value.query["step"]).toBe("numbers");
  });

  test("calculates a maximum from a typed attribute and keeps one typed over it", async () => {
    drafts("/api/table/draft", { name: "Pim", fields: {}, attributes: {}, abilities: [], items: [], background: [], pools: {} });
    const { app, router } = await open("/add?step=numbers");
    await type(app, "Nerve", "3");
    expect(saved().at(-1)).toMatchObject({ attributes: { nerve: 3 }, pools: { vigour: { max: 6 } } });
    await type(app, "Nerve", "4");
    expect(saved().at(-1)).toMatchObject({ pools: { vigour: { max: 8 } } });
    await router.push("/add?step=pools");
    await flushPromises();
    await type(app, "Vigour, maximum", "11");
    await router.push("/add?step=numbers");
    await flushPromises();
    await type(app, "Nerve", "5");
    expect(saved().at(-1)).toEqual({ name: "Pim", attributes: { nerve: 5 } });
  });

  test("offers to go on with a draft or to throw it away", async () => {
    drafts("/api/table/draft", { name: "Pim", fields: {}, attributes: {}, abilities: [], items: [], background: [], pools: {} });
    const { app, router } = await open("/add");
    expect(app.text()).toContain("You started adding Pim.");
    await press(app, "Discard and start over");
    expect(calls.filter((c) => c.method === "DELETE")).toEqual([]);
    await press(app, "Discard");
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
    expect(router.currentRoute.value.fullPath).toBe("/add?step=about");
    expect(field(app, "Name").element).toHaveProperty("value", "");
  });

  test("continues a draft at the step it was left on", async () => {
    drafts("/api/table/draft", { name: "Pim", fields: {}, attributes: {}, abilities: [], items: [], background: [], pools: {} });
    const { app, router } = await open("/add?step=pools");
    await router.push("/claim");
    await router.push("/add");
    await flushPromises();
    await press(app, "Continue");
    expect(router.currentRoute.value.fullPath).toBe("/add?step=pools");
  });

  test("is offered by name in the list of characters", async () => {
    drafts("/api/table/draft", { name: "Pim", fields: {}, attributes: {}, abilities: [], items: [], background: [], pools: {} });
    const { app } = await open("/claim");
    const card = app.get(".choice-card");
    expect(card.text()).toBe("Continue adding Pim");
    await card.get("input").setValue(true);
    expect(app.text()).not.toContain("Add my sheet");
    expect(button(app, "Continue adding Pim").exists()).toBe(true);
  });

  test("lists what is empty, asks before giving up a character and adds at Done", async () => {
    replies["GET /api/table"] = { body: lobby() };
    drafts("/api/table/draft", { name: "Pim", fields: {}, attributes: { nerve: 2 }, abilities: [], items: [], background: [], pools: {} });
    replies["POST /api/table/draft/done"] = { status: 201, body: { id: "pim" } };
    const { app, router } = await open("/add?step=check");
    const gaps = app.get(".gaps").text();
    for (const part of ["Portrait", "Calling", "Abilities", "Items", "Vigour", "Background"]) expect(gaps).toContain(part);
    expect(gaps).not.toContain("Nerve");
    expect(app.get(".gaps a").attributes("href")).toBe("/add?step=about");
    await app.get("input[name=player]").setValue("Ana");
    await press(app, "Done");
    expect(app.text()).toContain("This phone holds Wren Aldous and gives that character up.");
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
    await press(app, "Add this character here");
    expect(calls).toContainEqual({ method: "POST", path: "/api/table/draft/done", body: { playerName: "Ana" } });
    expect(router.currentRoute.value.fullPath).toBe("/choices?first=1");
  });

  test("keeps what was typed without a connection and adds only once it is saved", async () => {
    drafts("/api/table/draft", { name: "Pim", fields: {}, attributes: {}, abilities: [], items: [], background: [], pools: {} });
    replies["POST /api/table/draft/done"] = { status: 201, body: { id: "pim" } };
    const { app, router } = await open("/add?step=about");
    const put = replies["PUT /api/table/draft"] as () => Answer;
    delete replies["PUT /api/table/draft"];
    await type(app, "Calling", "Ferrier");
    expect(app.get(".add-state").text()).toContain("Adding needs a connection.");
    await router.push("/add?step=check");
    await flushPromises();
    await app.get("input[name=player]").setValue("Ana");
    await press(app, "Done");
    expect(app.text()).toContain("Not saved yet.");
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
    replies["PUT /api/table/draft"] = put;
    window.dispatchEvent(new Event("online"));
    await flushPromises();
    expect(saved().at(-1)).toEqual({ name: "Pim", fields: { calling: "Ferrier" } });
  });

  test("leaves a character added from the campaign page for a player to pick", async () => {
    const base = "/api/admin/campaigns/c1/draft";
    drafts(base);
    replies[`GET ${base}/definition`] = { body: known };
    replies["GET /api/admin/campaigns/c1"] = {
      body: {
        name: "Demo campaign",
        roomCode: "ABC234",
        systemId: "demo",
        system: "Demo system",
        version: 1,
        latest: 1,
        hasPassword: true,
        setting: { open: false, known: false, book: false },
        adventure: false,
        seats: [],
        characters: [],
      },
    };
    replies["GET /api/admin/campaigns/c1/documents"] = { body: [] };
    replies["GET /api/admin/campaigns/c1/adventure"] = { status: 404, body: { error: "Not found." } };
    replies[`POST ${base}/done`] = { status: 201, body: { id: "pim" } };
    const { app, router } = await open("/campaigns/c1/add");
    await type(app, "Name", "Pim");
    await router.push("/campaigns/c1/add?step=check");
    await flushPromises();
    expect(app.find("input[name=player]").exists()).toBe(false);
    await press(app, "Done");
    await vi.dynamicImportSettled();
    await flushPromises();
    expect(calls).toContainEqual({ method: "POST", path: `${base}/done`, body: {} });
    expect(router.currentRoute.value.path).toBe("/campaigns/c1");
    expect(app.text()).toContain("Pim is added. A player can pick it.");
  });

  const whole = { name: "Pim", fields: {}, attributes: {}, abilities: [], items: [], background: [], pools: {} };

  test("saves a new sheet after the draft is discarded", async () => {
    drafts("/api/table/draft", whole);
    const { app } = await open("/add");
    await press(app, "Discard and start over");
    await press(app, "Discard");
    await type(app, "Name", "Pam");
    expect(saved()).toEqual([{ name: "Pam" }]);
  });

  test("leaves for the list when a Done whose answer was lost had added the character", async () => {
    drafts("/api/table/draft", whole);
    let kept = true;
    const read = replies["GET /api/table/draft"] as () => Answer;
    replies["GET /api/table/draft"] = () => (kept ? read() : { status: 404, body: { error: "not-found" } });
    replies["POST /api/table/draft/done"] = () => {
      kept = false;
      const held = lobby({ mine: null });
      held.characters.push({ id: "pim", name: "Pim", fields: {}, heldBy: "Ana", pin: false, mine: true });
      replies["GET /api/table"] = { body: held };
      throw new TypeError("offline");
    };
    const { app, router } = await open("/add?step=check");
    await app.get("input[name=player]").setValue("Ana");
    await press(app, "Done");
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/choices?first=1");
  });

  test("keeps the steps a preset fills shut while the preset is not saved", async () => {
    drafts("/api/table/draft", whole);
    const { app, router } = await open("/add?step=about");
    delete replies["PUT /api/table/draft"];
    await app.get("select[name=preset]").setValue("reed");
    await flushPromises();
    await router.push("/add?step=numbers");
    await flushPromises();
    expect(app.get("fieldset.step-fields").attributes("disabled")).toBeDefined();
    expect(app.text()).toContain("Waiting for the ready-made values.");
  });

  test("warns of typed text not yet added, also after leaving the screen", async () => {
    drafts("/api/table/draft", whole);
    const { app, router } = await open("/add?step=abilities");
    await field(app, "New ability").setValue("Night Eyes");
    await router.push("/claim");
    await flushPromises();
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
  });

  test("says that the draft was discarded when Done finds it gone and nothing added", async () => {
    drafts("/api/table/draft", whole);
    const read = replies["GET /api/table/draft"] as () => Answer;
    let kept = true;
    replies["GET /api/table/draft"] = () => (kept ? read() : { status: 404, body: { error: "not-found" } });
    replies["POST /api/table/draft/done"] = () => {
      kept = false;
      return { status: 404, body: { error: "not-found" } };
    };
    const { app, router } = await open("/add?step=check");
    await app.get("input[name=player]").setValue("Ana");
    await press(app, "Done");
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/add?step=about");
    expect(app.text()).toContain("Pim was discarded elsewhere. Nothing was added.");
  });

  test("does not press Done for a campaign the phone has left in another tab", async () => {
    drafts("/api/table/draft", whole);
    const { app } = await open("/add?step=check");
    await app.get("input[name=player]").setValue("Ana");
    localStorage.setItem("hireling.campaign", "c2");
    await press(app, "Done");
    expect(app.text()).toContain("This phone is on another campaign now.");
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
  });
});

describe("a rule with many connections", () => {
  const many = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf"].map((title) => ({
    type: "reference",
    direction: "to",
    id: title.toLowerCase(),
    title,
  }));
  const shown = (app: VueWrapper) => app.findAll("[data-part=connected] .rule-title").map((title) => title.text());

  test("shows the six likeliest and keeps the rest folded below them", async () => {
    replies["GET /api/table/rules/daze"] = { body: rule("daze", "Daze", { connected: many }) };
    const { app } = await open("/rules/daze");
    await arrive(playerView());
    expect(app.get("[data-part=connected] h2").text()).toBe("See also");
    expect(app.findAll("[data-part=connected] > .rule-rows .rule-title").map((title) => title.text())).toEqual([
      "Alpha",
      "Bravo",
      "Charlie",
      "Delta",
      "Echo",
      "Foxtrot",
    ]);
    const more = app.get("[data-part=connected] details");
    expect(more.get("summary").text()).toBe("1 more");
    expect(more.findAll(".rule-title").map((title) => title.text())).toEqual(["Golf"]);
    expect(app.find("[data-part=connected] input").exists()).toBe(false);
  });

  test("shows six or fewer as they are", async () => {
    replies["GET /api/table/rules/daze"] = { body: rule("daze", "Daze", { connected: many.slice(0, 6) }) };
    const { app } = await open("/rules/daze");
    await arrive(playerView());
    expect(shown(app)).toHaveLength(6);
    expect(app.find("[data-part=connected] details").exists()).toBe(false);
  });
});

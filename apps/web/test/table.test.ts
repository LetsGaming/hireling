// @vitest-environment happy-dom
import type { Command, Lobby, SessionView } from "@hireling/shared";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createMemoryHistory } from "vue-router";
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
let mounted: VueWrapper | undefined;
let replies: Record<string, { status?: number; body?: unknown }>;

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  FakeSocket.all = [];
  calls = [];
  replies = {
    "GET /api/table": { body: lobby() },
    "GET /api/table/definition": { body: definition },
  };
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const reply = replies[`${method} ${path}`];
    if (!reply) throw new Error(`no reply for ${method} ${path}`);
    const status = reply.status ?? (reply.body === undefined ? 204 : 200);
    return new Response(status === 204 ? null : JSON.stringify(reply.body), { status });
  });
});
afterEach(async () => {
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
const button = (app: VueWrapper, name: string | RegExp) => {
  const found = app
    .findAll("button")
    .find((b) => (typeof name === "string" ? b.text() === name : name.test(b.text())));
  if (!found) throw new Error(`no button ${String(name)}`);
  return found;
};
async function offline() {
  socket().onclose?.({ code: 1006 });
  await flushPromises();
}

describe("the sheet", () => {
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
    socket().receive({ type: "ack", id: commands()[0]?.id, positions: [7] });
    await arrive(playerView({ vigour: 3 }));
    expect(app.get(".dock").text()).toContain("Vigour now 3 of 8 lost");
    expect(app.get(".pool.changed").text()).toContain("Vigour");
    await button(app, "Undo").trigger("click");
    expect(commands()[1]?.command).toEqual({ type: "undo", position: 7 });
  });

  test("locks party pools and conditions offline, and counts what waits", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await offline();
    expect(button(app, "Resolve dice: one more").element.disabled).toBe(true);
    expect(button(app, /^Add a condition/).element.disabled).toBe(true);
    expect(button(app, "Hurt: Vigour by one").element.disabled).toBe(false);
    await button(app, "Hurt: Vigour by one").trigger("click");
    expect(app.get(".dock").text()).toContain("Offline. 1 change waiting.");
    expect(app.get(".pool-value").text()).toContain("3/8");
  });

  test("shows a refused change with Retry and Discard", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Spark: one less").trigger("click");
    socket().receive({ type: "refused", id: commands()[0]?.id, reason: "out-of-bounds" });
    await flushPromises();
    expect(app.get(".dock").text()).toContain("Spark −1 not sent:");
    await button(app, "Discard").trigger("click");
    expect(app.find(".dock button").exists()).toBe(false);
  });

  test("adds a condition from the panel, which lies over the dock", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Add a condition").trigger("click");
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
    const mates = app.get(".mates").text();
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
    expect(commands()[0]?.command).toEqual({ type: "share.set", section: "pool:vigour", audience: ["seat-osk"] });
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
    replies["GET /api/table"] = { body: lobby({ owner: true, mine: "seat-gm" }) };
    const opened = await open("/gm");
    await arrive(gmView());
    return opened;
  };

  test("adds a group in one line", async () => {
    const { app } = await asGm();
    await app.get("input[name=npc-name]").setValue("Wight");
    await app.get("input[name=npc-count]").setValue(6);
    await app.get("input[name=npc-max]").setValue(3);
    await app.get(".npc-add").trigger("submit");
    expect(commands()[0]?.command).toEqual({
      type: "npc.add",
      label: "Wight",
      count: 6,
      listed: false,
      pool: { id: "vigour", max: 3 },
    });
  });

  test("logs damage on several, one command each, as one undo", async () => {
    const { app } = await asGm();
    for (const box of app.findAll(".npc input[type=checkbox]").slice(1)) await box.setValue(true);
    await button(app, /^Log 1 damage on 2/).trigger("click");
    socket().receive({ type: "ack", id: commands()[0]?.id, positions: [1] });
    socket().receive({ type: "ack", id: commands()[1]?.id, positions: [2] });
    await flushPromises();
    expect(commands().map((m) => m.command)).toMatchObject([
      { type: "damage.log", npc: "w2", pool: "vigour", amount: 1 },
      { type: "damage.log", npc: "keeper", pool: "vigour", amount: 1 },
    ]);
    await button(app, "Undo").trigger("click");
    expect(commands().at(-1)?.command).toEqual({ type: "undo", position: 2 });
  });

  test("suggests down for a full pool and leaves it to the GM", async () => {
    const { app } = await asGm();
    await button(app, /^Mark down\?/).trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "npc.down", npc: "keeper", down: true });
  });

  test("takes the damage keys from the roster while something is selected", async () => {
    const { app } = await asGm();
    const box = app.findAll(".npc input[type=checkbox]")[1];
    await box?.setValue(true);
    await box?.trigger("keydown", { key: "4" });
    expect(app.get(".hit").text()).toContain("Log 4 damage on 1");
    expect(app.get(".hit").text()).toContain("1 to 5 set the amount");
    await box?.trigger("keydown", { key: "Enter" });
    expect(commands()[0]?.command).toMatchObject({ type: "damage.log", npc: "w2", amount: 4 });
  });

  test("shows the sections that exist, who is on a phone, and a code to join by", async () => {
    const { app } = await asGm();
    expect(app.findAll(".sections a").map((a) => a.text())).toEqual(["Session", "Settings"]);
    expect(app.get(".table-list").text()).toContain("Wren Aldous");
    expect(app.find(".join-code svg").exists()).toBe(true);
    expect(app.get(".join-code").text()).toContain("ABC234");
  });

  test("opens the QR code at first and then leaves it to the GM", async () => {
    const empty = lobby({ owner: true, mine: "seat-gm", characters: [] });
    replies["GET /api/table"] = { body: empty };
    const { app } = await open("/gm");
    await arrive(gmView());
    const qr = () => app.get<HTMLDetailsElement>(".qr").element.open;
    expect(qr()).toBe(true);
    replies["GET /api/table"] = { body: lobby({ owner: true, mine: "seat-gm" }) };
    const claimed = gmView();
    (claimed.characters[0] as SessionView["characters"][number]).seat = "seat-new";
    await arrive(claimed);
    expect(app.get(".table-list").text()).toContain("On a phone");
    expect(qr()).toBe(true);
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
    socket().receive({ type: "ack", id: commands()[0]?.id, positions: [7] });
    await arrive({ ...playerView({ vigour: 3 }), facts: [{ id: "f", text: "The bell is hollow." }] });
    expect(button(app, "Read")).toBeDefined();
    expect(button(app, "Undo")).toBeDefined();
  });

  test("shows no connection state on a phone that holds no seat", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    socket().onclose?.({ code: 4401 });
    await flushPromises();
    expect(app.text()).toContain("This phone holds no character");
    expect(app.get("header").text()).not.toContain("Offline");
  });

  test.each([
    ["not-found", "Vigour +1 not sent: it is gone.", false],
    ["not-allowed", "Vigour +1 not sent: not allowed.", false],
    ["invalid", "Vigour +1 not sent: rejected.", false],
    ["failed", "Vigour +1 not sent: server error.", true],
  ])("names the cause of a refusal (%s) and offers Retry only if it can help", async (reason, message, retry) => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Hurt: Vigour by one").trigger("click");
    socket().receive({ type: "refused", id: commands()[0]?.id, reason });
    await flushPromises();
    expect(app.get(".dock").text()).toContain(message);
    expect(app.findAll(".dock button").map((b) => b.text())).toEqual(retry ? ["Retry", "Discard"] : ["Discard"]);
  });

  test("offers no Retry while the pool is still at its limit", async () => {
    const { app } = await open("/play");
    await arrive(playerView());
    await button(app, "Hurt: Vigour by one").trigger("click");
    socket().receive({ type: "refused", id: commands()[0]?.id, reason: "out-of-bounds" });
    await arrive(playerView({ vigour: 8 }));
    expect(app.get(".dock").text()).toContain("not sent: at its limit.");
    expect(app.findAll(".dock button").map((b) => b.text())).toEqual(["Discard"]);
    await arrive(playerView({ vigour: 6 }));
    expect(app.findAll(".dock button").map((b) => b.text())).toEqual(["Retry", "Discard"]);
  });

  test("removes a note only after a second step", async () => {
    const view = playerView();
    view.notes = [{ id: "n", text: "Mine.", author: "seat-wren", mine: true, audience: "owner" }];
    const { app } = await open("/journal");
    await arrive(view);
    await button(app, "Remove note").trigger("click");
    expect(commands()).toHaveLength(0);
    expect(app.text()).toContain("Remove this note?");
    await button(app, "Keep it").trigger("click");
    expect(app.text()).not.toContain("Remove this note?");
    await button(app, "Remove note").trigger("click");
    await button(app, "Remove").trigger("click");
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
    await button(app, "Log damage").trigger("click");
    await app.get(".over input[value=keeper]").trigger("change");
    await button(app, "3").trigger("click");
    await button(app, "Log 3 damage").trigger("click");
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
    await button(app, "Log damage").trigger("click");
    await app.get(".over input[name=other]").setValue("Bandit");
    await app.get(".over input[type=number]").setValue(7);
    await button(app, "Log 7 damage").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "damage.log", against: "Bandit", pool: "vigour", amount: 7 });
  });

  test("still takes a typed name when others are listed", async () => {
    const { app } = await open("/party");
    await arrive(withNpc());
    await button(app, "Log damage").trigger("click");
    expect(app.find(".over input[name=other]").exists()).toBe(false);
    await app.get(".over input[value='']").trigger("change");
    await app.get(".over input[name=other]").setValue("Bandit");
    await button(app, "Log 1 damage").trigger("click");
    expect(commands()[0]?.command).toEqual({ type: "damage.log", against: "Bandit", pool: "vigour", amount: 1 });
  });

  test("needs a connection", async () => {
    const { app } = await open("/party");
    await arrive(withNpc());
    await offline();
    expect(button(app, /^Log damage/).element.disabled).toBe(true);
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
    const { app } = await open("/play");
    const view = playerView();
    const wren = view.characters[0] as SessionView["characters"][number];
    wren.skills = { rowing: 4 };
    wren.portrait = "/api/table/portraits/p1";
    await arrive(view);
    expect(app.get(".details").text()).toContain("Rowing4");
    expect(app.get(".details img").attributes("src")).toBe("/api/table/portraits/p1");
  });

  test("never loads a picture from elsewhere", async () => {
    const { app } = await open("/play");
    const view = playerView();
    (view.characters[0] as SessionView["characters"][number]).portrait = "https://example.org/p.png";
    await arrive(view);
    expect(app.find("img").exists()).toBe(false);
  });

  test("lets the GM add and switch scenes, and warns what the first one leaves behind", async () => {
    replies["GET /api/table"] = { body: lobby({ owner: true, mine: "seat-gm" }) };
    const { app } = await open("/gm");
    await arrive(gmView());
    expect(app.get(".scenes").text()).toContain("3 entries here now belong to no scene");
    await app.get(".scenes input").setValue("Toll house");
    await app.get(".scenes form").trigger("submit");
    expect(commands()[0]?.command).toEqual({ type: "scene.add", name: "Toll house" });
    socket().receive({ type: "ack", id: commands()[0]?.id, positions: [1] });
    await arrive({ ...gmView(), scenes });
    expect(app.get(".scenes").text()).not.toContain("belong to no scene");
    await button(app, "Ferry").trigger("click");
    expect(commands()[1]?.command).toEqual({ type: "scene.open", scene: "s2" });
  });

  test("keeps scenes for the players only when there is no GM", async () => {
    const { app } = await open("/party");
    await arrive(playerView());
    expect(app.find(".scenes").exists()).toBe(false);
    await arrive({ ...playerView(), hasGm: false, scenes });
    await button(app, "Ferry").trigger("click");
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

  test("claims a free character", async () => {
    replies["GET /api/table"] = { body: free };
    replies["POST /api/table/claim"] = {};
    const { app, router } = await open("/claim");
    await app.get("input[name=player]").setValue("Ana");
    await app.get("input[type=radio]").trigger("change");
    await button(app, "Play Wren Aldous").trigger("click");
    await flushPromises();
    expect(calls).toContainEqual({
      method: "POST",
      path: "/api/table/claim",
      body: { playerName: "Ana", character: "wren" },
    });
    expect(router.currentRoute.value.path).toBe("/play");
  });

  test("asks before taking over, and never tries a guarded character without its PIN", async () => {
    replies["GET /api/table"] = { body: free };
    replies["POST /api/table/claim"] = {};
    const { app, router } = await open("/claim");
    await app.get("input[name=player]").setValue("Ana");
    await app.findAll("input[type=radio]")[1]?.trigger("change");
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

  test("creates a blank character with the maximums the system leaves to the sheet", async () => {
    replies["GET /api/table"] = { body: free };
    replies["POST /api/table/claim"] = {};
    const { app } = await open("/claim?step=new");
    const inputs = app.findAll("input");
    await inputs[0]?.setValue("Ana");
    await inputs[1]?.setValue("Pim");
    await inputs[2]?.setValue(8);
    await inputs[3]?.setValue(6);
    await inputs[4]?.setValue(2);
    await app.get("form").trigger("submit");
    await flushPromises();
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({
      playerName: "Ana",
      newCharacter: { name: "Pim", pools: { vigour: 8, daze: 6, spark: 2 } },
    });
  });
});

describe("starting a campaign", () => {
  test("shows the code to join by before the seats", async () => {
    replies["GET /api/systems"] = { body: [{ id: "demo", name: "Demo system" }] };
    replies["GET /api/admin/state"] = { body: { hasAdmin: true, signedIn: true } };
    replies["POST /api/campaigns"] = { status: 201, body: { id: "c", roomCode: "ABC234" } };
    const { app, router } = await open("/campaigns/new");
    await app.get("input").setValue("The causeway");
    await app.get("form").trigger("submit");
    await flushPromises();
    expect(app.get(".join-code").text()).toContain("ABC234");
    expect(app.find(".join-code svg").exists()).toBe(true);
    await button(app, "Choose your seat").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/claim");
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

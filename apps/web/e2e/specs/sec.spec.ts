// Isolation guarantees between identities. The API checks run against a server of their own, so that
// they can have an admin, a system with a setting chapter, and one client address per phone.
// Two claims at once have no check here: the in-memory database runs one transaction at a time.
import type { Command } from "@hireling/shared";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { expect, test } from "@playwright/test";
import { buildApp } from "../../../api/src/app.js";
import { createAdminAuth } from "../../../api/src/auth/admin.js";
import type { Importer } from "../../../api/src/imports/client.js";
import { createSystemStore } from "../../../api/src/systems/store.js";
import { testDb } from "../../../api/test/helpers.js";
import { type Actor, call, connect, MARKERS, newActor, PINS, seedTable, type Table } from "../seed/table.ts";

let app: Awaited<ReturnType<typeof buildApp>>;
let base: string;
let admin: Actor;
let a: Table;
let b: Table;

const NOBODY = "00000000-0000-4000-8000-000000000000";
const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

test.beforeAll(async () => {
  const db = await testDb();
  const definition = JSON.parse(readFileSync(new URL("../../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8"));
  await createSystemStore(db).save(definition);
  const sealed = structuredClone(definition);
  sealed.system = { ...sealed.system, id: "sealed", name: "Sealed" };
  sealed.abilities.push({
    id: "sealed-rite",
    label: "Sealed rite",
    setting: true,
    triggers: [
      { event: { test: "saving-throw", on: "declared" }, scope: { kind: "self" }, condition: null, type: "informational", text: "MARK-SETTING-TRIGGER" },
    ],
  });
  sealed.ruleEntries.push({ id: "sealed-chapter", title: "Sealed chapter", audience: "player", setting: true, summary: "Sealed.", edges: [] });
  await createSystemStore(db).save(sealed);
  app = await buildApp({
    db,
    secureCookies: false,
    trustedProxies: ["127.0.0.1"],
    imports: { importer: {} as Importer, dataDir: tmpdir() },
  });
  await app.listen({ host: "127.0.0.1", port: 0 });
  base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  admin = newActor();
  const code = await createAdminAuth(db).issueSetupCode();
  await call(base, admin, "POST", "/api/admin/setup", { code, password: "e2e admin password" });
  a = await seedTable(base, admin, { name: "A" });
  b = await seedTable(base, admin, { name: "B" });
});

test.afterAll(async () => {
  app.server.closeAllConnections();
  await app.close();
});

const status = async (who: Actor, method: string, path: string, body?: unknown) =>
  (await call(base, who, method, path, body)).status;
const json = async <T>(who: Actor, path: string) => (await (await call(base, who, "GET", path)).json()) as T;

async function joined(table: Table = a): Promise<Actor> {
  const actor = newActor();
  expect(await status(actor, "POST", "/api/join", { roomCode: table.roomCode })).toBe(204);
  return actor;
}

async function player(name: string, table: Table = a, extra: object = {}) {
  const actor = await joined(table);
  expect(
    await status(actor, "POST", "/api/table/claim", {
      playerName: name,
      newCharacter: { name, pools: { "hit-points": 8, "spell-slots": 2 } },
      ...extra,
    }),
  ).toBe(204);
  const lobby = await json<{ characters: { id: string; mine?: true }[] }>(actor, "/api/table");
  return { actor, id: lobby.characters.find((c) => c.mine)!.id };
}

/** `ack` or the reason of the refusal. */
const answer = (sent: Promise<void>) =>
  sent.then(
    () => "ack",
    (error: Error) => error.message.split("refused: ")[1] ?? error.message,
  );

test("admin routes answer only to the admin", async () => {
  const routes = [
    ["GET", "/api/admin/campaigns"],
    ["GET", `/api/admin/campaigns/${a.campaignId}`],
    ["DELETE", `/api/admin/campaigns/${a.campaignId}`],
    ["POST", `/api/admin/campaigns/${a.campaignId}/gm-code`],
    ["GET", "/api/admin/imports"],
    ["HEAD", "/api/admin/imports"],
    ["POST", "/api/admin/invites"],
    ["GET", `/api/admin/campaigns/${a.campaignId}/documents`],
  ] as const;
  for (const who of [newActor(), await joined(), a.wren, a.gm!, b.gm!]) {
    for (const [method, path] of routes) expect(await status(who, method, path), `${method} ${path}`).toBe(401);
  }
});

test("a player receives no hidden text or id, and hidden work sends nothing", async () => {
  const gm = await connect(base, a.gm!);
  const osk = await connect(base, a.osk);
  const wren = await connect(base, a.wren);
  const before = osk.received.length;
  await gm.send({ type: "npc.add", label: MARKERS.hiddenNpc, count: 3, listed: false });
  await gm.send({ type: "fact.add", text: MARKERS.factUnrevealed, to: [] });
  await settle();
  expect(osk.received.length).toBe(before);

  const secretIds = [
    ...gm.view().npcs.filter((n) => !n.listed).map((n) => n.id),
    ...gm.view().scenes.map((s) => s.id),
    ...gm.view().facts.map((f) => f.id),
  ];
  const rest = await Promise.all(
    ["/api/table", "/api/table/definition", "/api/table/journal", "/api/table/rules?q=MARK"].map(async (path) =>
      (await call(base, a.osk, "GET", path)).text(),
    ),
  );
  const all = osk.received.join("") + rest.join("");
  for (const id of secretIds) expect(all).not.toContain(id);
  for (const marker of [
    MARKERS.hiddenNpc,
    MARKERS.factUnrevealed,
    MARKERS.factForWren,
    MARKERS.sceneName,
    MARKERS.sceneNotes,
    MARKERS.wrenBackground,
    MARKERS.wrenNote,
  ]) {
    expect(all, marker).not.toContain(marker);
  }
  // The positive side, so that the checks above cannot pass on a fact that reaches nobody.
  expect(wren.received.join("")).toContain(MARKERS.factForWren);
  for (const socket of [gm, osk, wren]) socket.close();
});

test("another player and another campaign cannot change a sheet or the table", async () => {
  const gm = await connect(base, a.gm!);
  const other = await connect(base, a.osk);
  const foreign = await connect(base, b.gm!);
  const npc = gm.view().npcs.find((n) => !n.listed)!.id;
  const scene = gm.view().scenes.find((s) => s.current)!.id;
  const fact = gm.view().facts[0]!.id;
  const wren = a.characters.wren;
  const sheet = () => JSON.stringify(gm.view().characters.find((c) => c.id === wren));
  const before = sheet();
  for (const socket of [other, foreign]) {
    for (const command of [
      { type: "pool.change", target: { kind: "character", id: wren }, pool: "hit-points", delta: 1 },
      { type: "pool.change", target: { kind: "npc", id: npc }, pool: "hit-points", delta: 1 },
      { type: "character.name", character: wren, name: "Taken" },
      { type: "entry.add", character: wren, kind: "item", label: "x" },
      { type: "npc.remove", npc },
      { type: "scene.rename", scene, name: "x" },
      { type: "fact.reveal", fact, to: [NOBODY] },
    ] satisfies Command[]) {
      expect(["not-found", "not-allowed"], command.type).toContain(await answer(socket.send(command)));
    }
  }
  await settle();
  expect(sheet()).toBe(before);
  for (const socket of [gm, other, foreign]) socket.close();
});

test("the admin cookie does not widen a player's screens", async () => {
  const both: Actor = { ...a.osk, cookie: `${a.osk.cookie}; ${admin.cookie}` };
  const plain = await connect(base, a.osk);
  const widened = await connect(base, both);
  expect(widened.view()).toEqual(plain.view());
  for (const path of ["/api/table/definition", "/api/table/rules?q=", "/api/table/assets", "/api/table/journal"]) {
    expect(await json(both, path), path).toEqual(await json(a.osk, path));
  }
  expect(await status(both, "GET", "/api/table/adventure")).toBe(404);
  plain.close();
  widened.close();
});

test("ids of one campaign open nothing in another", async () => {
  const saved = (await (
    await call(base, a.gm!, "POST", "/api/table/assets", { kind: "item", name: "Ledger" })
  ).json()) as { id: string };
  expect(await status(b.gm!, "DELETE", `/api/table/assets/${saved.id}`)).toBe(404);
  expect(await status(a.osk, "DELETE", `/api/table/assets/${saved.id}`)).toBe(404);
  expect(await status(b.gm!, "POST", "/api/table/pin/reset", { character: a.characters.wren })).toBe(404);
  expect(await status(await joined(b), "POST", "/api/table/claim", { playerName: "x", character: a.characters.tamsin })).toBe(404);

  const form = new FormData();
  form.set("file", new Blob([Buffer.from("89504e470d0a1a0a", "hex")], { type: "image/png" }), "a.png");
  const upload = await fetch(`${base}/api/table/characters/${a.characters.wren}/portrait`, {
    method: "POST",
    headers: { cookie: a.wren.cookie, "x-forwarded-for": a.wren.address },
    body: form,
  });
  const { portrait } = (await upload.json()) as { portrait: string };
  expect(await status(a.osk, "GET", portrait)).toBe(200);
  expect(await status(b.gm!, "GET", portrait)).toBe(404);
  expect(await status(newActor(), "GET", portrait)).toBe(404);
});

test("a socket whose seat ended receives nothing more", async () => {
  const { actor, id } = await player("Leaver");
  const old = await connect(base, actor);
  const thief = await joined();
  expect(await status(thief, "POST", "/api/table/claim", { playerName: "t", character: id, takeOver: true })).toBe(204);
  await settle();
  const count = old.received.length;
  await expect(old.send({ type: "note.add", text: "late", audience: "owner" })).rejects.toThrow();
  const after = await connect(base, thief);
  await after.send({ type: "note.add", text: "MARK-AFTER", audience: "party" });
  await settle();
  expect(old.received.length).toBe(count);
  after.close();
});

test("a socket from another origin is refused", async () => {
  const url = `${base.replace("http", "ws")}/api/table/socket`;
  const socket = new WebSocket(url, { headers: { cookie: a.osk.cookie, origin: "http://evil.example" } } as unknown as string[]);
  const code = await new Promise<number>((resolve) => socket.addEventListener("close", (event) => resolve(event.code)));
  expect(code).toBe(4401);
});

test("joins are limited per address and a PIN locks after three wrong tries", async () => {
  const stranger = newActor();
  const joins: number[] = [];
  for (let i = 0; i < 11; i++) joins.push(await status(stranger, "POST", "/api/join", { roomCode: "ZZZZZZ" }));
  expect(joins.at(-1)).toBe(429);

  const { actor, id } = await player("Locked", a, { pin: PINS.wren });
  await call(base, actor, "POST", "/api/table/leave");
  const tries: number[] = [];
  for (const pin of ["000000", "000001", "000002", PINS.wren]) {
    tries.push(await status(await joined(), "POST", "/api/table/claim", { playerName: "x", character: id, pin }));
  }
  expect(tries).toEqual([403, 403, 403, 429]);
});

test("a handover code works once and the old GM device loses the seat", async () => {
  const table = await seedTable(base, admin, { name: "Handover" });
  const old = await connect(base, table.gm!);
  const { code } = (await (await call(base, table.gm!, "POST", "/api/table/gm/handover")).json()) as { code: string };
  expect(await status(await joined(b), "POST", "/api/table/claim", { playerName: "f", gm: true, code })).toBe(403);
  expect(await status(await joined(table), "POST", "/api/table/claim", { playerName: "n", gm: true, code })).toBe(204);
  expect(await status(await joined(table), "POST", "/api/table/claim", { playerName: "m", gm: true, code })).toBe(403);
  await expect(old.send({ type: "session.pause" })).rejects.toThrow();
  expect(await status(table.gm!, "POST", "/api/table/gm/handover")).toBe(403);
  expect(await status(table.gm!, "GET", "/api/table/adventure")).toBe(404);
});

test("a closed setting chapter's ability rules stay closed", async () => {
  const owner = newActor(admin.cookie);
  const created = (await (
    await call(base, owner, "POST", "/api/campaigns", { name: "Sealed", systemId: "sealed" })
  ).json()) as { id: string; roomCode: string };
  expect(await status(admin, "PUT", `/api/admin/campaigns/${created.id}/setting`, { open: false })).toBe(204);
  const { actor, id } = await player("Prober", { roomCode: created.roomCode } as Table);
  const socket = await connect(base, actor);
  expect(socket.received.join("")).not.toContain("MARK-SETTING-TRIGGER");
  const reply = await answer(socket.send({ type: "entry.add", character: id, kind: "ability", label: "guess", ref: "sealed-rite" }));
  await settle();
  const seen = socket.received.join("");
  socket.close();
  expect(reply).toBe("not-found");
  expect(seen).not.toContain("MARK-SETTING-TRIGGER");

  const setting = (open: boolean) => status(admin, "PUT", `/api/admin/campaigns/${created.id}/setting`, { open });
  expect(await setting(true)).toBe(204);
  const reader = await connect(base, actor);
  await answer(reader.send({ type: "entry.add", character: id, kind: "ability", label: "Rite", ref: "sealed-rite" }));
  await settle();
  expect(reader.received.join("")).toContain("MARK-SETTING-TRIGGER");
  expect(await setting(false)).toBe(204);
  await settle();
  expect(reader.received.at(-1)).not.toContain("MARK-SETTING-TRIGGER");
  // What tells an open phone to read the rules again.
  expect(reader.received.at(-1)).toContain('"revision":2');
  reader.close();
});

test("a player's positions do not count hidden work", async () => {
  test.fail(true, "ack and journal carry raw event log positions");
  const gm = await connect(base, a.gm!);
  const osk = await connect(base, a.osk);
  const positions = async () => {
    await osk.send({ type: "note.add", text: "p", audience: "owner" });
    const acks = osk.received.map((frame) => JSON.parse(frame) as { type: string; positions?: number[] }).filter((m) => m.type === "ack");
    return acks.at(-1)!.positions![0]!;
  };
  const first = await positions();
  await gm.send({ type: "npc.add", label: "unseen", count: 5, listed: false });
  const second = await positions();
  gm.close();
  osk.close();
  expect(second - first).toBe(1);
});

test("the largest background the schema allows can be saved", async () => {
  const { actor, id } = await player("Writer");
  const socket = await connect(base, actor);
  const sections = Array.from({ length: 5 }, (_, i) => ({ heading: `h${i}`, text: "x".repeat(4000) }));
  const closed = socket.send({ type: "character.background", character: id, sections });
  const reply = await Promise.race([answer(closed), new Promise<string>((resolve) => setTimeout(() => resolve("closed"), 2000))]);
  socket.close();
  expect(reply).toBe("ack");
});

test("a stand-in cannot lock the owner out with a PIN", async () => {
  test.fail(true, "the stand-in sets a first PIN in the settings");
  const { actor: owner, id } = await player("Absent");
  const standIn = await joined();
  await call(base, standIn, "POST", "/api/table/claim", { playerName: "s", character: id, takeOver: true });
  await call(base, standIn, "POST", "/api/table/pin", { pin: "111111" });
  expect(await status(owner, "POST", "/api/table/claim", { playerName: "o", character: id, takeOver: true })).toBe(204);
});

test("a stranger's wrong guesses do not stop the holder changing the PIN", async () => {
  test.fail(true, "one failure counter for everybody");
  const { actor, id } = await player("Holder", a, { pin: PINS.wren });
  for (const pin of ["000000", "000001", "000002"]) {
    await call(base, await joined(), "POST", "/api/table/claim", { playerName: "x", character: id, pin });
  }
  expect(await status(actor, "POST", "/api/table/pin", { current: PINS.wren, pin: "222222" })).toBe(204);
});

test("a NUL in a room code is refused as bad input", async () => {
  test.fail(true, "500 with the database's message");
  expect(await status(newActor(), "POST", "/api/join", { roomCode: "AB\u0000CD" })).toBe(400);
});

test("another origin cannot end a seat", async () => {
  test.fail(true, "REST writes do not check the Origin");
  const { actor } = await player("Victim");
  const reply = await fetch(`${base}/api/table/leave`, {
    method: "POST",
    headers: { cookie: actor.cookie, "x-forwarded-for": actor.address, origin: "http://evil.example", "content-type": "text/plain" },
    body: "x",
  });
  expect(reply.status).toBe(403);
});

test("a fact for an id that is no seat is refused", async () => {
  test.fail(true, "unknown readers are accepted and stored");
  const gm = await connect(base, a.gm!);
  const reply = await answer(gm.send({ type: "fact.add", text: "for nobody", to: [a.characters.wren] }));
  gm.close();
  expect(reply).toBe("not-found");
});

test("a name of spaces is refused", async () => {
  test.fail(true, "only the length is checked");
  expect(
    await status(await joined(), "POST", "/api/table/claim", { playerName: "   ", newCharacter: { name: "   ", pools: {} } }),
  ).toBe(400);
});

test("markup stays text, and leaving erases the phone's copy of the table", async ({ page, request }) => {
  const { invite } = (await (await request.get("/api/e2e/invite")).json()) as { invite: string };
  const created = (await (
    await page.request.post("/api/campaigns", { data: { name: "sec markup", systemId: "emberdeep", invite } })
  ).json()) as { roomCode: string };
  const markup = '<img src=x onerror="window.injected=1">';
  await page.request.post("/api/join", { data: { roomCode: created.roomCode } });
  await page.request.post("/api/table/claim", { data: { playerName: "p", newCharacter: { name: markup, pools: { "hit-points": 4 } } } });
  await page.goto("/play");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("onerror");
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("hireling.cache"))).not.toBeNull();
  await page.goto("/leave/free");
  await page.getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => ["hireling.cache", "hireling.unsent", "hireling.looked-up"].map((key) => localStorage.getItem(key)))).toEqual([
    null,
    null,
    null,
  ]);
});

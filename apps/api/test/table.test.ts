import type { AddressInfo } from "node:net";
import type { Command, SessionView } from "@hireling/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import WebSocket from "ws";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

let db: Db;
let app: FastifyInstance;
let port: number;
let adminCookie: string;
const open: WebSocket[] = [];

beforeEach(async () => {
  db = await testDb();
  app = await buildApp({ db });
  await createSystemStore(db).save(definition);
  const auth = createAdminAuth(db);
  adminCookie = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
  await app.listen({ port: 0, host: "127.0.0.1" });
  port = (app.server.address() as AddressInfo).port;
});
afterEach(async () => {
  for (const socket of open.splice(0)) socket.terminate();
  await app.close();
});

const post = (url: string, payload: object, cookie = "") =>
  app.inject({ method: "POST", url, payload, headers: { cookie } });
const tableCookie = (response: { cookies: { name: string; value: string }[] }) =>
  `hireling_table=${response.cookies.find((c) => c.name === "hireling_table")?.value}`;

async function campaign() {
  const created = await post("/api/campaigns", { name: "Demo", systemId: "emberdeep" }, adminCookie);
  return { id: created.json().id as string, owner: tableCookie(created), roomCode: created.json().roomCode as string };
}

async function join(roomCode: string) {
  return tableCookie(await post("/api/join", { roomCode: roomCode.toLowerCase() }));
}

const claim = (cookie: string, payload: object) => post("/api/table/claim", { playerName: "p", ...payload }, cookie);
const newCharacter = (name: string) => ({ newCharacter: { name, pools: { "hit-points": 8, "spell-slots": 2 } } });

/** A phone at the table: collects what the server sends it. */
async function phone(cookie: string, headers: Record<string, string> = {}) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/table/socket`, { headers: { cookie, ...headers } });
  open.push(socket);
  const messages: { type: string; view?: SessionView; revision?: number; id?: string; reason?: string; events?: string[] }[] = [];
  let closed: number | undefined;
  socket.on("message", (data) => messages.push(JSON.parse(String(data))));
  socket.on("close", (code) => (closed = code));
  const until = async <T>(find: () => T | undefined): Promise<T> => {
    for (let i = 0; i < 200; i++) {
      const found = find();
      if (found !== undefined) return found;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error("timed out");
  };
  await until(() => (messages.length > 0 || closed !== undefined ? true : undefined));
  return {
    messages,
    closedWith: () => closed,
    view: () => [...messages].reverse().find((m) => m.view)?.view as SessionView,
    until,
    raw: (text: string) => socket.send(text),
    async send(command: Command, id: string = crypto.randomUUID()) {
      const from = messages.length;
      socket.send(JSON.stringify({ type: "command", id, command }));
      return until(() => messages.slice(from).find((m) => m.id === id));
    },
  };
}

test("only the admin or the holder of a fresh invite starts a campaign", async () => {
  const input = { name: "Demo", systemId: "emberdeep" };
  expect((await post("/api/campaigns", input)).statusCode).toBe(403);
  const { invite } = (await post("/api/admin/invites", {}, adminCookie)).json();
  expect((await post("/api/campaigns", { ...input, invite })).statusCode).toBe(201);
  expect((await post("/api/campaigns", { ...input, invite })).statusCode).toBe(403);
});

test("a phone joins with the room code, names itself and picks", async () => {
  const { roomCode } = await campaign();
  expect((await post("/api/join", { roomCode: "NOSUCH" })).statusCode).toBe(404);
  const first = await join(roomCode);
  expect((await claim(first, newCharacter("Wren"))).statusCode).toBe(204);
  const second = await join(roomCode);
  const lobby = (await app.inject({ url: "/api/table", headers: { cookie: second } })).json();
  expect(lobby.characters).toEqual([
    { id: expect.any(String), name: "Wren", fields: {}, heldBy: "p", played: true, pin: false },
  ]);
  expect((await app.inject("/api/table")).statusCode).toBe(401);
});

test("a held character asks first, and a PIN guards it with a growing lock", async () => {
  const { roomCode } = await campaign();
  const first = await join(roomCode);
  await claim(first, { ...newCharacter("Wren"), pin: "123456" });
  const second = await join(roomCode);
  const lobby = (await app.inject({ url: "/api/table", headers: { cookie: second } })).json();
  const character = lobby.characters[0].id;
  expect((await claim(second, { character, pin: "000000" })).statusCode).toBe(403);
  expect((await claim(second, { character, pin: "123456" })).statusCode).toBe(409);
  expect((await claim(second, { character, pin: "123456", takeOver: true })).statusCode).toBe(204);
  const old = await phone(first);
  await old.until(() => old.closedWith());
  expect(old.closedWith()).toBe(4401);
  for (let i = 0; i < 4; i++) await claim(first, { character, pin: "000000" });
  expect((await claim(first, { character, pin: "123456" })).statusCode).toBe(429);
});

test("strangers who fail a PIN cannot lock its holder out", async () => {
  const { roomCode } = await campaign();
  const holder = await join(roomCode);
  await claim(holder, { ...newCharacter("Wren"), pin: "123456" });
  const character = (await app.inject({ url: "/api/table", headers: { cookie: holder } })).json().characters[0].id as string;
  const stranger = await join(roomCode);
  for (let i = 0; i < 4; i++) await claim(stranger, { character, pin: "000000" });
  expect((await claim(stranger, { character, pin: "123456" })).statusCode).toBe(429);
  expect((await post("/api/table/pin", { pin: "999999", current: "123456" }, holder)).statusCode).toBe(204);
});

test("only the creator can take the GM seat", async () => {
  const { owner, roomCode } = await campaign();
  expect((await claim(await join(roomCode), { gm: true })).statusCode).toBe(403);
  expect((await claim(owner, { gm: true })).statusCode).toBe(204);
});

test("each phone gets its own view, changes arrive, and hidden activity sends nothing", async () => {
  const { owner, roomCode } = await campaign();
  await claim(owner, { gm: true });
  const wrenCookie = await join(roomCode);
  await claim(wrenCookie, newCharacter("Wren"));
  const oskCookie = await join(roomCode);
  await claim(oskCookie, newCharacter("Osk"));
  const [gm, wren, osk] = [await phone(owner), await phone(wrenCookie), await phone(oskCookie)];
  const wrenId = wren.view().characters.find((c) => c.mine)?.id as string;
  expect(wren.view().characters.find((c) => !c.mine)?.pools).toEqual({});

  await gm.send({ type: "npc.add", label: "Wight", count: 1, pool: { id: "hit-points", max: 22 }, listed: false });
  await gm.send({ type: "pool.change", target: { kind: "shared" }, pool: "resolve-dice", delta: 1 });
  await wren.until(() => (wren.view().sharedPools["resolve-dice"]?.value === 1 ? true : undefined));
  const received = wren.messages.length;
  await gm.send({ type: "fact.add", text: "THE-SECRET", to: [] });
  await gm.send({ type: "npc.add", label: "Other", count: 3, listed: false });
  await new Promise((r) => setTimeout(r, 150));
  expect(wren.messages.length).toBe(received);

  const command = crypto.randomUUID();
  const hurt: Command = { type: "pool.change", target: { kind: "character", id: wrenId }, pool: "hit-points", delta: 2 };
  const first = await wren.send(hurt, command);
  expect((await wren.send(hurt, command)).events).toEqual(first.events);
  await wren.until(() => (wren.view().characters.find((c) => c.mine)?.pools["hit-points"]?.value === 2 ? true : undefined));
  expect(await osk.send(hurt)).toMatchObject({ type: "refused", reason: "not-allowed" });

  expect(await osk.send({ type: "undo", event: first.events?.[0] as string })).toMatchObject({ reason: "not-found" });
  expect((await wren.send({ type: "undo", event: first.events?.[0] as string })).type).toBe("ack");
  await wren.until(() => (wren.view().characters.find((c) => c.mine)?.pools["hit-points"]?.value === 0 ? true : undefined));
  expect(JSON.stringify(osk.messages)).not.toContain("THE-SECRET");
});

test("a session survives a server restart", async () => {
  const { owner } = await campaign();
  await claim(owner, { gm: true });
  const gm = await phone(owner);
  await gm.send({ type: "pool.change", target: { kind: "shared" }, pool: "resolve-dice", delta: 3 });
  await app.close();
  app = await buildApp({ db });
  await app.listen({ port: 0, host: "127.0.0.1" });
  port = (app.server.address() as AddressInfo).port;
  expect((await phone(owner)).view().sharedPools["resolve-dice"]).toEqual({ value: 3, max: 5 });
});

test("a socket from another site or without a seat is refused", async () => {
  const { owner } = await campaign();
  await claim(owner, { gm: true });
  const foreign = await phone(owner, { origin: "https://evil.example" });
  expect(await foreign.until(() => foreign.closedWith())).toBe(4401);
  const nobody = await phone("");
  expect(await nobody.until(() => nobody.closedWith())).toBe(4401);
});

test("no message can bring the server down", async () => {
  const { owner } = await campaign();
  await claim(owner, { gm: true });
  for (const hostile of ["null", "7", '"text"', "[]", "{", '{"type":"command"}']) {
    const gm = await phone(owner);
    gm.raw(hostile);
    expect(await gm.until(() => gm.closedWith()), hostile).toBe(4400);
  }
  expect((await app.inject("/api/health")).statusCode).toBe(200);
});

test("a phone that loses its seat is cut off, and receives nothing more", async () => {
  const { owner, roomCode } = await campaign();
  await claim(owner, { gm: true });
  const first = await join(roomCode);
  await claim(first, newCharacter("Wren"));
  const held = await phone(first);
  const character = held.view().characters[0]?.id as string;
  const second = await join(roomCode);
  await claim(second, { character, takeOver: true });
  expect(await held.until(() => held.closedWith())).toBe(4401);

  const leaving = await phone(second);
  await post("/api/table/leave", {}, second);
  expect(await leaving.until(() => leaving.closedWith())).toBe(4401);
});

test("a PIN is set by whoever holds the seat, never silently dropped", async () => {
  const { roomCode } = await campaign();
  const first = await join(roomCode);
  await claim(first, newCharacter("Wren"));
  const lobby = async (cookie: string) => (await app.inject({ url: "/api/table", headers: { cookie } })).json();
  const character = (await lobby(first)).characters[0].id as string;

  const second = await join(roomCode);
  expect((await claim(second, { character, pin: "123456", takeOver: true })).statusCode).toBe(400);
  expect((await post("/api/table/pin", { pin: "123456" }, second)).statusCode).toBe(403);
  expect((await post("/api/table/pin", { pin: "123456" }, first)).statusCode).toBe(204);
  expect((await lobby(second)).characters[0].pin).toBe(true);
  expect((await claim(second, { character, takeOver: true })).statusCode).toBe(403);
});

test("changing a PIN needs the old one, and the table's owner can reset it", async () => {
  const { owner, roomCode } = await campaign();
  const player = await join(roomCode);
  await claim(player, newCharacter("Wren"));
  const lobby = (await app.inject({ url: "/api/table", headers: { cookie: owner } })).json();
  const character = lobby.characters[0].id as string;
  expect((await post("/api/table/pin", { pin: "123456" }, player)).statusCode).toBe(204);
  expect((await post("/api/table/pin", { pin: "999999" }, player)).statusCode).toBe(403);
  expect((await post("/api/table/pin", { pin: "999999", current: "000000" }, player)).statusCode).toBe(403);
  expect((await post("/api/table/pin", { pin: "999999", current: "123456" }, player)).statusCode).toBe(204);

  const stranger = await join(roomCode);
  expect((await post("/api/table/pin/reset", { character }, stranger)).statusCode).toBe(403);
  expect((await post("/api/table/pin/reset", { character }, owner)).statusCode).toBe(204);
  expect((await claim(stranger, { character, takeOver: true })).statusCode).toBe(204);
});

test("the definition a table screen gets holds no rules or entities, and GM pools only for the GM", async () => {
  expect((await app.inject("/api/table/definition")).statusCode).toBe(401);
  const gmPool = { id: "gloom", label: "Gloom", scope: "gm", role: "gm", valueWord: "held", min: 0, max: 6, reset: "none" } as const;
  await createSystemStore(db).save({ ...definition, pools: [...definition.pools, gmPool] });
  const { owner, roomCode } = await campaign();
  const player = await join(roomCode);
  const read = async (cookie: string) => (await app.inject({ url: "/api/table/definition", headers: { cookie } })).json();
  const seen = await read(player);
  expect(Object.keys(seen).sort()).toEqual(["abilities", "attributes", "cardFields", "conditions", "items", "keywords", "pools", "presets", "skills", "system", "testCategories"]);
  expect(JSON.stringify(seen)).not.toContain("Marsh Wight");
  // Links to rule sections are ids; the sections themselves are only served to those who may read them.
  for (const entry of definition.ruleEntries) expect(JSON.stringify(seen)).not.toContain(entry.summary);
  expect(JSON.stringify(seen)).not.toContain("Gloom");
  await claim(owner, { gm: true });
  expect(JSON.stringify(await read(owner))).toContain("Gloom");
  // Pickers need names, and nothing else about what they name.
  for (const list of ["skills", "abilities", "items", "keywords"] as const) {
    expect(seen[list]).toEqual(definition[list].map(({ id, label }) => ({ id, label })));
  }
});

test("anyone may read which systems are installed, and the lobby names the table", async () => {
  expect((await app.inject("/api/systems")).json()).toEqual([{ id: "emberdeep", name: "Emberdeep" }]);
  const { owner, roomCode } = await campaign();
  const lobby = async (cookie: string) => (await app.inject({ url: "/api/table", headers: { cookie } })).json();
  expect(await lobby(owner)).toMatchObject({ campaign: { name: "Demo", roomCode }, owner: true });
  expect(await lobby(await join(roomCode))).toMatchObject({ owner: false });
});

test("a seated device searches and reads the rules of its campaign", async () => {
  expect((await app.inject("/api/table/rules?q=saving")).statusCode).toBe(401);
  const { roomCode } = await campaign();
  const headers = { cookie: await join(roomCode) };
  const found = (await app.inject({ url: "/api/table/rules?q=saving", headers })).json();
  expect(found.map((hit: { id: string }) => hit.id)).toContain("saving-throw-rule");
  const read = await app.inject({ url: "/api/table/rules/saving-throw-rule", headers });
  expect(read.json()).toMatchObject({ title: "Saving Throw", connected: [{ direction: "from", id: "frightened" }] });
  expect((await app.inject({ url: "/api/table/rules/nothing", headers })).statusCode).toBe(404);
});

test("the GM changes a campaign's rules; a player cannot, and a GM-only addition stays hidden", async () => {
  const { owner, roomCode } = await campaign();
  const player = await join(roomCode);
  const put = (cookie: string, id: string, payload: object) =>
    app.inject({ method: "PUT", url: `/api/table/rules/${id}`, payload, headers: { cookie } });
  const house = { body: { title: "House rule", summary: "Ours.", audience: "gm" } };
  expect((await put(player, "house-rule", house)).statusCode).toBe(403);
  await claim(owner, { gm: true });
  expect((await put(owner, "house-rule", house)).statusCode).toBe(204);
  expect((await put(owner, "missing", { off: true })).statusCode).toBe(404);
  expect((await put(owner, "saving-throw-rule", { off: true })).statusCode).toBe(204);

  const find = async (cookie: string, q: string) =>
    (await app.inject({ url: `/api/table/rules?q=${q}`, headers: { cookie } })).json();
  expect(await find(player, "house")).toEqual([]);
  expect(await find(owner, "house")).toMatchObject([{ added: true }]);
  expect(await find(player, "saving")).toContainEqual(expect.objectContaining({ id: "saving-throw-rule", off: true }));

  await app.inject({ method: "DELETE", url: "/api/table/rules/saving-throw-rule", headers: { cookie: owner } });
  expect((await find(player, "saving"))[0]).not.toHaveProperty("off");
});

test("a screen is linked only to sections its viewer may read", async () => {
  const hidden = definition.ruleEntries.map((entry) => ({ ...entry, audience: "gm" as const, edges: [] }));
  await createSystemStore(db).save({ ...definition, ruleEntries: hidden });
  const { owner, roomCode } = await campaign();
  const player = await join(roomCode);
  const read = async (cookie: string) => (await app.inject({ url: "/api/table/definition", headers: { cookie } })).json();
  expect(JSON.stringify(await read(player))).not.toContain("ruleEntry");
  await claim(owner, { gm: true });
  expect(JSON.stringify(await read(owner))).toContain('"ruleEntry":"frightened"');
});

test("a pool starts where the definition says, and a shared pool needs no maximum", async () => {
  const pools = definition.pools.map((pool) => {
    if (pool.id === "spell-slots") return { ...pool, start: "empty" as const };
    if (pool.id !== "resolve-dice") return pool;
    const open = { ...pool, maxFrom: "sheet" as const };
    delete open.max;
    return open;
  });
  await createSystemStore(db).save({ ...definition, pools });
  const { owner } = await campaign();
  await claim(owner, newCharacter("Ash"));
  const view = (await phone(owner)).view();
  expect(view.characters[0]?.pools["spell-slots"]).toEqual({ value: 0, max: 2 });
  expect(view.sharedPools["resolve-dice"]).toEqual({ value: 0, max: 999, unbounded: true });
});

test("joining again with the same phone keeps the campaign it started", async () => {
  const { owner, roomCode } = await campaign();
  const again = await post("/api/join", { roomCode }, owner);
  expect(tableCookie(again)).toBe(owner);
  expect((await claim(owner, { gm: true })).statusCode).toBeLessThan(300);
});

test("a cookie is marked secure only when the request came over HTTPS", async () => {
  const { roomCode } = await campaign();
  const plain = await post("/api/join", { roomCode });
  expect(plain.cookies[0]?.secure).toBeFalsy();
  const unsaid = await app.inject({ method: "POST", url: "/api/join", payload: { roomCode }, headers: { origin: "https://table.example", host: "table.example" } });
  expect(unsaid.cookies[0]?.secure).toBe(true);
  const proxied = await buildApp({ db, trustedProxies: ["127.0.0.1"] });
  const secure = await proxied.inject({
    method: "POST",
    url: "/api/join",
    payload: { roomCode },
    headers: { "x-forwarded-proto": "https" },
  });
  expect(secure.cookies[0]?.secure).toBe(true);
  await proxied.close();
});

test("an entry tells the GM who may read it, and says whether there is a book", async () => {
  const { owner, roomCode } = await campaign();
  const read = async (cookie: string) =>
    (await app.inject({ url: "/api/table/rules/frightened", headers: { cookie } })).json();
  const player = await join(roomCode);
  expect(await read(player)).toMatchObject({ book: false });
  expect(await read(player)).not.toHaveProperty("audience");
  await claim(owner, { gm: true });
  expect(await read(owner)).toMatchObject({ audience: "player" });
});

test("the GM hands their seat to another phone with a code that works once", async () => {
  const { owner, roomCode } = await campaign();
  await claim(owner, { gm: true });
  const [next, third] = [await join(roomCode), await join(roomCode)];
  expect((await post("/api/table/gm/handover", {}, next)).statusCode).toBeGreaterThanOrEqual(400);
  const { code } = (await post("/api/table/gm/handover", {}, owner)).json() as { code: string };

  expect((await claim(third, { gm: true })).statusCode).toBe(403);
  expect((await claim(third, { gm: true, code: "WRONGCODE" })).statusCode).toBe(403);
  expect((await claim(next, { gm: true, code: code.toLowerCase() })).statusCode).toBe(204);
  expect((await claim(third, { gm: true, code })).statusCode).toBe(403);
  const lobby = async (cookie: string) => (await app.inject({ url: "/api/table", headers: { cookie } })).json();
  expect((await lobby(owner)).mine).toBeNull();
  expect((await lobby(next)).mine).not.toBeNull();
});

test("a handover code dies when the GM seat is taken or left", async () => {
  const { owner, roomCode } = await campaign();
  await claim(owner, { gm: true });
  const other = await join(roomCode);
  const make = async (cookie: string) => (await post("/api/table/gm/handover", {}, cookie)).json().code as string;

  const before = await make(owner);
  await post("/api/table/leave", {}, owner);
  expect((await claim(other, { gm: true, code: before })).statusCode).toBe(403);

  await claim(owner, { gm: true });
  const again = await make(owner);
  await claim(owner, { gm: true });
  expect((await claim(other, { gm: true, code: again })).statusCode).toBe(403);
});

test("a handover code dies when its GM moves to a character", async () => {
  const { owner, roomCode } = await campaign();
  await claim(owner, { gm: true });
  const code = (await post("/api/table/gm/handover", {}, owner)).json().code as string;
  await claim(owner, newCharacter("Ash"));
  expect((await claim(await join(roomCode), { gm: true, code })).statusCode).toBe(403);
});

const record = async () => JSON.stringify((await db.query("SELECT type, payload FROM events ORDER BY position")).rows);
const journalOf = async (cookie: string) =>
  (await app.inject({ url: "/api/table/journal", headers: { cookie } })).json() as {
    id: string;
    kind: string;
    by?: string;
    undo?: true;
  }[];

test("a removed note's words leave the event log, whether removed or undone", async () => {
  const { owner, roomCode } = await campaign();
  const player = await join(roomCode);
  await claim(player, newCharacter("Wren"));
  await claim(owner, { gm: true });
  const [wren, gm] = [await phone(player), await phone(owner)];
  await wren.send({ type: "note.add", text: "FIRST-WORDS", audience: "owner" });
  await wren.send({ type: "note.add", text: "KEPT-WORDS", audience: "party" });
  const added = await wren.send({ type: "note.add", text: "UNDONE-WORDS", audience: "owner" });
  const first = (await wren.until(() => (wren.view()?.notes.length === 3 ? wren.view().notes : undefined))).find(
    (n) => n.text === "FIRST-WORDS",
  )?.id as string;
  await wren.send({ type: "note.share", note: first, audience: "party" });

  expect((await gm.send({ type: "note.remove", note: first }))?.type).toBe("refused");
  expect((await wren.send({ type: "note.remove", note: first }))?.type).toBe("ack");
  expect((await wren.send({ type: "undo", event: added?.events?.[0] as string }))?.type).toBe("ack");

  // The GM takes back anything at the table, but not what someone else wrote down: that would erase it.
  const kept = await wren.send({ type: "note.add", text: "PRIVATE-WORDS", audience: "owner" });
  expect((await gm.send({ type: "undo", event: kept?.events?.[0] as string }))?.type).toBe("refused");
  expect(await record()).toContain("PRIVATE-WORDS");

  const events = await record();
  expect(events).not.toContain("FIRST-WORDS");
  expect(events).not.toContain("UNDONE-WORDS");
  expect(events).toContain("KEPT-WORDS");
});

test("taking back a reveal keeps the fact the GM typed", async () => {
  const { owner, roomCode } = await campaign();
  const player = await join(roomCode);
  await claim(player, newCharacter("Wren"));
  await claim(owner, { gm: true });
  const [wren, gm] = [await phone(player), await phone(owner)];
  const seat = wren.view().me.seat;
  const facts = (of: typeof gm) => of.view().facts.map((fact) => fact.text);
  const told = async () => {
    await wren.until(() => (facts(wren).length === 1 ? true : undefined));
    await gm.until(() => (gm.view().facts[0]?.to?.length === 1 ? true : undefined));
  };
  const untold = async () => {
    await wren.until(() => (facts(wren).length === 0 ? true : undefined));
    await gm.until(() => (gm.view().facts[0]?.to?.length === 0 ? true : undefined));
    expect(facts(gm)).toEqual(["THE-CLUE"]);
  };

  const added = await gm.send({ type: "fact.add", text: "THE-CLUE", to: [seat] });
  await told();
  expect((await gm.send({ type: "undo", event: added.events?.at(-1) as string })).type).toBe("ack");
  await untold();
  expect((await journalOf(owner)).some((line) => line.kind === "reveal")).toBe(false);

  const again = await gm.send({ type: "fact.reveal", fact: gm.view().facts[0]?.id as string, to: [seat] });
  await told();
  expect((await gm.send({ type: "undo", event: again.events?.[0] as string })).type).toBe("ack");
  await untold();
});

test("a fact taken back leaves the player's phone, and stays gone after a reload", async () => {
  const { owner, roomCode } = await campaign();
  const player = await join(roomCode);
  await claim(player, newCharacter("Wren"));
  await claim(owner, { gm: true });
  const [wren, gm] = [await phone(player), await phone(owner)];
  await gm.send({ type: "fact.add", text: "THE-CLUE", to: [wren.view().me.seat] });
  await wren.until(() => (wren.view().facts.length === 1 ? true : undefined));
  const fact = await gm.until(() => gm.view().facts[0]?.id);
  expect((await wren.send({ type: "fact.withdraw", fact })).type).toBe("refused");
  expect((await gm.send({ type: "fact.withdraw", fact })).type).toBe("ack");
  await wren.until(() => (wren.view().facts.length === 0 ? true : undefined));
  expect((await phone(player)).view().facts).toEqual([]);
  expect(JSON.stringify(await journalOf(player))).not.toContain("THE-CLUE");
});

test("a fact holds as much text as a passage of an adventure", async () => {
  const { owner } = await campaign();
  await claim(owner, { gm: true });
  const gm = await phone(owner);
  expect((await gm.send({ type: "fact.add", text: "x".repeat(4000), to: [] })).type).toBe("ack");
  expect((await gm.send({ type: "fact.add", text: "x".repeat(4001), to: [] })).type).toBe("refused");
});

test("an earlier change is undone from the journal: any by the GM, a player only their own", async () => {
  const { owner, roomCode } = await campaign();
  const player = await join(roomCode);
  await claim(player, newCharacter("Wren"));
  await claim(owner, { gm: true });
  const [wren, gm] = [await phone(player), await phone(owner)];
  const id = wren.view().characters[0]?.id as string;
  const hit = (delta: number) =>
    ({ type: "pool.change", target: { kind: "character", id }, pool: "hit-points", delta }) as const;
  await wren.send(hit(3));
  await gm.send(hit(1));
  await wren.send(hit(1));

  const mine = (await journalOf(player)).filter((line) => line.kind === "pool");
  expect(mine.map((line) => line.undo ?? false)).toEqual([true, false, true]);
  expect(mine.map((line) => line.by)).toEqual([undefined, "GM", undefined]);
  expect((await wren.send({ type: "undo", event: mine[1]?.id as string }))?.type).toBe("refused");

  const earliest = (await journalOf(owner)).filter((line) => line.kind === "pool");
  expect(earliest.every((line) => line.undo)).toBe(true);
  expect((await gm.send({ type: "undo", event: earliest[0]?.id as string }))?.type).toBe("ack");
  await wren.until(() => (wren.view().characters[0]?.pools["hit-points"]?.value === 2 ? true : undefined));
});

test("who changed a shared pool is named to the others, and a GM pool is never mentioned", async () => {
  const gmPool = { id: "gloom", label: "Gloom", scope: "gm", role: "gm", valueWord: "held", min: 0, max: 6, reset: "none" } as const;
  await createSystemStore(db).save({ ...definition, pools: [...definition.pools, gmPool] });
  const { owner, roomCode } = await campaign();
  const player = await join(roomCode);
  await claim(player, newCharacter("Wren"));
  await claim(owner, { gm: true });
  const [wren, gm] = [await phone(player), await phone(owner)];
  const sent = wren.messages.length;
  await gm.send({ type: "pool.change", target: { kind: "shared" }, pool: "gloom", delta: 1 });
  await gm.send({ type: "pool.change", target: { kind: "shared" }, pool: "resolve-dice", delta: 1 });
  await wren.until(() => (wren.view().sharedChanges["resolve-dice"] ? true : undefined));
  expect(wren.view().sharedChanges).toEqual({ "resolve-dice": { by: "GM", mine: false } });
  expect(JSON.stringify(wren.messages.slice(sent))).not.toContain("gloom");
  await wren.send({ type: "pool.change", target: { kind: "shared" }, pool: "resolve-dice", delta: -1 });
  await gm.until(() => (gm.view().sharedChanges["resolve-dice"]?.by === "Wren" ? true : undefined));
});

test("a new character may start from a ready-made one the player is allowed to know", async () => {
  const preset = {
    type: "calling",
    label: "Reed Walker",
    preset: true as const,
    attributes: { [definition.attributes[0]?.id as string]: 4 },
    abilities: [definition.abilities[0]?.id as string],
    pools: { "hit-points": { max: 11 } },
    keywords: [],
  };
  await createSystemStore(db).save({
    ...definition,
    entityTypes: [...definition.entityTypes, { id: "calling", label: "Calling", attributes: [], pools: [] }],
    entities: [
      ...definition.entities,
      { ...preset, id: "reed-walker", audience: "player" },
      { ...preset, id: "hidden-one", label: "HIDDEN-START", audience: "gm" },
    ],
    cardFields: [{ id: "calling", label: "Calling", kind: "text" }],
  });
  const { roomCode } = await campaign();
  const player = await join(roomCode);
  const seen = (await app.inject({ url: "/api/table/definition", headers: { cookie: player } })).json();
  expect(seen.presets).toEqual([{ id: "reed-walker", label: "Reed Walker" }]);

  const start = (id: string) => claim(player, { newCharacter: { name: "Ash", pools: {}, preset: id } });
  expect((await start("hidden-one")).statusCode).toBe(404);
  expect((await start("constructor")).statusCode).toBe(404);
  expect((await db.query("SELECT 1 FROM seats")).rows).toEqual([]);
  expect((await start("reed-walker")).statusCode).toBe(204);

  const sheet = (await phone(player)).view().characters[0];
  expect(sheet).toMatchObject({
    name: "Ash",
    fields: { calling: "Reed Walker" },
    attributes: preset.attributes,
    abilities: [{ id: definition.abilities[0]?.id, label: definition.abilities[0]?.label }],
    pools: { "hit-points": { max: 11 } },
  });
});

test("two phones claiming one character at once do not both get it", async () => {
  const { roomCode } = await campaign();
  const first = await join(roomCode);
  await claim(first, newCharacter("Wren"));
  const character = (await app.inject({ url: "/api/table", headers: { cookie: first } })).json().characters[0].id as string;
  await post("/api/table/leave", {}, first);
  const phones = [await join(roomCode), await join(roomCode)];
  const answers = await Promise.all(phones.map((cookie) => claim(cookie, { character })));
  expect(answers.map((answer) => answer.statusCode).sort()).toEqual([204, 409]);
});

test("a stand-in cannot set the first PIN on somebody else's character", async () => {
  const { owner, roomCode } = await campaign();
  const absent = await join(roomCode);
  await claim(absent, newCharacter("Wren"));
  const character = (await app.inject({ url: "/api/table", headers: { cookie: absent } })).json().characters[0].id as string;
  const standIn = await join(roomCode);
  await claim(standIn, { character, takeOver: true });
  expect((await post("/api/table/pin", { pin: "111111" }, standIn)).statusCode).toBe(403);
  // After a reset, whoever takes it next may set one.
  expect((await post("/api/table/pin/reset", { character }, owner)).statusCode).toBe(204);
  await claim(standIn, { character });
  expect((await post("/api/table/pin", { pin: "111111" }, standIn)).statusCode).toBe(204);
});

test("the holder's own wrong PINs lock only the holder's changes, and strangers' do not", async () => {
  const { roomCode } = await campaign();
  const holder = await join(roomCode);
  await claim(holder, { ...newCharacter("Wren"), pin: "123456" });
  const change = async (current: string) => (await post("/api/table/pin", { pin: "222222", current }, holder)).statusCode;
  const statuses = [];
  for (let i = 0; i < 8; i++) statuses.push(await change("000000"));
  expect(statuses).toContain(429);
  expect(await change("123456")).toBe(429);
});

test("closing one socket does not stop the count of what the others send", async () => {
  const { roomCode } = await campaign();
  const [one, two] = [await join(roomCode), await join(roomCode)];
  await claim(one, newCharacter("Wren"));
  await claim(two, newCharacter("Osk"));
  const first = await phone(one);
  const second = await phone(two);
  first.raw("not json");
  await first.until(() => first.closedWith());
  vi.useFakeTimers({ toFake: ["Date"] });
  const burst = () => {
    for (let i = 0; i < 90; i++) second.raw('{"type":"ping"}');
  };
  burst();
  await second.until(() => (second.messages.filter((m) => m.type === "pong").length >= 90 ? true : undefined));
  vi.setSystemTime(Date.now() + 11_000);
  burst();
  await second.until(() => (second.messages.filter((m) => m.type === "pong").length >= 180 ? true : undefined));
  expect(second.closedWith()).toBeUndefined();
  vi.useRealTimers();
});

test("deleting a character erases the notes only its player could read", async () => {
  const { id, roomCode } = await campaign();
  const cookie = await join(roomCode);
  await claim(cookie, newCharacter("Wren"));
  const wren = await phone(cookie);
  await wren.send({ type: "note.add", text: "ONLY-MINE", audience: "owner" });
  await wren.send({ type: "note.add", text: "FOR-THE-TABLE", audience: "party" });
  const character = wren.view().characters.find((c) => c.mine)?.id as string;
  const gone = await app.inject({
    method: "DELETE",
    url: `/api/admin/campaigns/${id}/characters/${character}`,
    headers: { cookie: adminCookie },
  });
  expect(gone.statusCode).toBe(204);
  expect(await record()).not.toContain("ONLY-MINE");
  expect(await record()).toContain("FOR-THE-TABLE");
});

test("refuses to take back what happened in a past session, whoever sends the command", async () => {
  const { owner, roomCode } = await campaign();
  await claim(owner, { gm: true });
  const device = await join(roomCode);
  await claim(device, newCharacter("Wren"));
  const [gm, wren] = [await phone(owner), await phone(device)];
  const id = wren.view().characters.find((c) => c.mine)?.id as string;

  const hurt = await wren.send({ type: "pool.change", target: { kind: "character", id }, pool: "hit-points", delta: 1 });
  const note = await wren.send({ type: "note.add", text: "FROM-LAST-TIME", audience: "owner" });
  const scene = await gm.send({ type: "scene.add", name: "Ford" });
  const told = await gm.send({ type: "fact.add", text: "The ford is deep.", to: [wren.view().me.seat] });
  await gm.send({ type: "session.end" });
  await gm.send({ type: "session.start", reset: [] });

  for (const [who, made] of [[wren, hurt], [gm, hurt], [wren, note], [gm, scene], [gm, told]] as const) {
    expect(await who.send({ type: "undo", event: made.events?.at(-1) as string })).toMatchObject({
      type: "refused",
      reason: "not-allowed",
    });
  }

  // What the new session holds can still be taken back.
  const again = await wren.send({ type: "pool.change", target: { kind: "character", id }, pool: "hit-points", delta: 1 });
  expect((await gm.send({ type: "undo", event: again.events?.[0] as string })).type).toBe("ack");
});

test("a new character's pool maximum is calculated where nothing gives one", async () => {
  const might = definition.attributes[0]?.id as string;
  await createSystemStore(db).save({
    ...definition,
    entityTypes: [...definition.entityTypes, { id: "calling", label: "Calling", attributes: [], pools: [] }],
    entities: [
      ...definition.entities,
      { type: "calling", id: "reed", label: "Reed", preset: true, audience: "player", attributes: { [might]: 4 }, keywords: [] },
    ],
    derived: [{ id: "hits", label: "Hits", pool: "hit-points", formula: { terms: [{ attribute: might, factor: 2 }] } }],
  });
  const { roomCode } = await campaign();
  const player = await join(roomCode);
  expect((await claim(player, { newCharacter: { name: "Ash", pools: {}, preset: "reed" } })).statusCode).toBe(204);
  const seen = (await app.inject({ url: "/api/table/definition", headers: { cookie: player } })).json();
  expect(seen.derived).toHaveLength(1);
  expect((await phone(player)).view().characters[0]?.pools["hit-points"]?.max).toBe(8);
});

test("a player is not told of a derived value that targets the GM's pool", async () => {
  await createSystemStore(db).save({
    ...definition,
    pools: [
      ...definition.pools,
      { id: "gloom", label: "Gloom", scope: "gm", role: "gm", valueWord: "held", min: 0, max: 6, reset: "none" },
    ],
    derived: [
      { id: "pace", label: "Pace" },
      { id: "hits", label: "Hits", pool: "hit-points" },
      { id: "dread", label: "GM-ONLY-MAXIMUM", pool: "gloom" },
    ],
  });
  const { roomCode, owner } = await campaign();
  const player = await join(roomCode);
  await claim(player, newCharacter("Wren"));
  await claim(owner, { gm: true });
  const seen = async (cookie: string) => (await app.inject({ url: "/api/table/definition", headers: { cookie } })).body;
  const ids = (body: string) => (JSON.parse(body) as { derived: { id: string }[] }).derived.map((d) => d.id);
  expect(ids(await seen(player))).toEqual(["pace", "hits"]);
  expect(await seen(player)).not.toContain("gloom");
  expect(await seen(player)).not.toContain("GM-ONLY-MAXIMUM");
  expect(ids(await seen(owner))).toEqual(["pace", "hits", "dread"]);
});

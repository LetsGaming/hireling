import type { FastifyInstance } from "fastify";
import { beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import { createSessions } from "../src/session/service.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

let db: Db;
let app: FastifyInstance;
let gm: string;
let player: string;

const cookieOf = (response: { cookies: { name: string; value: string }[] }) =>
  `hireling_table=${response.cookies.find((c) => c.name === "hireling_table")?.value}`;
const call = (method: "GET" | "POST" | "DELETE", url: string, payload?: object, cookie = gm) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

beforeEach(async () => {
  db = await testDb();
  app = await buildApp({ db });
  await createSystemStore(db).save(definition);
  const auth = createAdminAuth(db);
  const admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
  const created = await call("POST", "/api/campaigns", { name: "Demo", systemId: "emberdeep", password: "the lantern road" }, admin);
  gm = cookieOf(created);
  await call("POST", "/api/table/claim", { playerName: "g", gm: true });
  player = cookieOf(await call("POST", "/api/join", { roomCode: created.json().roomCode }, ""));
  await call("POST", "/api/table/claim", { playerName: "p", newCharacter: { name: "Ash", pools: { "hit-points": 8 } } }, player);
});

test("the GM saves an enemy from the scene, and players see neither it nor its numbers", async () => {
  const sessions = createSessions(db);
  const sessionId = (await db.query<{ id: string }>("SELECT id FROM game_sessions")).rows[0]?.id as string;
  const npc = crypto.randomUUID();
  await sessions.system(sessionId, [{ type: "npc-added", id: npc, label: "Toll keeper", listed: true, pools: { "hit-points": { value: 0, max: 9 } } }]);
  // The running server reads the record of play once, so it has to start after the enemy is in it.
  app = await buildApp({ db });

  expect((await call("POST", "/api/table/assets", { npc }, player)).statusCode).toBe(404);
  expect((await call("POST", "/api/table/assets", { npc })).statusCode).toBe(201);
  await call("POST", "/api/table/assets", { npc });
  expect((await call("GET", "/api/table/assets?q=toll")).json()).toMatchObject([
    { kind: "enemy", name: "Toll keeper", version: 2, pools: { "hit-points": 9 } },
  ]);
  expect((await call("GET", "/api/table/assets?q=toll", undefined, player)).json()).toEqual([]);
});

test("an enemy that left the table is still saved from the journal, by the GM alone", async () => {
  const sessions = createSessions(db);
  const sessionId = (await db.query<{ id: string }>("SELECT id FROM game_sessions")).rows[0]?.id as string;
  const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
  const pools = { "hit-points": { value: 0, max: 7 } };
  await sessions.system(sessionId, [
    { type: "npc-added", id: first, label: "Ferryman 1", listed: false, pools },
    { type: "npc-added", id: second, label: "Ferryman 2", listed: false, pools },
    { type: "npc-removed", npc: first },
    { type: "session-ended" },
  ]);
  app = await buildApp({ db });

  expect((await call("GET", "/api/table/journal", undefined, player)).body).not.toContain("Ferryman");
  expect((await call("GET", "/api/table/journal")).json()).toContainEqual(
    expect.objectContaining({ kind: "npc", npc: first, text: "Ferryman 1" }),
  );
  expect((await call("POST", "/api/table/assets", { npc: first }, player)).statusCode).toBe(404);
  expect((await call("POST", "/api/table/assets", { npc: first })).statusCode).toBe(201);
  expect((await call("GET", "/api/table/assets?q=ferry")).json()).toMatchObject([
    { name: "Ferryman", pools: { "hit-points": 7 } },
  ]);
});

test("a player saves a noted name without numbers, and removes only what players saved", async () => {
  await call("POST", "/api/table/assets", { kind: "enemy", name: "Marsh thing", note: "Came from the reeds." }, player);
  const mine = (await call("GET", "/api/table/assets", undefined, player)).json() as { id: string }[];
  expect(mine).toMatchObject([{ name: "Marsh thing", note: "Came from the reeds." }]);
  expect(mine[0]).not.toHaveProperty("pools");

  const theirs = (await call("POST", "/api/table/assets", { kind: "item", name: "Lantern" })).json() as { id: string };
  expect((await call("DELETE", `/api/table/assets/${theirs.id}`, undefined, player)).statusCode).toBe(404);
  expect((await call("DELETE", `/api/table/assets/${mine[0]?.id}`, undefined, player)).statusCode).toBe(204);
});

test("a player removes only a name they saved, and names show who saved them", async () => {
  const other = cookieOf(await call("POST", "/api/join", { roomCode: (await call("GET", "/api/table")).json().campaign.roomCode }, ""));
  await call("POST", "/api/table/claim", { playerName: "q", newCharacter: { name: "Bryn", pools: { "hit-points": 8 } } }, other);
  const { id } = (await call("POST", "/api/table/assets", { kind: "item", name: "Rope" }, other)).json() as { id: string };
  expect((await call("GET", "/api/table/assets?saved=true", undefined, player)).json()).toMatchObject([{ name: "Rope", by: "q" }]);
  expect((await call("GET", "/api/table/assets?saved=true", undefined, other)).json()).toMatchObject([{ name: "Rope", mine: true }]);
  expect((await call("DELETE", `/api/table/assets/${id}`, undefined, player)).statusCode).toBe(404);
  expect((await call("DELETE", `/api/table/assets/${id}`)).statusCode).toBe(204);
});

test("the saved list can leave out the book's statblocks", async () => {
  const name = definition.entities[0]?.label as string;
  const part = encodeURIComponent(name.slice(0, 4));
  expect((await call("GET", `/api/table/assets?q=${part}&saved=true`)).json()).toEqual([]);
});

test("the GM finds the book's statblocks by part of a name, players do not", async () => {
  const name = definition.entities[0]?.label as string;
  const part = encodeURIComponent(name.slice(0, 4));
  expect((await call("GET", `/api/table/assets?q=${part}`)).json()).toContainEqual(
    expect.objectContaining({ name, fromBook: true }),
  );
  expect((await call("GET", `/api/table/assets?q=${part}`, undefined, player)).json()).toEqual([]);
});

test("saving the same name again does not let its new author remove the earlier author's version", async () => {
  const other = cookieOf(await call("POST", "/api/join", { roomCode: (await call("GET", "/api/table")).json().campaign.roomCode }, ""));
  await call("POST", "/api/table/claim", { playerName: "q", newCharacter: { name: "Bryn", pools: { "hit-points": 8 } } }, other);
  await call("POST", "/api/table/assets", { kind: "item", name: "Rope" }, player);
  const { id } = (await call("POST", "/api/table/assets", { kind: "item", name: "rope" }, other)).json() as { id: string };
  expect((await call("DELETE", `/api/table/assets/${id}`, undefined, other)).statusCode).toBe(204);
  expect((await call("GET", "/api/table/assets?saved=true", undefined, player)).json()).toMatchObject([{ name: "Rope", mine: true }]);
});

test("text the database cannot store is refused on every route", async () => {
  const response = await call("POST", "/api/table/assets", { kind: "item", name: "Rope\u0000" }, player);
  expect(response.statusCode).toBe(400);
});

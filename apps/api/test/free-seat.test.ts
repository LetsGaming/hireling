import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import WebSocket from "ws";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

let db: Db;
let app: FastifyInstance;
let admin: string;

beforeEach(async () => {
  db = await testDb();
  app = await buildApp({ db });
  await createSystemStore(db).save(definition);
  const auth = createAdminAuth(db);
  admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
});
afterEach(() => app.close());

const call = (method: "GET" | "POST", url: string, payload?: object, cookie = admin) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
const tableCookie = (response: { cookies: { name: string; value: string }[] }) =>
  `hireling_table=${response.cookies.find((c) => c.name === "hireling_table")?.value}`;

async function table() {
  const created = await call("POST", "/api/campaigns", { name: "Demo", systemId: "emberdeep" });
  const id = created.json().id as string;
  const roomCode = created.json().roomCode as string;
  const join = async () => tableCookie(await call("POST", "/api/join", { roomCode }, ""));
  const gm = tableCookie(created);
  await call("POST", "/api/table/claim", { playerName: "g", gm: true }, gm);
  const player = await join();
  const newCharacter = { name: "Ash", pools: { "hit-points": 8 } };
  await call("POST", "/api/table/claim", { playerName: "p", pin: "123456", newCharacter }, player);
  const character = (await call("GET", "/api/table", undefined, player)).json().characters[0].id as string;
  return { id, gm, player, character, join };
}
const free = (id: string, body: object, cookie = admin) => call("POST", `/api/admin/campaigns/${id}/free`, body, cookie);
const detail = async (id: string) =>
  (await call("GET", `/api/admin/campaigns/${id}`)).json() as { seats: { kind: string; held: boolean; pin: boolean }[] };

test("only the admin frees a seat", async () => {
  const { id, player, gm, character } = await table();
  expect((await free(id, { character }, "")).statusCode).toBe(401);
  expect((await free(id, { character }, gm)).statusCode).toBe(401);
  expect((await call("GET", "/api/table", undefined, player)).json().mine).not.toBeNull();
});

test("a freed character keeps its sheet, and the old phone is signed out of the table", async () => {
  const { id, player, character, join } = await table();
  expect((await free(id, { character })).statusCode).toBe(204);
  expect((await call("GET", "/api/table", undefined, player)).statusCode).toBe(401);
  expect((await call("GET", "/api/table/journal", undefined, player)).statusCode).toBe(401);
  expect((await detail(id)).seats.find((seat) => seat.kind === "player")).toMatchObject({ held: false, pin: false });

  const next = await join();
  const lobby = (await call("GET", "/api/table", undefined, next)).json();
  expect(lobby.characters).toMatchObject([{ id: character, name: "Ash", heldBy: null, pin: false }]);
  expect((await call("POST", "/api/table/claim", { playerName: "q", character }, next)).statusCode).toBe(204);
  expect((await call("GET", "/api/table", undefined, next)).json().characters[0]).toMatchObject({ id: character, mine: true });
  expect((await db.query("SELECT 1 FROM seats WHERE character_id = $1", [character])).rows).toHaveLength(1);
});

test("an open connection of the old phone is closed", async () => {
  const { id, player, character } = await table();
  await app.listen({ port: 0, host: "127.0.0.1" });
  const port = (app.server.address() as AddressInfo).port;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/table/socket`, { headers: { cookie: player } });
  const closed = new Promise<number>((resolve) => socket.on("close", resolve));
  await new Promise((resolve) => socket.once("message", resolve));
  await free(id, { character });
  expect(await closed).toBe(4401);
});

test("the GM seat is freed with its waiting code, and what the GM wrote stays theirs", async () => {
  const { id, gm, player, join } = await table();
  const code = (await call("POST", `/api/admin/campaigns/${id}/gm-code`, {})).json().code as string;
  expect((await free(id, { gm: true })).statusCode).toBe(204);
  expect((await call("GET", "/api/table", undefined, gm)).statusCode).toBe(401);
  expect((await db.query("SELECT 1 FROM gm_handovers")).rows).toEqual([]);
  expect((await db.query("SELECT 1 FROM seats WHERE kind = 'gm'")).rows).toHaveLength(1);
  // A player cannot walk into the freed seat.
  expect((await call("POST", "/api/table/claim", { playerName: "p", gm: true }, player)).statusCode).toBe(403);
  const next = await join();
  expect((await call("POST", "/api/table/claim", { playerName: "g2", gm: true, code }, next)).statusCode).toBe(403);
  const fresh = (await call("POST", `/api/admin/campaigns/${id}/gm-code`, {})).json().code as string;
  expect((await call("POST", "/api/table/claim", { playerName: "g2", gm: true, code: fresh }, next)).statusCode).toBe(204);
});

test("freeing needs one seat that exists", async () => {
  const { id, character } = await table();
  expect((await free(id, {})).statusCode).toBe(400);
  expect((await free(id, { gm: true, character })).statusCode).toBe(400);
  expect((await free(id, { character: crypto.randomUUID() })).statusCode).toBe(404);
  expect((await free(crypto.randomUUID(), { gm: true })).statusCode).toBe(404);
});

test("freeing is rate limited", async () => {
  const { id } = await table();
  const statuses = [];
  for (let i = 0; i < 31; i++) statuses.push((await free(id, { character: crypto.randomUUID() })).statusCode);
  expect(statuses.at(-1)).toBe(429);
});

import { mkdtemp } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, expect, test } from "vitest";
import WebSocket from "ws";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import type { Importer } from "../src/imports/client.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

const PASSWORD = "the lantern road";
const NEXT = "a different lantern";

const importer = {
  sheetProfiles: async () => [],
  referenceProfiles: async () => [],
  adventureProfiles: async () => [],
} as unknown as Importer;

let db: Db;
let app: FastifyInstance;
let admin: string;

beforeEach(async () => {
  db = await testDb();
  app = await buildApp({ db, imports: { importer, dataDir: await mkdtemp(join(tmpdir(), "hireling-gm-")) } });
  await createSystemStore(db).save(definition);
  const auth = createAdminAuth(db);
  admin = `hireling_admin=${(await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery"))?.session}`;
});
afterEach(() => app.close());

type Method = "GET" | "POST" | "PUT" | "DELETE";
const call = (method: Method, url: string, cookie = "", payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
const tableCookie = (response: { cookies: { name: string; value: string }[] }) =>
  `hireling_table=${response.cookies.find((c) => c.name === "hireling_table")?.value}`;

async function campaign(name = "Demo") {
  const created = await call("POST", "/api/campaigns", admin, { name, systemId: "emberdeep", password: PASSWORD });
  const { id, roomCode } = created.json() as { id: string; roomCode: string };
  const join = async () => tableCookie(await call("POST", "/api/join", "", { roomCode }));
  return { id, gm: tableCookie(created), join };
}
const unlock = async (cookie: string, password = PASSWORD) =>
  (await call("POST", "/api/table/unlock", cookie, { password })).statusCode;
const claim = (cookie: string, payload: object) => call("POST", "/api/table/claim", cookie, { playerName: "p", ...payload });
const lobby = async (cookie: string) => (await call("GET", "/api/table", cookie)).json();
const newCharacter = { newCharacter: { name: "Ash", pools: { "hit-points": 8 } } };
const setPassword = async (id: string, cookie: string, password = NEXT) =>
  (await call("PUT", `/api/admin/campaigns/${id}/password`, cookie, { password })).statusCode;
const campaignCount = async () =>
  (await db.query("SELECT gm_failed_count AS failed, gm_locked_until IS NOT NULL AS locked FROM campaigns")).rows[0];
const manages = async (id: string, cookie: string) => (await call("GET", `/api/admin/campaigns/${id}`, cookie)).statusCode;

test("a campaign starts with a GM password of at least ten characters, and its creator manages it", async () => {
  const start = (password?: string) =>
    call("POST", "/api/campaigns", admin, { name: "Demo", systemId: "emberdeep", password });
  expect((await start()).statusCode).toBe(400);
  expect((await start("too short")).statusCode).toBe(400);
  const { id, gm } = await campaign();
  expect(await lobby(gm)).toMatchObject({ campaign: { id }, manages: true, hasPassword: true });
  expect(await manages(id, gm)).toBe(200);
  const { rows } = await db.query<{ gm_password_hash: string }>("SELECT gm_password_hash FROM campaigns");
  expect(rows[0]?.gm_password_hash).not.toContain(PASSWORD);
});

test("the password gives a phone, seated or not, the right to manage and to take the GM seat", async () => {
  const { id, join } = await campaign();
  const seatless = await join();
  const seated = await join();
  await claim(seated, newCharacter);
  expect(await lobby(seated)).toMatchObject({ manages: false });
  expect(await manages(id, seated)).toBe(401);
  expect((await claim(seated, { gm: true })).statusCode).toBe(403);
  expect(await unlock(seated, "not the password")).toBe(403);
  expect(await unlock("")).toBe(401);
  for (const phone of [seatless, seated]) {
    expect(await unlock(phone)).toBe(204);
    expect(await manages(id, phone)).toBe(200);
  }
  expect((await claim(seated, { gm: true })).statusCode).toBe(204);
});

test("the admin takes the GM seat without the password, and the seat brings management", async () => {
  const { id, join } = await campaign();
  const phone = await join();
  expect((await claim(`${phone}; ${admin}`, { gm: true })).statusCode).toBe(204);
  expect(await manages(id, phone)).toBe(200);
});

test("a manager who frees their own GM seat stays a manager and can retake it", async () => {
  const { id, gm } = await campaign();
  await claim(gm, { gm: true });
  expect((await call("POST", `/api/admin/campaigns/${id}/free`, gm, { gm: true })).statusCode).toBe(204);
  expect(await manages(id, gm)).toBe(200);
  expect((await lobby(gm)).mine).toBeNull();
  expect((await claim(gm, { gm: true })).statusCode).toBe(204);
});

test("another campaign's character or document cannot be reached through one's own campaign", async () => {
  const mine = await campaign("Mine");
  const theirs = await campaign("Theirs");
  const player = await theirs.join();
  await claim(player, { ...newCharacter, pin: "123456" });
  const character = (await lobby(player)).characters[0].id as string;
  const document = crypto.randomUUID();
  await db.query(
    "INSERT INTO reference_documents (id, campaign_id, kind, name, sections) VALUES ($1, $2, 'variant', 'House', '[]')",
    [document, theirs.id],
  );
  const base = `/api/admin/campaigns/${mine.id}`;

  const routes: [Method, string, object?][] = [
    ["POST", `${base}/pin-reset`, { character }],
    ["POST", `${base}/free`, { character }],
    ["DELETE", `${base}/characters/${character}`],
    ["PUT", `${base}/documents/${document}`],
    ["DELETE", `${base}/documents/${document}`],
  ];
  for (const [method, url, payload] of routes) {
    expect((await call(method, url, mine.gm, payload)).statusCode, `${method} ${url}`).toBe(404);
  }
  expect((await lobby(player)).characters).toMatchObject([{ id: character, mine: true, pin: true }]);
  expect((await db.query("SELECT name FROM reference_documents")).rows).toEqual([{ name: "House" }]);
});

test("a held GM seat asks first, and has no PIN", async () => {
  const { gm, join } = await campaign();
  await claim(gm, { gm: true });
  const other = await join();
  await unlock(other);
  expect((await claim(other, { gm: true })).statusCode).toBe(409);
  expect((await claim(other, { gm: true, takeOver: true })).statusCode).toBe(204);
  expect(await lobby(gm)).toMatchObject({ mine: null, manages: true });
  expect((await call("POST", "/api/table/pin", other, { pin: "123456" })).statusCode).toBe(403);
});

test("giving up the seat does not end management", async () => {
  const { id, gm } = await campaign();
  await claim(gm, { gm: true });
  await call("POST", "/api/table/leave", gm);
  expect((await lobby(gm)).mine).toBeNull();
  expect(await manages(id, gm)).toBe(200);
});

test("strangers who fail the password lock each other out, not a phone that knew it", async () => {
  const { join } = await campaign();
  const [known, stranger, second] = [await join(), await join(), await join()];
  expect(await unlock(known)).toBe(204);
  for (let i = 0; i < 3; i++) expect(await unlock(stranger, "not the password")).toBe(403);
  expect(await campaignCount()).toEqual({ failed: 3, locked: true });
  // The delay after three failures is one second: stretched, so a slow run cannot outlast it.
  await db.query("UPDATE campaigns SET gm_locked_until = now() + interval '1 hour' WHERE gm_locked_until IS NOT NULL");
  expect(await unlock(stranger)).toBe(429);
  expect(await unlock(second)).toBe(429);
  expect(await unlock(known)).toBe(204);
});

test("a phone that knew the password is locked by its own failures, not the campaign", async () => {
  const { join } = await campaign();
  const known = await join();
  expect(await unlock(known)).toBe(204);
  for (let i = 0; i < 3; i++) expect(await unlock(known, "not the password")).toBe(403);
  const { rows } = await db.query(
    "SELECT gm_failed_count AS failed, gm_locked_until IS NOT NULL AS locked FROM devices WHERE gm_failed_count > 0",
  );
  expect(rows).toEqual([{ failed: 3, locked: true }]);
  expect(await campaignCount()).toEqual({ failed: 0, locked: false });
  await db.query("UPDATE devices SET gm_locked_until = now() + interval '1 hour' WHERE gm_locked_until IS NOT NULL");
  expect(await unlock(known)).toBe(429);
});

test("unlocking is rate limited", async () => {
  const { join } = await campaign();
  const phone = await join();
  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push(await unlock(phone));
  expect(statuses.at(-1)).toBe(429);
});

test("a changed password ends the right and the GM seat on every other phone, and closes their screens", async () => {
  const { id, gm, join } = await campaign();
  const [other, player] = [await join(), await join()];
  await unlock(other);
  await claim(other, { gm: true });
  await claim(player, newCharacter);
  await app.listen({ port: 0, host: "127.0.0.1" });
  const port = (app.server.address() as AddressInfo).port;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/table/socket`, { headers: { cookie: other } });
  const closed = new Promise<number>((resolve) => socket.on("close", resolve));
  await new Promise((resolve) => socket.once("message", resolve));

  expect(await setPassword(id, player)).toBe(401);
  expect(await setPassword(id, gm, "short")).toBe(400);
  expect(await setPassword(id, gm)).toBe(204);
  expect(await closed).toBe(4401);
  expect(await manages(id, gm)).toBe(200);
  expect(await manages(id, other)).toBe(401);
  expect(await lobby(other)).toMatchObject({ mine: null, manages: false });
  expect((await lobby(player)).mine).not.toBeNull();
  expect(await unlock(other)).toBe(403);
  expect(await unlock(other, NEXT)).toBe(204);
});

test("the admin resets a forgotten password, which ends every phone's right", async () => {
  const { id, gm, join } = await campaign();
  await claim(gm, { gm: true });
  expect(await setPassword(id, admin)).toBe(204);
  expect(await manages(id, gm)).toBe(401);
  expect((await lobby(gm)).mine).toBeNull();
  expect(await unlock(await join(), NEXT)).toBe(204);
});

test("only the admin sets the first password, and that ends nothing", async () => {
  const { id, gm, join } = await campaign();
  await claim(gm, { gm: true });
  await db.query("UPDATE campaigns SET gm_password_hash = NULL");
  await db.query("UPDATE devices SET manages = false, gm_known = false");
  expect(await lobby(gm)).toMatchObject({ manages: false, hasPassword: false });
  expect(await unlock(await join())).toBe(403);
  expect(await setPassword(id, gm)).toBe(401);
  expect(await setPassword(id, admin)).toBe(204);
  expect((await lobby(gm)).mine).not.toBeNull();
  expect(await unlock(gm, NEXT)).toBe(204);
  expect(await manages(id, gm)).toBe(200);
});

test("the password of one campaign opens nothing on another", async () => {
  const mine = await campaign("Mine");
  const theirs = await campaign("Theirs");
  const player = await theirs.join();
  await claim(player, newCharacter);
  const character = (await lobby(player)).characters[0].id as string;
  const document = crypto.randomUUID();
  const reading = crypto.randomUUID();
  await db.query("INSERT INTO sheet_imports (id, campaign_id, characters) VALUES ($1, $2, '[]')", [reading, theirs.id]);
  const base = `/api/admin/campaigns/${theirs.id}`;

  const routes: [Method, string, object?][] = [
    ["GET", base],
    ["POST", `${base}/update`],
    ["PUT", `${base}/setting`, { open: true }],
    ["PUT", `${base}/name`, { name: "Taken" }],
    ["PUT", `${base}/password`, { password: NEXT }],
    ["POST", `${base}/pin-reset`, { character }],
    ["POST", `${base}/free`, { character }],
    ["DELETE", `${base}/characters/${character}`],
    ["DELETE", base],
    ["GET", `${base}/documents`],
    ["POST", `${base}/documents`],
    ["PUT", `${base}/documents/${document}`],
    ["DELETE", `${base}/documents/${document}`],
    ["GET", `${base}/adventure`],
    ["POST", `${base}/adventure`],
    ["DELETE", `${base}/adventure`],
    ["POST", `${base}/characters/import`],
    ["POST", `/api/admin/character-imports/${reading}/commit`, {}],
    ["DELETE", `/api/admin/character-imports/${reading}`],
  ];
  for (const [method, url, payload] of routes) {
    expect((await call(method, url, mine.gm, payload)).statusCode, `${method} ${url}`).toBe(401);
    expect((await call(method, url, "", payload)).statusCode, `${method} ${url} without a phone`).toBe(401);
  }
  expect((await db.query("SELECT 1 FROM sheet_imports")).rows).toHaveLength(1);
  expect((await lobby(player)).mine).not.toBeNull();
});

test("a manager reaches what concerns their campaign, and nothing of the instance", async () => {
  const { id, gm } = await campaign();
  const reading = crypto.randomUUID();
  await db.query("INSERT INTO sheet_imports (id, campaign_id, characters) VALUES ($1, $2, '[]')", [reading, id]);
  for (const list of ["sheet-profiles", "reference-profiles", "adventure-profiles"]) {
    expect((await call("GET", `/api/admin/${list}`, gm)).statusCode, list).toBe(200);
    expect((await call("GET", `/api/admin/${list}`)).statusCode, list).toBe(401);
  }
  for (const url of [`/api/admin/campaigns/${id}/documents`, `/api/admin/campaigns/${id}`]) {
    expect((await call("GET", url, gm)).statusCode, url).toBe(200);
  }
  expect((await call("POST", `/api/admin/character-imports/${reading}/commit`, gm, {})).statusCode).toBe(200);
  expect((await call("DELETE", `/api/admin/character-imports/${reading}`, gm)).statusCode).toBe(204);
  for (const url of ["/api/admin/campaigns", "/api/admin/invites", "/api/admin/imports"]) {
    expect((await call("GET", url, gm)).statusCode, url).toBe(401);
  }
  expect((await call("DELETE", `/api/admin/campaigns/${id}`, gm)).statusCode).toBe(401);
});

test("a manager without the GM seat changes rules as the admin does, a player does not", async () => {
  const { gm, join } = await campaign();
  const player = await join();
  const put = (cookie: string) => call("PUT", "/api/table/rules/frightened", cookie, { off: true });
  expect((await put(player)).statusCode).toBe(403);
  expect((await put(gm)).statusCode).toBe(204);
  expect((await call("GET", "/api/table/rules/frightened", gm)).json()).toMatchObject({ audience: "player" });
  expect((await call("DELETE", "/api/table/rules/frightened", gm)).statusCode).toBe(204);
});

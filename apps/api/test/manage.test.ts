import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import { createSessions } from "../src/session/service.js";
import type { Importer } from "../src/imports/client.js";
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

const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object, cookie = admin) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

async function campaign() {
  const created = await call("POST", "/api/campaigns", { name: "Demo", systemId: "emberdeep", password: "the lantern road" });
  const table = `hireling_table=${created.cookies.find((c) => c.name === "hireling_table")?.value}`;
  await call("POST", "/api/table/claim", { playerName: "p", newCharacter: { name: "Ash", pools: { "hit-points": 8 } } }, table);
  return { id: created.json().id as string, table };
}

async function campaignWithCode() {
  const made = await campaign();
  const { roomCode } = (await call("GET", `/api/admin/campaigns/${made.id}`)).json() as { roomCode: string };
  return { ...made, roomCode };
}

test("the admin sees who is at a table, takes it to a newer version and clears a PIN", async () => {
  const { id, table } = await campaign();
  await createSystemStore(db).save({ ...definition, conditions: [] });
  const before = (await call("GET", `/api/admin/campaigns/${id}`)).json();
  expect(before).toMatchObject({ version: 1, latest: 2, seats: [{ kind: "player", player: "p", pin: false }] });
  expect((await call("POST", `/api/admin/campaigns/${id}/update`)).json()).toEqual({ version: 2 });
  expect((await call("GET", "/api/table/definition", undefined, table)).json().conditions).toEqual([]);

  const character = before.seats[0].character as string;
  expect((await call("POST", `/api/admin/campaigns/${id}/pin-reset`, { character })).statusCode).toBe(204);
  expect((await call("GET", `/api/admin/campaigns/${id}`, undefined, "")).statusCode).toBe(401);
});

test("deleting a campaign takes its record of play with it", async () => {
  const { id, table } = await campaign();
  expect((await call("DELETE", `/api/admin/campaigns/${id}`, undefined, table)).statusCode).toBe(401);
  expect((await call("DELETE", `/api/admin/campaigns/${id}`)).statusCode).toBe(204);
  expect((await call("GET", "/api/table", undefined, table)).statusCode).toBe(401);
  for (const name of ["events", "seats", "devices", "game_sessions"]) {
    expect((await db.query(`SELECT 1 FROM ${name}`)).rows, name).toEqual([]);
  }
});

test("a player gives their own character a picture, and only a picture", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "hireling-portrait-"));
  const withFiles = await buildApp({ db, imports: { importer: {} as Importer, dataDir } });
  const { table } = await campaign();
  const view = async () => (await withFiles.inject({ url: "/api/table", headers: { cookie: table } })).json();
  const character = (await view()).characters[0].id as string;
  const send = (content: Buffer, cookie = table) =>
    withFiles.inject({
      method: "POST",
      url: `/api/table/characters/${character}/portrait`,
      headers: { cookie, "content-type": "multipart/form-data; boundary=b" },
      payload: Buffer.concat([
        Buffer.from('--b\r\nContent-Disposition: form-data; name="file"; filename="me.png"\r\n\r\n'),
        content,
        Buffer.from("\r\n--b--\r\n"),
      ]),
    });

  expect((await send(Buffer.from("<svg onload=alert(1)>"))).statusCode).toBe(415);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("x")]);
  expect((await send(png, "")).statusCode).toBe(401);
  const { portrait } = (await send(png)).json() as { portrait: string };
  const served = await withFiles.inject({ url: portrait, headers: { cookie: table } });
  expect(served.headers["content-type"]).toBe("image/png");
  expect((await view()).characters[0].portrait).toBe(portrait);
  await send(png);
  expect(await readdir(dataDir)).toHaveLength(1);
  const removed = await withFiles.inject({
    method: "DELETE",
    url: `/api/table/characters/${(await view()).characters[0].id}/portrait`,
    headers: { cookie: table },
  });
  expect(removed.statusCode).toBe(204);
  expect((await view()).characters[0].portrait).toBeUndefined();
  expect(await readdir(dataDir)).toHaveLength(0);
  await withFiles.close();
});

test("campaigns are listed with their system and characters, with or without an importer", async () => {
  const { id } = await campaign();
  expect((await call("GET", "/api/admin/campaigns")).json()).toEqual([
    { id, name: "Demo", roomCode: expect.any(String) },
  ]);
  expect((await call("GET", `/api/admin/campaigns/${id}`)).json()).toMatchObject({
    systemId: "emberdeep",
    characters: [{ name: "Ash", claimed: true, premade: false }],
  });
});

test("deleting a character removes it, its seat and what the record says about it", async () => {
  const { id, table, roomCode } = await campaignWithCode();
  const character = (await call("GET", "/api/table", undefined, table)).json().characters[0].id as string;
  const url = `/api/admin/campaigns/${id}/characters/${character}`;
  const joined = await call("POST", "/api/join", { roomCode });
  const player = `hireling_table=${joined.cookies.find((c) => c.name === "hireling_table")?.value}`;
  expect((await call("DELETE", url, undefined, player)).statusCode).toBe(401);
  expect((await call("DELETE", url)).statusCode).toBe(204);
  expect((await call("GET", "/api/table", undefined, table)).json()).toMatchObject({ mine: null, characters: [] });
  expect((await db.query("SELECT 1 FROM seats")).rows).toEqual([]);
  expect(JSON.stringify((await db.query("SELECT payload FROM events")).rows)).not.toContain("Ash");
  expect((await call("DELETE", url)).statusCode).toBe(404);
});

test("deleting one character leaves the others' sessions, refills and tests as they were", async () => {
  const { id, table, roomCode } = await campaignWithCode();
  const other = `hireling_table=${(await call("POST", "/api/join", { roomCode })).cookies.find((c) => c.name === "hireling_table")?.value}`;
  await call("POST", "/api/table/claim", { playerName: "q", newCharacter: { name: "Birch", pools: { "hit-points": 8 } } }, other);
  const characters = async () => (await call("GET", "/api/table", undefined, table)).json().characters as { id: string; name: string }[];
  const [ash, birch] = await characters();
  const sessions = createSessions(db);
  const sessionId = (await db.query<{ id: string }>("SELECT id FROM game_sessions")).rows[0]?.id as string;
  await sessions.system(sessionId, [
    { type: "session-ended" },
    { type: "session-started", values: [{ character: ash?.id as string, pool: "hit-points", value: 0 }, { character: birch?.id as string, pool: "hit-points", value: 0 }] },
  ]);
  expect((await call("DELETE", `/api/admin/campaigns/${id}/characters/${ash?.id}`)).statusCode).toBe(204);
  const rows = (await db.query<{ type: string }>("SELECT type FROM events WHERE type = 'session-started'")).rows;
  expect(rows).toHaveLength(1);
  expect(JSON.stringify((await db.query("SELECT payload FROM events")).rows)).not.toContain(ash?.id as string);
});

test("the admin renames a campaign", async () => {
  const { id } = await campaign();
  expect((await call("PUT", `/api/admin/campaigns/${id}/name`, { name: "  Embers  " })).statusCode).toBe(204);
  expect((await call("GET", `/api/admin/campaigns/${id}`)).json()).toMatchObject({ name: "Embers" });
  expect((await call("PUT", `/api/admin/campaigns/${id}/name`, { name: "   " })).statusCode).toBe(400);
  const gone = "00000000-0000-4000-8000-000000000000";
  expect((await call("PUT", `/api/admin/campaigns/${gone}/name`, { name: "x" })).statusCode).toBe(404);
});

test("a character a player made does not count as pre-made, also after its seat was freed", async () => {
  const { id } = await campaign();
  const character = (await call("GET", `/api/admin/campaigns/${id}`)).json().characters[0].id as string;
  expect((await call("POST", `/api/admin/campaigns/${id}/free`, { character })).statusCode).toBe(204);
  expect((await call("GET", `/api/admin/campaigns/${id}`)).json().characters).toMatchObject([
    { premade: false },
  ]);
});

import type { FastifyInstance } from "fastify";
import { beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import { migrate, MIGRATIONS } from "../src/db/migrations.js";
import { createSystemStore } from "../src/systems/store.js";
import { emptyDb, testDb } from "./helpers.js";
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

const call = (method: "GET" | "POST" | "DELETE", url: string, payload?: object, cookie = admin) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
const invite = async () => (await call("POST", "/api/admin/invites", {})).json().invite as string;
const listed = async () => (await call("GET", "/api/admin/invites")).json() as { id: string; expiresAt: string }[];
const start = (code: string) => call("POST", "/api/campaigns", { name: "Demo", systemId: "emberdeep", password: "the lantern road", invite: code }, "");

test("only the admin lists or revokes invite codes", async () => {
  await invite();
  const [one] = await listed();
  expect((await call("GET", "/api/admin/invites", undefined, "")).statusCode).toBe(401);
  expect((await call("DELETE", `/api/admin/invites/${one?.id}`, undefined, "")).statusCode).toBe(401);
  expect(await listed()).toHaveLength(1);
});

test("the list never holds a code or anything it could be guessed from", async () => {
  const code = await invite();
  const response = await call("GET", "/api/admin/invites");
  const [entry] = response.json() as object[];
  expect(Object.keys(entry ?? {}).sort()).toEqual(["expiresAt", "id"]);
  const { rows } = await db.query<{ code_hash: string }>("SELECT code_hash FROM invites");
  expect(response.body).not.toContain(rows[0]?.code_hash);
  expect(response.body).not.toContain(code);
});

test("used and expired codes are not listed", async () => {
  const code = await invite();
  await invite();
  expect((await start(code)).statusCode).toBe(201);
  expect(await listed()).toHaveLength(1);
  await db.query("UPDATE invites SET expires_at = now() - interval '1 minute'");
  expect(await listed()).toEqual([]);
});

test("a revoked code starts no campaign, and the others still do", async () => {
  const [gone, kept] = [await invite(), await invite()];
  const before = await listed();
  const goneRow = (await db.query<{ id: string }>("SELECT id FROM invites ORDER BY expires_at LIMIT 1")).rows[0];
  expect(before).toHaveLength(2);
  expect((await call("DELETE", `/api/admin/invites/${goneRow?.id}`)).statusCode).toBe(204);
  expect((await call("DELETE", `/api/admin/invites/${goneRow?.id}`)).statusCode).toBe(404);
  expect((await start(gone)).statusCode).toBe(403);
  expect((await start(kept)).statusCode).toBe(201);
});

test("revoking is rate limited, and only takes an id", async () => {
  expect((await call("DELETE", "/api/admin/invites/not-an-id")).statusCode).toBe(400);
  const statuses = [];
  for (let i = 0; i < 31; i++) statuses.push((await call("DELETE", `/api/admin/invites/${crypto.randomUUID()}`)).statusCode);
  expect(statuses.at(-1)).toBe(429);
});

test("an invite made before codes had an id gets one and still works", async () => {
  const old = await emptyDb();
  await old.exec("CREATE TABLE schema_migrations (id integer PRIMARY KEY)");
  for (const migration of MIGRATIONS.filter((m) => m.id < 23)) {
    await old.exec(migration.sql);
    await old.query("INSERT INTO schema_migrations (id) VALUES ($1)", [migration.id]);
  }
  await old.query("INSERT INTO invites (code_hash, expires_at) VALUES ('a', now()), ('b', now())");
  await migrate(old);
  const { rows } = await old.query<{ id: string }>("SELECT id FROM invites");
  expect(new Set(rows.map((row) => row.id)).size).toBe(2);
});

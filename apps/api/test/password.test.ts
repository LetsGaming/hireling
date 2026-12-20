import type { FastifyInstance } from "fastify";
import { beforeEach, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

let db: Db;
let app: FastifyInstance;
const password = "correct horse battery";
const next = "another staple lantern";

beforeEach(async () => {
  db = await testDb();
  app = await buildApp({ db });
});

type Reply = { cookies: { name: string; value: string }[] };
const cookiesOf = (response: Reply) => response.cookies.map((c) => `${c.name}=${c.value}`).join("; ");
const post = (url: string, payload: object, cookie = "") =>
  app.inject({ method: "POST", url, payload, headers: { cookie } });
const signedIn = async (cookie: string) =>
  (await app.inject({ url: "/api/admin/state", headers: { cookie } })).json().signedIn as boolean;
const change = (cookie: string, body: object = { current: password, password: next }) =>
  post("/api/admin/password", body, cookie);

async function claimed() {
  const code = (await createAdminAuth(db).issueSetupCode()) as string;
  return cookiesOf(await post("/api/admin/setup", { code, password }));
}

test("only a signed-in admin changes the password", async () => {
  await claimed();
  expect((await change("")).statusCode).toBe(401);
  expect((await change("hireling_admin=made-up")).statusCode).toBe(401);
  expect((await post("/api/admin/login", { password })).statusCode).toBe(204);
});

test("the change ends every other sign-in and keeps this one", async () => {
  const here = await claimed();
  const there = cookiesOf(await post("/api/admin/login", { password }));
  expect((await change(here)).statusCode).toBe(204);
  expect(await signedIn(here)).toBe(true);
  expect(await signedIn(there)).toBe(false);
  expect((await db.query("SELECT 1 FROM admin_devices")).rows).toHaveLength(1);
  expect((await post("/api/admin/login", { password })).statusCode).toBe(401);
  expect((await post("/api/admin/login", { password: next })).statusCode).toBe(204);
});

test("the change ends the invite codes and GM handover codes that were not used", async () => {
  const here = await claimed();
  await db.query("INSERT INTO invites (code_hash, expires_at) VALUES ('h', now() + interval '1 day')");
  await createSystemStore(db).save(definition);
  const started = await post("/api/campaigns", { name: "Demo", systemId: "emberdeep" }, here);
  expect(started.statusCode).toBe(201);
  await db.query(
    "INSERT INTO gm_handovers (campaign_id, code_hash, expires_at) SELECT id, 'g', now() + interval '1 hour' FROM campaigns",
  );
  const left = async () =>
    (await db.query("SELECT code_hash FROM invites UNION ALL SELECT code_hash FROM gm_handovers")).rows.length;
  await change(here, { current: "not the password", password: next });
  expect(await left()).toBe(2);
  expect((await change(here)).statusCode).toBe(204);
  expect(await left()).toBe(0);
});

test("a wrong current password changes nothing and is counted", async () => {
  const here = await claimed();
  const wrong = { current: "not the password", password: next };
  expect((await change(here, wrong)).statusCode).toBe(403);
  for (let i = 0; i < 3; i++) await change(here, wrong);
  const locked = await change(here);
  expect(locked.statusCode).toBe(429);
  expect(locked.headers["retry-after"]).toBeDefined();
  expect(await signedIn(here)).toBe(true);
});

test("the new password follows the rules of setup", async () => {
  const here = await claimed();
  expect((await change(here, { current: password, password: "short" })).statusCode).toBe(400);
  expect((await change(here, { password: next })).statusCode).toBe(400);
});

test("changing the password is rate limited", async () => {
  const here = await claimed();
  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push((await change(here, { current: password, password: "x".repeat(3) })).statusCode);
  expect(statuses.at(-1)).toBe(429);
});

test("the reset command still works after a change", async () => {
  const here = await claimed();
  await change(here);
  const code = await createAdminAuth(db).reset();
  expect(await signedIn(here)).toBe(false);
  expect((await post("/api/admin/setup", { code, password })).statusCode).toBe(204);
});

test("a new password equal to the current one is refused and ends nothing", async () => {
  const here = await claimed();
  const there = cookiesOf(await post("/api/admin/login", { password }));
  const refused = await change(here, { current: password, password });
  expect(refused.statusCode).toBe(400);
  expect(refused.json().error).toContain("same as the current one");
  expect(await signedIn(there)).toBe(true);
});

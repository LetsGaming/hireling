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

async function campaign() {
  const created = await call("POST", "/api/campaigns", { name: "Demo", systemId: "emberdeep" });
  const table = `hireling_table=${created.cookies.find((c) => c.name === "hireling_table")?.value}`;
  await call("POST", "/api/table/claim", { playerName: "p", newCharacter: { name: "Ash", pools: { "hit-points": 8 } } }, table);
  return { id: created.json().id as string, table };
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
  expect((await call("GET", `/api/admin/campaigns/${id}`, undefined, table)).statusCode).toBe(401);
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

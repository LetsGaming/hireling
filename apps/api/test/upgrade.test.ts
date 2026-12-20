import { expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { digest, newToken } from "../src/auth/secrets.js";
import { migrate, MIGRATIONS } from "../src/db/migrations.js";
import { createEventStore } from "../src/events/store.js";
import { replay, type SessionEvent } from "../src/session/state.js";
import { checkDefinitions } from "../src/systems/check.js";
import { TABLE_COOKIE } from "../src/table/routes.js";
import { emptyDb } from "./helpers.js";
import { definition } from "./session-fixtures.js";

/** A database as migration 1 left it, holding a campaign with one seated player. */
async function firstRelease(body: unknown) {
  const db = await emptyDb();
  const [first] = MIGRATIONS;
  await db.exec(first?.sql ?? "");
  await db.exec("CREATE TABLE schema_migrations (id integer PRIMARY KEY); INSERT INTO schema_migrations VALUES (1)");

  const [campaign, session, seat] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const token = newToken();
  await db.query("INSERT INTO systems (id, name) VALUES ('d20', 'Invented')");
  await db.query("INSERT INTO definitions (system_id, version, body) VALUES ('d20', 1, $1::jsonb)", [
    JSON.stringify(body),
  ]);
  await db.query(
    `INSERT INTO campaigns (id, name, system_id, definition_version, room_code)
     VALUES ($1, 'Old campaign', 'd20', 1, 'OLDCODE')`,
    [campaign],
  );
  await db.query("INSERT INTO game_sessions (id, campaign_id, number) VALUES ($1, $2, 1)", [session, campaign]);
  await db.query(
    "INSERT INTO seats (id, campaign_id, kind, character_id, display_name) VALUES ($1, $2, 'player', $3, 'Ada')",
    [seat, campaign, crypto.randomUUID()],
  );
  await db.query("INSERT INTO devices (token_hash, campaign_id, seat_id) VALUES ($1, $2, $3)", [
    digest(token),
    campaign,
    seat,
  ]);
  const event = { type: "shared-pool-added", pool: "resolve-dice", value: 3, max: 5 };
  await db.query("INSERT INTO events (session_id, position, type, payload) VALUES ($1, 1, $2, $3::jsonb)", [
    session,
    event.type,
    JSON.stringify(event),
  ]);
  await db.query("UPDATE game_sessions SET next_position = 2 WHERE id = $1", [session]);
  return { db, cookie: `${TABLE_COOKIE}=${token}` };
}

const stored = async (db: Awaited<ReturnType<typeof emptyDb>>) =>
  (
    await db.query(
      `SELECT c.name, d.body, e.payload FROM campaigns c
       JOIN definitions d ON d.system_id = c.system_id AND d.version = c.definition_version
       JOIN game_sessions s ON s.campaign_id = c.id JOIN events e ON e.session_id = s.id`,
    )
  ).rows;

test("a database from the first migration upgrades with its campaign", async () => {
  const { db, cookie } = await firstRelease(definition);
  const before = await stored(db);

  await migrate(db);
  const reports: string[] = [];
  await checkDefinitions(db, (line) => reports.push(line));

  expect(reports).toEqual([]);
  expect(await stored(db)).toEqual(before);
  const applied = await db.query<{ id: number }>("SELECT id FROM schema_migrations ORDER BY id");
  expect(applied.rows.map((row) => row.id)).toEqual(MIGRATIONS.map((m) => m.id));
  const app = await buildApp({ db });
  const table = await app.inject({ url: "/api/table", headers: { cookie } });
  expect(table.statusCode).toBe(200);
  expect(table.body).toContain("Old campaign");
  expect((await app.inject({ url: "/api/table/journal", headers: { cookie } })).statusCode).toBe(200);
});

test("a definition the schema no longer accepts is reported and kept", async () => {
  const old = { ...definition, system: { ...definition.system, schemaVersion: "-1" } };
  const { db } = await firstRelease(old);
  const before = await stored(db);
  await migrate(db);

  const reports: string[] = [];
  await checkDefinitions(db, (line) => reports.push(line));

  expect(reports).toHaveLength(1);
  expect(reports[0]).toMatch(/system "d20" version 1 .*\/system\/schemaVersion.*Campaigns on this version: 1\./);
  expect(await stored(db)).toEqual(before);
  expect((await (await buildApp({ db })).inject("/api/health")).statusCode).toBe(200);
});

test("facts a scene set up by itself are no longer facts unless told or reworded; the GM's own stay", async () => {
  const db = await emptyDb();
  await db.exec("CREATE TABLE schema_migrations (id integer PRIMARY KEY)");
  for (const { id, sql } of MIGRATIONS.filter((m) => m.id <= 21)) {
    await db.exec(sql);
    await db.query("INSERT INTO schema_migrations (id) VALUES ($1)", [id]);
  }
  const [campaign, session, gm] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  await db.query("INSERT INTO systems (id, name) VALUES ('d20', 'Invented')");
  await db.query("INSERT INTO definitions (system_id, version, body) VALUES ('d20', 1, $1::jsonb)", [
    JSON.stringify(definition),
  ]);
  await db.query(
    `INSERT INTO campaigns (id, name, system_id, definition_version, room_code)
     VALUES ($1, 'Old campaign', 'd20', 1, 'OLDCODE')`,
    [campaign],
  );
  await db.query("INSERT INTO game_sessions (id, campaign_id, number) VALUES ($1, $2, 1)", [session, campaign]);
  let position = 0;
  const record = (actor: string | null, event: { type: string; [key: string]: unknown }) =>
    db.query("INSERT INTO events (session_id, position, actor, type, payload) VALUES ($1, $2, $3, $4, $5::jsonb)", [
      session,
      ++position,
      actor,
      event.type,
      JSON.stringify(event),
    ]);
  const fact = (id: string) => ({ type: "fact-added", id, text: id, to: [] });
  for (const id of ["untouched", "revealed", "reworded"]) await record(null, fact(id));
  await record(gm, fact("typed"));
  await record(gm, { type: "fact-revealed", fact: "revealed", to: [gm] });
  await record(gm, { type: "fact-edited", fact: "reworded", text: "reworded by hand" });

  await migrate(db);

  const events = await createEventStore(db).readEffective(session);
  const state = replay(events.map((event) => event.payload as SessionEvent));
  expect(Object.keys(state.facts).sort()).toEqual(["revealed", "reworded", "typed"]);
  // Nothing is erased.
  const { rows } = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM events WHERE payload->>'id' = 'untouched'");
  expect(rows[0]?.count).toBe(1);
});

test("an upgraded campaign keeps its seated GM, and loses the PIN, the codes and the creator's right", async () => {
  const db = await emptyDb();
  await db.exec("CREATE TABLE schema_migrations (id integer PRIMARY KEY)");
  for (const { id, sql } of MIGRATIONS.filter((m) => m.id <= 24)) {
    await db.exec(sql);
    await db.query("INSERT INTO schema_migrations (id) VALUES ($1)", [id]);
  }
  const [campaign, session, seat] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const token = newToken();
  await db.query("INSERT INTO systems (id, name) VALUES ('d20', 'Invented')");
  await db.query("INSERT INTO definitions (system_id, version, body) VALUES ('d20', 1, $1::jsonb)", [
    JSON.stringify(definition),
  ]);
  await db.query(
    `INSERT INTO campaigns (id, name, system_id, definition_version, room_code, owner_device)
     VALUES ($1, 'Old campaign', 'd20', 1, 'OLDCODE', $2)`,
    [campaign, digest(token)],
  );
  await db.query("INSERT INTO game_sessions (id, campaign_id, number) VALUES ($1, $2, 1)", [session, campaign]);
  await db.query("INSERT INTO seats (id, campaign_id, kind, display_name, pin_hash) VALUES ($1, $2, 'gm', 'Gwen', 'x.y')", [
    seat,
    campaign,
  ]);
  await db.query("INSERT INTO devices (token_hash, campaign_id, seat_id) VALUES ($1, $2, $3)", [digest(token), campaign, seat]);
  await db.query("INSERT INTO gm_handovers (campaign_id, code_hash, expires_at) VALUES ($1, 'h', now())", [campaign]);

  await migrate(db);

  expect((await db.query("SELECT pin_hash FROM seats")).rows).toEqual([{ pin_hash: null }]);
  await expect(db.query("SELECT 1 FROM gm_handovers")).rejects.toThrow();
  await expect(db.query("SELECT owner_device FROM campaigns")).rejects.toThrow();
  const app = await buildApp({ db });
  const headers = { cookie: `${TABLE_COOKIE}=${token}` };
  const lobby = (await app.inject({ url: "/api/table", headers })).json();
  expect(lobby).toMatchObject({ mine: seat, manages: false, hasPassword: false });
  // The seated GM keeps what the seat gave them.
  const rule = { method: "PUT" as const, url: "/api/table/rules/frightened", headers, payload: { off: true } };
  expect((await app.inject(rule)).statusCode).toBe(204);
  expect((await app.inject({ url: `/api/admin/campaigns/${campaign}`, headers })).statusCode).toBe(401);
});

test("a database from before character drafts upgrades and keeps one", async () => {
  const db = await emptyDb();
  await db.exec("CREATE TABLE schema_migrations (id integer PRIMARY KEY)");
  for (const { id, sql } of MIGRATIONS.filter((m) => m.id <= 26)) {
    await db.exec(sql);
    await db.query("INSERT INTO schema_migrations (id) VALUES ($1)", [id]);
  }
  const campaign = crypto.randomUUID();
  const token = newToken();
  await db.query("INSERT INTO systems (id, name) VALUES ('d20', 'Invented')");
  await db.query("INSERT INTO definitions (system_id, version, body) VALUES ('d20', 1, $1::jsonb)", [
    JSON.stringify(definition),
  ]);
  await db.query(
    "INSERT INTO campaigns (id, name, system_id, definition_version, room_code) VALUES ($1, 'Old', 'd20', 1, 'OLDCODE')",
    [campaign],
  );
  await db.query("INSERT INTO game_sessions (id, campaign_id, number) VALUES ($1, $2, 1)", [crypto.randomUUID(), campaign]);
  await db.query("INSERT INTO devices (token_hash, campaign_id) VALUES ($1, $2)", [digest(token), campaign]);

  await migrate(db);

  const app = await buildApp({ db });
  const headers = { cookie: `${TABLE_COOKIE}=${token}` };
  const saved = await app.inject({ method: "PUT", url: "/api/table/draft", headers, payload: { name: "Ash" } });
  expect(saved.statusCode).toBe(200);
});

import { beforeEach, describe, expect, test } from "vitest";
import type { Db } from "../src/db/db.js";
import { migrate } from "../src/db/migrations.js";
import { createEventStore, type EventStore, UnknownSessionError } from "../src/events/store.js";
import { seedSession, testDb } from "./helpers.js";

let db: Db;
let store: EventStore;
let session: string;
const id = () => crypto.randomUUID();
const change = (value: number) => ({ type: "pool-changed", payload: { delta: value } });

beforeEach(async () => {
  db = await testDb();
  store = createEventStore(db);
  session = await seedSession(db);
});

describe("event store", () => {
  test("appends in order and reads from a position", async () => {
    await store.append(session, id(), null, [change(1), change(2)]);
    await store.append(session, id(), null, [change(3)]);
    expect((await store.read(session, 1)).map((e) => e.position)).toEqual([2, 3]);
  });

  test("applies a repeated command once", async () => {
    const command = id();
    const first = await store.append(session, command, null, [change(1)]);
    const again = await store.append(session, command, null, [change(1)]);
    expect(again).toEqual({ positions: first.positions, replayed: true });
    expect(await store.read(session)).toHaveLength(1);
  });

  test("gives concurrent writers distinct positions", async () => {
    await Promise.all(Array.from({ length: 10 }, (_, i) => store.append(session, id(), null, [change(i)])));
    expect((await store.read(session)).map((e) => e.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  test("undoes by compensating, keeping the history", async () => {
    await store.append(session, id(), null, [change(1), change(2)]);
    await store.undo(session, id(), null, 1);
    expect((await store.readEffective(session)).map((e) => e.position)).toEqual([2]);
    expect(await store.read(session)).toHaveLength(3);
  });

  test("returns the newest snapshot", async () => {
    await store.saveSnapshot(session, 1, { v: 1 });
    await store.saveSnapshot(session, 5, { v: 5 });
    expect(await store.latestSnapshot(session)).toEqual({ position: 5, state: { v: 5 } });
  });

  test("erases content permanently, including later snapshots", async () => {
    await store.append(session, id(), null, [{ type: "note-added", payload: { text: "private" } }, change(1)]);
    await store.saveSnapshot(session, 2, { notes: ["private"] });
    await store.erase(session, [1]);
    expect(JSON.stringify(await store.read(session))).not.toContain("private");
    expect(await store.latestSnapshot(session)).toBeNull();
  });

  test("rejects an unknown session", async () => {
    await expect(store.append(id(), id(), null, [change(1)])).rejects.toThrow(UnknownSessionError);
  });
});

test("migrations run again without effect and refuse a newer database", async () => {
  await migrate(db);
  await db.query("INSERT INTO schema_migrations (id) VALUES (999)");
  await expect(migrate(db)).rejects.toThrow(/newer version/);
});

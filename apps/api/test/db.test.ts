import { expect, test } from "vitest";
import { connectPostgres } from "../src/db/db.js";

const url = process.env.TEST_DATABASE_URL ?? "";

test.skipIf(!url)("outlives the server ending its connections", async () => {
  const db = connectPostgres(url);
  const other = connectPostgres(url);
  const pid = "SELECT pg_backend_pid() AS pid";
  const end = async (backend: number) => {
    await other.query("SELECT pg_terminate_backend($1)", [backend]);
    await new Promise((resolve) => setTimeout(resolve, 200));
  };

  // Idle in the pool.
  const { rows } = await db.query<{ pid: number }>(pid);
  await end(Number(rows[0]?.pid));
  expect((await db.query("SELECT 1 AS one")).rows).toEqual([{ one: 1 }]);

  // Checked out, between two statements of a transaction.
  await expect(
    db.transaction(async (tx) => {
      const held = await tx.query<{ pid: number }>(pid);
      await end(Number(held.rows[0]?.pid));
      await tx.query("SELECT 1");
    }),
  ).rejects.toThrow();
  expect((await db.query("SELECT 1 AS one")).rows).toEqual([{ one: 1 }]);

  await db.close();
  await other.close();
});

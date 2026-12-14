import { PGlite } from "@electric-sql/pglite";
import { connectPostgres, type Db, type Tx } from "../src/db/db.js";
import { migrate } from "../src/db/migrations.js";

/**
 * A migrated, empty database. Uses PostgreSQL compiled to WebAssembly, or the server named by
 * TEST_DATABASE_URL, where each call gets its own schema.
 */
export async function emptyDb(): Promise<Db> {
  const url = process.env.TEST_DATABASE_URL;
  return url ? serverDb(url) : liteDb(new PGlite());
}

export async function testDb(): Promise<Db> {
  const db = await emptyDb();
  await migrate(db);
  return db;
}

async function serverDb(url: string): Promise<Db> {
  const schema = `test_${crypto.randomUUID().replaceAll("-", "")}`;
  const setup = connectPostgres(url);
  await setup.exec(`CREATE SCHEMA ${schema}`);
  await setup.close();
  const scoped = new URL(url);
  scoped.searchParams.set("options", `-c search_path=${schema}`);
  return connectPostgres(scoped.toString());
}

function liteDb(lite: PGlite): Db {
  const wrap = (source: Pick<PGlite, "query" | "exec">): Tx => ({
    query: async <Row>(sql: string, params: unknown[] = []) => {
      const result = await source.query<Row>(sql, params);
      return { rows: result.rows };
    },
    exec: async (sql) => {
      await source.exec(sql);
    },
  });
  return {
    ...wrap(lite),
    transaction: (work) => lite.transaction((tx) => work(wrap(tx as unknown as PGlite))),
    close: () => lite.close(),
  };
}

export async function seedSession(db: Db): Promise<string> {
  const campaign = crypto.randomUUID();
  const session = crypto.randomUUID();
  await db.query("INSERT INTO systems (id, name) VALUES ('s', 's') ON CONFLICT DO NOTHING");
  await db.query("INSERT INTO definitions (system_id, version, body) VALUES ('s', 1, '{}') ON CONFLICT DO NOTHING");
  await db.query(
    "INSERT INTO campaigns (id, name, system_id, definition_version, room_code) VALUES ($1, 'c', 's', 1, $2)",
    [campaign, campaign.slice(0, 8)],
  );
  await db.query("INSERT INTO game_sessions (id, campaign_id, number) VALUES ($1, $2, 1)", [session, campaign]);
  return session;
}

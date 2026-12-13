import type { Db } from "./db.js";

/** Append only. A released migration is never edited. */
export const MIGRATIONS: ReadonlyArray<{ id: number; sql: string }> = [
  {
    id: 1,
    sql: `
CREATE TABLE systems (
  id text PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE definitions (
  system_id text NOT NULL REFERENCES systems ON DELETE CASCADE,
  version integer NOT NULL,
  body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (system_id, version)
);
CREATE TABLE admin (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  password_hash text NOT NULL,
  failed_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE setup_code (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  code_hash text NOT NULL
);
CREATE TABLE admin_sessions (
  token_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE TABLE campaigns (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  system_id text NOT NULL,
  definition_version integer NOT NULL,
  room_code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (system_id, definition_version) REFERENCES definitions
);
CREATE TABLE seats (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES campaigns ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('player', 'gm')),
  character_id uuid,
  display_name text NOT NULL,
  pin_hash text,
  failed_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz
);
CREATE TABLE devices (
  token_hash text PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES campaigns ON DELETE CASCADE,
  seat_id uuid REFERENCES seats ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE game_sessions (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES campaigns ON DELETE CASCADE,
  number integer NOT NULL,
  next_position bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, number)
);
CREATE TABLE commands (
  session_id uuid NOT NULL REFERENCES game_sessions ON DELETE CASCADE,
  command_id uuid NOT NULL,
  positions bigint[] NOT NULL,
  PRIMARY KEY (session_id, command_id)
);
CREATE TABLE events (
  session_id uuid NOT NULL REFERENCES game_sessions ON DELETE CASCADE,
  position bigint NOT NULL,
  actor uuid,
  type text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, position)
);
CREATE TABLE snapshots (
  session_id uuid NOT NULL REFERENCES game_sessions ON DELETE CASCADE,
  position bigint NOT NULL,
  state jsonb NOT NULL,
  PRIMARY KEY (session_id, position)
);
CREATE TABLE assets (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES campaigns ON DELETE CASCADE,
  version integer NOT NULL,
  kind text NOT NULL,
  name text NOT NULL,
  audience text NOT NULL CHECK (audience IN ('player', 'gm')),
  body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE files (
  id uuid PRIMARY KEY,
  system_id text REFERENCES systems ON DELETE CASCADE,
  campaign_id uuid REFERENCES campaigns ON DELETE CASCADE,
  kind text NOT NULL,
  name text NOT NULL,
  path text NOT NULL,
  sha256 text NOT NULL,
  audience text NOT NULL CHECK (audience IN ('player', 'gm')),
  created_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
  {
    id: 2,
    sql: `
CREATE TABLE admin_devices (
  token_hash text PRIMARY KEY,
  failed_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz
);
`,
  },
];

export async function migrate(db: Db): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY)");
  const { rows } = await db.query<{ id: number }>("SELECT id FROM schema_migrations");
  const applied = new Set(rows.map((row) => row.id));
  const newest = MIGRATIONS.at(-1)?.id ?? 0;
  if (rows.some((row) => row.id > newest)) {
    throw new Error("The database was written by a newer version of the application.");
  }
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(migration.sql);
      await tx.query("INSERT INTO schema_migrations (id) VALUES ($1)", [migration.id]);
    });
  }
}

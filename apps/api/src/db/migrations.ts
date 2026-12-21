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
  {
    id: 3,
    sql: `
CREATE TABLE import_jobs (
  id uuid PRIMARY KEY,
  profile text NOT NULL,
  importer_job_id text NOT NULL,
  path text NOT NULL,
  sha256 text NOT NULL,
  status text NOT NULL,
  steps jsonb NOT NULL,
  error text,
  system jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE draft_entries (
  job_id uuid NOT NULL REFERENCES import_jobs ON DELETE CASCADE,
  list text NOT NULL,
  id text NOT NULL,
  confidence text NOT NULL,
  reason text,
  page integer,
  audience text NOT NULL,
  status text NOT NULL,
  edited boolean NOT NULL,
  body jsonb NOT NULL,
  PRIMARY KEY (job_id, list, id)
);
CREATE TABLE entry_edits (
  system_id text NOT NULL,
  list text NOT NULL,
  id text NOT NULL,
  body jsonb NOT NULL,
  PRIMARY KEY (system_id, list, id)
);
`,
  },
  {
    id: 4,
    sql: "ALTER TABLE import_jobs ADD COLUMN player_path text;",
  },
  {
    id: 5,
    sql: "ALTER TABLE import_jobs ADD COLUMN file_name text;",
  },
  {
    id: 6,
    sql: `
CREATE TABLE invites (
  code_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX seats_one_per_character ON seats (campaign_id, character_id) WHERE character_id IS NOT NULL;
CREATE UNIQUE INDEX seats_one_gm ON seats (campaign_id) WHERE kind = 'gm';
ALTER TABLE campaigns ADD COLUMN owner_device text;
`,
  },
  {
    id: 7,
    sql: `
CREATE TABLE sheet_imports (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES campaigns ON DELETE CASCADE,
  characters jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
  {
    id: 8,
    sql: `
CREATE TABLE rule_overrides (
  campaign_id uuid NOT NULL REFERENCES campaigns ON DELETE CASCADE,
  entry_id text NOT NULL,
  off boolean NOT NULL DEFAULT false,
  body jsonb,
  PRIMARY KEY (campaign_id, entry_id)
);
`,
  },
  {
    id: 9,
    sql: `ALTER TABLE draft_entries ADD COLUMN position integer;`,
  },
  {
    id: 10,
    sql: `ALTER TABLE import_jobs ADD COLUMN seeded_version integer;`,
  },
  {
    id: 11,
    sql: `
ALTER TABLE import_jobs DROP COLUMN seeded_version;
-- Every version an import was saved as: saving again must not take an earlier version's book away.
CREATE TABLE seeds (
  system_id text NOT NULL,
  version integer NOT NULL,
  job_id uuid NOT NULL REFERENCES import_jobs ON DELETE CASCADE,
  PRIMARY KEY (system_id, version)
);
`,
  },
  {
    id: 12,
    sql: `
CREATE TABLE gm_handovers (
  campaign_id uuid PRIMARY KEY REFERENCES campaigns ON DELETE CASCADE,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL
);
`,
  },
  {
    id: 13,
    sql: `
CREATE TABLE adventures (
  campaign_id uuid PRIMARY KEY REFERENCES campaigns ON DELETE CASCADE,
  body jsonb NOT NULL
);
`,
  },
  {
    id: 14,
    sql: `
ALTER TABLE campaigns ADD COLUMN setting_closed boolean NOT NULL DEFAULT false;
ALTER TABLE import_jobs ADD COLUMN player_path_no_setting text;
`,
  },
  {
    id: 15,
    sql: `
CREATE TABLE reference_documents (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES campaigns ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('setting', 'variant')),
  name text NOT NULL,
  sections jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reference_documents_campaign ON reference_documents (campaign_id);
`,
  },
  {
    id: 16,
    sql: `
ALTER TABLE reference_documents ADD COLUMN secret uuid NOT NULL DEFAULT gen_random_uuid();
`,
  },
  {
    id: 17,
    sql: `
CREATE TABLE book_profiles (
  id text PRIMARY KEY,
  name text NOT NULL,
  content text NOT NULL
);
`,
  },
  {
    // Positions count everything that happens, so a phone names an event by this instead.
    id: 18,
    sql: `
ALTER TABLE events ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
`,
  },
  {
    // Who first took a seat: only that phone may give it its first PIN.
    id: 19,
    sql: `
ALTER TABLE seats ADD COLUMN first_device text;
UPDATE seats SET first_device = (SELECT token_hash FROM devices WHERE devices.seat_id = seats.id LIMIT 1);
`,
  },
  {
    // The holder's own guesses are counted apart, so that others cannot lock them out, nor they guess freely.
    id: 20,
    sql: `
ALTER TABLE seats ADD COLUMN holder_failed_count integer NOT NULL DEFAULT 0;
ALTER TABLE seats ADD COLUMN holder_locked_until timestamptz;
`,
  },
  {
    // Who saved a name, so that only they or the GM can remove it.
    id: 21,
    sql: `
ALTER TABLE assets ADD COLUMN seat_id uuid;
`,
  },
  {
    // Setting up an adventure scene used to make facts of its text, with no sender. Those nobody was told and
    // nobody reworded are no longer the GM's choice to reveal. Their content stays in the row.
    id: 22,
    sql: `
UPDATE events AS prepared SET type = 'removed'
WHERE prepared.type = 'fact-added' AND prepared.actor IS NULL AND prepared.payload->'to' = '[]'::jsonb
  AND NOT EXISTS (
    SELECT 1 FROM events later
    WHERE later.session_id = prepared.session_id AND later.type IN ('fact-revealed', 'fact-edited')
      AND later.payload->>'fact' = prepared.payload->>'id'
  );
`,
  },
  {
    // A name for an invite that is not its code or the code's hash, so that the admin can revoke one.
    id: 23,
    sql: "ALTER TABLE invites ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();",
  },
  {
    // A deleted profile must not leave its imports named by an id.
    id: 24,
    sql: `
ALTER TABLE import_jobs ADD COLUMN profile_name text;
UPDATE import_jobs j SET profile_name = p.name FROM book_profiles p WHERE p.id = j.profile;
`,
  },
  {
    // A campaign is run with its own password. A phone that entered it once counts its failures itself.
    id: 25,
    sql: `
ALTER TABLE campaigns ADD COLUMN gm_password_hash text;
ALTER TABLE campaigns ADD COLUMN gm_failed_count integer NOT NULL DEFAULT 0;
ALTER TABLE campaigns ADD COLUMN gm_locked_until timestamptz;
ALTER TABLE campaigns DROP COLUMN owner_device;
ALTER TABLE devices ADD COLUMN manages boolean NOT NULL DEFAULT false;
ALTER TABLE devices ADD COLUMN gm_known boolean NOT NULL DEFAULT false;
ALTER TABLE devices ADD COLUMN gm_failed_count integer NOT NULL DEFAULT 0;
ALTER TABLE devices ADD COLUMN gm_locked_until timestamptz;
DROP TABLE gm_handovers;
UPDATE seats SET pin_hash = NULL WHERE kind = 'gm';
`,
  },
  {
    // A phone holds one device per campaign. A removed one stays, so that a return is the same phone.
    id: 26,
    sql: `
ALTER TABLE devices ADD COLUMN phone_hash text;
ALTER TABLE devices ADD COLUMN removed boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX devices_phone ON devices (phone_hash, campaign_id);
`,
  },
  {
    // A character being typed in. It stays out of the record of play, so that no view can hold it.
    id: 27,
    sql: `
CREATE TABLE character_drafts (
  campaign_id uuid NOT NULL REFERENCES campaigns ON DELETE CASCADE,
  phone_hash text NOT NULL,
  body jsonb NOT NULL,
  portrait_id uuid,
  PRIMARY KEY (campaign_id, phone_hash)
);
`,
  },
  {
    // The goal kind and the card values without a table are not entries, so an import keeps them beside its entries.
    id: 28,
    sql: `
ALTER TABLE import_jobs ADD COLUMN goal jsonb;
ALTER TABLE import_jobs ADD COLUMN missing_goal_values jsonb;
`,
  },
  {
    // The book's pictures, each in the rule entry it stands in. The files are named by both ids.
    id: 29,
    sql: `
ALTER TABLE import_jobs ADD COLUMN public_images boolean NOT NULL DEFAULT false;
CREATE TABLE book_pictures (
  id uuid PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES import_jobs ON DELETE CASCADE,
  entry text NOT NULL,
  number integer NOT NULL,
  page integer NOT NULL,
  width integer NOT NULL,
  height integer NOT NULL
);
CREATE INDEX book_pictures_entry ON book_pictures (job_id, entry);
`,
  },
];

export async function migrate(db: Db): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY)");
  const { rows } = await db.query<{ id: number }>("SELECT id FROM schema_migrations");
  const applied = new Set(rows.map((row) => row.id));
  const newest = Math.max(...MIGRATIONS.map((m) => m.id));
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

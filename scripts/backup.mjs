// Saves the database and the books volume of a Compose instance into one archive, and restores it.
//   node scripts/backup.mjs backup [file] [compose options]
//   node scripts/backup.mjs restore <file> [--force] [compose options]
// Compose options: -p <project>, -f <compose file>, --env-file <file>, --project-directory <dir>.
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdtempSync, openSync, readSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    project: { type: "string", short: "p" },
    file: { type: "string", short: "f", multiple: true },
    "env-file": { type: "string", multiple: true },
    "project-directory": { type: "string" },
    force: { type: "boolean" },
  },
});
const [command, archive] = positionals;

const globals = [
  ...(values.project ? ["-p", values.project] : []),
  ...(values.file ?? []).flatMap((file) => ["-f", file]),
  ...(values["env-file"] ?? []).flatMap((file) => ["--env-file", file]),
  ...(values["project-directory"] ? ["--project-directory", values["project-directory"]] : []),
];

class Failure extends Error {}

/**
 * `input` and `output` are file paths that the command reads from and writes to.
 * `shown` sends what the command says to the terminal, where it cannot end up in a result.
 */
function compose(args, { input, output, shown } = {}) {
  const stdin = input ? openSync(input, "r") : "ignore";
  const stdout = output ? openSync(output, "w", 0o600) : shown ? 2 : "pipe";
  try {
    const result = spawnSync("docker", ["compose", ...globals, ...args], {
      stdio: [stdin, stdout, "inherit"],
      encoding: "utf8",
    });
    if (result.error) throw new Failure(`docker could not be started: ${result.error.message}`);
    if (result.status !== 0) throw new Failure(`docker compose ${args[0]} failed.`);
    return result.stdout?.trim() ?? "";
  } finally {
    if (typeof stdin === "number") closeSync(stdin);
    if (output) closeSync(stdout);
  }
}

function startsWith(file, magic) {
  const handle = openSync(file, "r");
  try {
    const head = Buffer.alloc(magic.length);
    readSync(handle, head, 0, magic.length, 0);
    return head.equals(Buffer.from(magic));
  } finally {
    closeSync(handle);
  }
}

function expectFormat(file, magic, what) {
  if (!startsWith(file, magic)) throw new Failure(`${what} is not in the expected format. Nothing was changed.`);
}
const GZIP = [0x1f, 0x8b];
const DUMP = [..."PGDMP"].map((letter) => letter.charCodeAt(0));

/** A one-off container of the api service: it has the books volume at /data and the user that owns it. */
const inApi = (script, files) =>
  compose(["run", "--rm", "--no-deps", "-T", "--entrypoint", "sh", "api", "-c", script], files);
const inPostgres = (script, files) => compose(["exec", "-T", "postgres", "sh", "-c", script], files);
const sql = (query) => inPostgres(`psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -Atc '${query}'`);

const running = () => compose(["ps", "--services", "--status", "running"]).split(/\r?\n/);

/** Runs `work` with the database up and nothing writing to it, then puts the services back. */
function quietly(work, check = () => {}) {
  const before = running();
  const writers = ["api", "web"].filter((service) => before.includes(service));
  compose(["up", "-d", "--no-recreate", "--wait", "postgres"]);
  // A one-off run would build or pull a missing image first and write that log into its output.
  compose(["up", "--no-start", "--no-deps", "--no-recreate", "api"], { shown: true });
  const stopDatabase = () => {
    if (!before.includes("postgres")) compose(["stop", "postgres"]);
  };
  // Before anything is stopped, so that a refusal does not interrupt a game.
  try {
    check();
  } catch (error) {
    stopDatabase();
    throw error;
  }
  // `web` too: it looks up the address of `api` only when it starts.
  if (writers.length > 0) compose(["stop", ...writers]);
  const restart = () => {
    if (writers.length > 0) compose(["start", ...writers]);
    stopDatabase();
  };
  return work({ restart, wasRunning: writers.length > 0 });
}

function backup(temp) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);
  const target = archive ?? `hireling-backup-${stamp}.tar.gz`;
  if (existsSync(target)) throw new Failure(`${target} exists already.`);
  const dump = join(temp, "db.dump");
  const partial = `${target}.partial`;
  // Otherwise a mistyped project name would make a new, empty instance and save that.
  if (!compose(["ps", "--all", "--services"]).split(/\r?\n/).includes("postgres")) {
    throw new Failure("No instance found here. Name it with -p, or run this from the folder of its compose file.");
  }
  quietly(({ restart }) => {
    try {
      inPostgres('pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"', { output: dump });
      expectFormat(dump, DUMP, "The database dump");
      inApi("cd /tmp && cat > db.dump && ln -s /data books && tar -czhf - db.dump books", {
        input: dump,
        output: partial,
      });
      expectFormat(partial, GZIP, "The archive");
      renameSync(partial, target);
    } finally {
      rmSync(partial, { force: true });
      restart();
    }
  });
  console.log(`Saved ${target}. It holds password hashes and book text: keep it private.`);
}

/** True when the instance holds anything a restore would destroy. */
function holdsData() {
  const tables = sql(
    "SELECT tablename FROM pg_tables WHERE schemaname = current_schema() " +
      "AND tablename NOT IN ($$schema_migrations$$, $$setup_code$$)",
  )
    .split(/\r?\n/)
    .filter(Boolean);
  const rows = tables.map((table) => `EXISTS (SELECT 1 FROM "${table}")`).join(" OR ");
  if (tables.length > 0 && sql(`SELECT ${rows}`) === "t") return true;
  return inApi("find /data -mindepth 1 -print -quit") !== "";
}

function restore(temp) {
  if (!archive) throw new Failure("Name the archive to restore.");
  if (!existsSync(archive)) throw new Failure(`${archive} does not exist.`);
  expectFormat(archive, GZIP, archive);
  const dump = join(temp, "db.dump");
  quietly(({ restart, wasRunning }) => {
    try {
      // An archive without books would leave none: found out before anything is removed.
      inApi("tar -tzf - | grep -q '^books'", { input: archive });
      // Reads the whole archive and loads the database beside the old one before anything is removed.
      inApi("cd /tmp && tar -xzf - db.dump && cat db.dump", { input: archive, output: dump });
      expectFormat(dump, DUMP, "The database dump in the archive");
      inPostgres(
        'dropdb --if-exists --force -U "$POSTGRES_USER" restoring && createdb -U "$POSTGRES_USER" restoring ' +
          '&& pg_restore --exit-on-error -U "$POSTGRES_USER" -d restoring',
        { input: dump },
      );
      // The database is migrated forwards only: a newer one would leave an instance that does not start.
      const written = inPostgres('psql -U "$POSTGRES_USER" -d restoring -Atc "SELECT max(id) FROM schema_migrations"');
      const known = inApi(
        'node -e \'import("./dist/db/migrations.js").then((m) => console.log(Math.max(...m.MIGRATIONS.map((x) => x.id))))\'',
      );
      if (!Number.isFinite(Number(written)) || !Number.isFinite(Number(known)) || written === "" || known === "") {
        inPostgres('dropdb -U "$POSTGRES_USER" restoring');
        throw new Failure("The version of the archive or of this release could not be read. Nothing was changed.");
      }
      if (Number(written) > Number(known)) {
        inPostgres('dropdb -U "$POSTGRES_USER" restoring');
        throw new Failure("The archive was made by a newer release than this one. Upgrade first. Nothing was changed.");
      }
      inApi("find /data -mindepth 1 -delete && tar -xzf - -C /data --strip-components=1 books", { input: archive });
      inPostgres(
        'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres ' +
          '-c "DROP DATABASE \\"$POSTGRES_DB\\" WITH (FORCE)" ' +
          '-c "ALTER DATABASE restoring RENAME TO \\"$POSTGRES_DB\\""',
      );
    } finally {
      restart();
    }
    console.log(`Restored ${archive}.${wasRunning ? "" : " Start the instance with: docker compose up -d"}`);
  }, refuseToOverwrite);
}

function refuseToOverwrite() {
  if (!values.force && holdsData()) {
    throw new Failure("This instance holds data. Nothing was changed. Add --force to replace all of it.");
  }
}

const run = { backup, restore }[command];
if (!run) {
  console.error("Usage: node scripts/backup.mjs backup [file] | restore <file> [--force]  [-p project]");
  process.exit(2);
}
const temp = mkdtempSync(join(tmpdir(), "hireling-"));
try {
  run(temp);
} catch (error) {
  if (!(error instanceof Failure)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}

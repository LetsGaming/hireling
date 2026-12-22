import { createHash, createHmac, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, open, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import multipart from "@fastify/multipart";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { Db } from "../db/db.js";
import { PICTURE_FILE, pictureFile, pictureParams, sendPicture } from "../lookup/pictures.js";
import { playerBook } from "../lookup/setting.js";
import { abandoned } from "../table/upload.js";
import { type ImportDraft, type Importer, ImporterError, ProfileRejectedError } from "./client.js";
import { createReviewStore, isListName, type ListName, SeedRefusedError, UnknownEntryError } from "./review.js";

const MAX_BYTES = 150 * 1024 * 1024;
/** The importer's own limit for a profile. */
const MAX_PROFILE = 64 * 1024;

export interface ImportOptions {
  db: Db;
  importer: Importer;
  /** Uploaded books are kept here. They never leave the instance. */
  dataDir: string;
  guard: preHandlerHookHandler;
}

interface JobRow {
  id: string;
  profile: string;
  importer_job_id: string;
  status: string;
  error: string | null;
  steps: unknown;
  file_name: string | null;
  player_path: string | null;
  goal: unknown;
  missing_goal_values: string[] | null;
  saved: boolean;
}

const ENUM = (...values: string[]) => ({ type: "string", enum: values }) as const;

/** The player edition of the book behind a campaign: the copy without the GM's pages, and no other. */
export function registerPlayerBook(
  app: FastifyInstance,
  db: Db,
  deviceOf: (token: string | undefined) => Promise<{ campaignId: string; seatId: string | null } | null>,
  cookie: string,
): void {
  app.get<{ Querystring: { page?: number } }>(
    "/api/table/book",
    { schema: { querystring: { type: "object", properties: { page: { type: "integer", minimum: 1 } } } } },
    async (request, reply) => {
    const device = await deviceOf(request.cookies[cookie]);
    if (!device) return reply.code(401).send({ error: "Join with a room code first." });
    const book = await playerBook(db, device.campaignId, device.seatId);
    if (!book) return reply.code(404).send({ error: "This campaign has no book to open." });
    // Rules give the printed page; a PDF viewer counts from the file's first page.
    const { page } = request.query;
    if (page !== undefined) return reply.redirect(`/api/table/book#page=${page + book.offset}`);
    return reply.type("application/pdf").header("cache-control", "private, no-store").send(createReadStream(book.file));
  });
}

export async function registerImportRoutes(app: FastifyInstance, options: ImportOptions): Promise<void> {
  const { db, importer, dataDir, guard } = options;
  const review = createReviewStore(db);
  const uploads = {
    limits: { fileSize: MAX_BYTES, files: 1, fields: 4 },
    // Browsers send the file name as UTF-8. The parser takes this option, but the plugin's types omit it.
    defParamCharset: "utf8",
  };
  await app.register(multipart, uploads);

  app.addHook("onRoute", (route) => {
    if (route.url.startsWith("/api/admin/import")) route.preHandler = [guard];
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ProfileRejectedError) {
      return reply.code(422).send({ error: "This profile cannot be used.", problems: error.problems });
    }
    if (error instanceof UnknownEntryError) return reply.code(404).send({ error: "Not found." });
    if (error instanceof SeedRefusedError) {
      return reply.code(422).send({ error: "The accepted entries do not fit together.", problems: error.problems });
    }
    if (error instanceof BookInUseError) {
      const one = error.campaigns.length === 1;
      const who = one ? "A campaign plays" : `${error.campaigns.length} campaigns play`;
      return reply.code(409).send({
        error: `${who} with the rulebook saved from this book (${error.campaigns.join(", ")}), so it cannot be removed. Delete ${one ? "that campaign" : "those campaigns"} first.`,
      });
    }
    if (error instanceof ImporterError) return reply.code(502).send({ error: error.message });
    throw error;
  });

  app.get("/api/admin/import/profiles", async () => {
    const own = await db.query<{ id: string; name: string }>("SELECT id, name FROM book_profiles ORDER BY name, id");
    // The stored ones are listed, and can be deleted, while the importer is down.
    const shipped = await importer.profiles().catch((error: unknown) => {
      if (!(error instanceof ImporterError) || own.rows.length === 0) throw error;
      return [];
    });
    return [...shipped, ...own.rows.map((row) => ({ ...row, own: true }))];
  });

  /** Another profile of the same id takes the place of the stored one, as while one is being written. */
  app.post("/api/admin/import/profiles", async (request, reply) => {
    const upload = await request.file();
    if (!upload) return reply.code(400).send({ error: "Send a profile file." });
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of upload.file as AsyncIterable<Buffer>) {
      size += part.length;
      if (size <= MAX_PROFILE) parts.push(part);
    }
    if (size > MAX_PROFILE) return reply.code(413).send({ error: "A profile is at most 64 KB." });
    const content = Buffer.concat(parts);
    const { id, name } = await importer.checkProfile(content);
    // A rulebook is filed under its profile's id: it must not take the place of another system.
    const other = await db.query(
      `SELECT 1 FROM systems WHERE id = $1 AND NOT EXISTS (
         SELECT 1 FROM seeds s JOIN import_jobs j ON j.id = s.job_id WHERE s.system_id = $1 AND j.profile = $1)`,
      [id],
    );
    if (other.rows.length > 0) {
      const error = `A system "${id}" is installed that was not read with this profile. Give the profile another id.`;
      return reply.code(409).send({ error });
    }
    await db.query(
      `INSERT INTO book_profiles (id, name, content) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, content = excluded.content`,
      [id, name, content.toString("utf8")],
    );
    return reply.code(201).send({ id, name });
  });

  app.delete<{ Params: { id: string } }>("/api/admin/import/profiles/:id", async (request, reply) => {
    const gone = await db.query("DELETE FROM book_profiles WHERE id = $1 RETURNING 1", [request.params.id]);
    return reply.code(gone.rows.length ? 204 : 404).send();
  });

  app.post("/api/admin/imports", async (request, reply) => {
    const upload = await request.file();
    const profile = upload?.fields["profile"];
    if (!upload || !profile || Array.isArray(profile) || profile.type !== "field") {
      return reply.code(400).send({ error: "Send a profile and then a PDF file." });
    }
    const id = crypto.randomUUID();
    await mkdir(dataDir, { recursive: true });
    const path = join(dataDir, `${id}.pdf`);
    const hash = createHash("sha256");
    const tee = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        hash.update(chunk);
        done(null, chunk);
      },
    });
    try {
      await pipeline(upload.file, tee, createWriteStream(path));
    } catch (error) {
      // Cut off half way: no import will ever name this file.
      await rm(path, { force: true });
      throw error;
    }

    const problem = upload.file.truncated ? 413 : (await isPdf(path)) ? null : 415;
    if (problem) {
      await rm(path, { force: true });
      const error = problem === 413 ? "The file is too large. The limit is 150 MB." : "The file is not a PDF.";
      return reply.code(problem).send({ error });
    }
    try {
      const own = await db.query<{ content: string; name: string }>(
        "SELECT content, name FROM book_profiles WHERE id = $1",
        [String(profile.value)],
      );
      // Kept with the import, so that it can still be named once its profile is gone.
      const profileName =
        own.rows[0]?.name ??
        (await importer.profiles().catch(() => [])).find((item) => item.id === String(profile.value))?.name ??
        null;
      const job = await importer.createJob(path, String(profile.value), own.rows[0]?.content);
      if (abandoned(request)) {
        await importer.remove(job.id).catch(() => undefined);
        await rm(path, { force: true });
        return reply;
      }
      await db.query(
        `INSERT INTO import_jobs (id, profile, importer_job_id, path, sha256, status, steps, file_name, profile_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, job.profile, job.id, path, hash.digest("hex"), job.status, JSON.stringify(job.steps), displayName(upload.filename), profileName],
      );
      return reply.code(202).send({ id, status: job.status, steps: job.steps });
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
  });

  app.get("/api/admin/imports", async (request) => {
    const unfinished = await db.query<{ id: string }>("SELECT id FROM import_jobs WHERE status IN ('queued', 'running')");
    for (const { id } of unfinished.rows) {
      const row = await jobRow(id);
      // The list is worth showing while the importer is down.
      if (row) await refresh(row).catch((error: unknown) => request.log.warn(error, "an import could not be asked about"));
    }
    const { rows } = await db.query(
      `SELECT id, profile, profile_name AS "profileName", status, file_name AS "fileName", created_at AS "createdAt",
         EXISTS (SELECT 1 FROM seeds s WHERE s.job_id = import_jobs.id) AS saved,
         public_images AS "publicPictures",
         (SELECT count(*)::int FROM book_pictures p WHERE p.job_id = import_jobs.id) AS pictures
       FROM import_jobs ORDER BY created_at DESC`,
    );
    return rows;
  });

  /** The profile says what the licence allows; whoever runs the server may decide otherwise for it. */
  app.put<{ Params: { id: string }; Body: { on: boolean } }>(
    "/api/admin/imports/:id/public-pictures",
    {
      schema: {
        params: { type: "object", properties: { id: { type: "string", format: "uuid" } } },
        body: { type: "object", required: ["on"], properties: { on: { type: "boolean" } }, additionalProperties: false },
      },
    },
    async (request, reply) => {
      const { rows } = await db.query("UPDATE import_jobs SET public_images = $2 WHERE id = $1 RETURNING id", [
        request.params.id,
        request.body.on,
      ]);
      return rows.length ? reply.code(204).send() : reply.code(404).send({ error: "Not found." });
    },
  );

  /** Cancels or removes an import with its files and every rulebook saved from it. */
  app.delete<{ Params: { id: string } }>("/api/admin/imports/:id", async (request, reply) => {
    const row = await removeBook(db, request.params.id);
    // Our files first: with the row gone, nothing else could ever find them.
    const pictures = row.pictures.map((picture) => pictureFile(dataDir, request.params.id, picture));
    for (const file of [row.path, row.player_path, row.player_path_no_setting, ...pictures]) {
      if (file) await rm(file, { force: true });
    }
    // The importer may be down, or have forgotten the job; its copy is not the record.
    await importer.remove(row.importer_job_id).catch((error: unknown) => {
      request.log.warn(error, "the importer kept its copy of a removed import");
    });
    return reply.code(204).send();
  });

  /** An upload cut off by a restart leaves a book no row names, and nothing could delete it. */
  app.addHook("onReady", async () => {
    const kept = new Set((await db.query<{ id: string }>("SELECT id::text AS id FROM import_jobs")).rows.map((row) => row.id));
    const listed = await db.query<{ id: string }>("SELECT id::text AS id FROM book_pictures");
    const pictures = new Set(listed.rows.map((row) => row.id));
    for (const file of await readdir(dataDir).catch(() => [])) {
      const id = /^([0-9a-f-]{36})(\.players(-without-setting)?)?\.pdf$/.exec(file)?.[1];
      const picture = PICTURE_FILE.exec(file)?.[2];
      if ((id && !kept.has(id)) || (picture && !pictures.has(picture))) await rm(join(dataDir, file), { force: true });
    }
  });

  // The ids of GM entries are made from their names. Unopened, an entry goes by a key that tells nothing.
  const secret = randomBytes(32);
  const keyOf = (job: string, list: ListName, id: string): string =>
    `~${createHmac("sha256", secret).update(`${job}/${list}/${id}`).digest("base64url").slice(0, 22)}`;
  const entryId = async (job: string, list: ListName, given: string): Promise<string> => {
    if (!given.startsWith("~")) return given;
    const all = await review.entries(job, { list, revealGm: true });
    const found = all.find((item) => keyOf(job, list, item.id) === given);
    if (!found) throw new UnknownEntryError(given);
    return found.id;
  };

  app.get<{ Params: { id: string; list: string; entry: string }; Querystring: { revealGm?: boolean } }>(
    "/api/admin/imports/:id/entries/:list/:entry",
    { schema: { querystring: { type: "object", properties: { revealGm: { type: "boolean" } } } } },
    async (request) => {
      const { id, list, entry } = request.params;
      const [found] = await review.entries(id, {
        list: listName(list),
        id: await entryId(id, listName(list), entry),
        revealGm: request.query.revealGm === true,
      });
      if (!found) throw new UnknownEntryError(entry);
      // Under the name it was asked for, so that the screen still knows its row.
      return { ...found, id: entry };
    },
  );

  const jobRow = async (id: string): Promise<JobRow | undefined> => {
    const { rows } = await db.query<JobRow>(
      `SELECT id, profile, importer_job_id, status, error, steps, file_name, player_path, goal, missing_goal_values,
         EXISTS (SELECT 1 FROM seeds s WHERE s.job_id = import_jobs.id) AS saved
       FROM import_jobs WHERE id::text = $1`,
      [id],
    );
    return rows[0];
  };

  /** Takes over what the importer says about an import that was not finished when last asked. */
  const refreshing = new Set<string>();
  async function refresh(row: JobRow): Promise<void> {
    // Two askers at once would each store the draft, and the second would wipe the first's decisions.
    if (refreshing.has(row.id)) return;
    if (row.status === "queued" || row.status === "running") {
      refreshing.add(row.id);
      try {
        await refreshOnce(row);
      } finally {
        refreshing.delete(row.id);
      }
    }
  }

  async function refreshOnce(row: JobRow): Promise<void> {
    {
      // A restored backup can name a job the importer never had.
      const job = await importer.job(row.importer_job_id).catch((error: unknown) => {
        if (!(error instanceof ImporterError) || error.status !== 404) throw error;
        return { status: "failed" as const, error: "This import was interrupted. Remove it and upload the book again.", steps: row.steps };
      });
      // The draft is stored before the job is reported as done.
      if (job.status === "done") {
        const edition = join(dataDir, `${row.id}.players.pdf`);
        const made = await importer.playerEdition(row.importer_job_id, edition);
        row.player_path = made ? edition : null;
        const without = join(dataDir, `${row.id}.players-without-setting.pdf`);
        const closable = await importer.playerEditionWithoutSetting(row.importer_job_id, without);
        await db.query("UPDATE import_jobs SET player_path = $2, player_path_no_setting = $3 WHERE id = $1", [
          row.id,
          row.player_path,
          closable ? without : null,
        ]);
        const draft = await importer.draft(row.importer_job_id);
        await review.load(row.id, draft);
        await takePictures(row, draft);
      }
      await db.query("UPDATE import_jobs SET status = $2, error = $3, steps = $4 WHERE id = $1", [
        row.id,
        job.status,
        job.error ?? null,
        JSON.stringify(job.steps),
      ]);
      Object.assign(row, { status: job.status, error: job.error ?? null, steps: job.steps });
    }
  }

  /** A second try after a failure starts over, so that no picture is stored twice. */
  async function takePictures(row: JobRow, draft: ImportDraft): Promise<void> {
    const old = await db.query<{ id: string }>("DELETE FROM book_pictures WHERE job_id = $1 RETURNING id::text AS id", [row.id]);
    for (const { id } of old.rows) await rm(pictureFile(dataDir, row.id, id), { force: true });
    await db.query("UPDATE import_jobs SET public_images = $2 WHERE id = $1", [row.id, draft.public_images === true]);
    for (const { number, entry, page, width, height } of draft.pictures ?? []) {
      // Our own id: the file name never holds anything the importer or the book said.
      const id = crypto.randomUUID();
      if (!(await importer.picture(row.importer_job_id, number, pictureFile(dataDir, row.id, id)))) continue;
      await db.query(
        `INSERT INTO book_pictures (id, job_id, entry, number, page, width, height)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, row.id, entry, number, page, width, height],
      );
    }
  }

  const onePicture = { schema: { params: pictureParams } };
  type OnePicture = { Params: { id: string; picture: string } };

  app.get<OnePicture>("/api/admin/imports/:id/pictures/:picture", onePicture, async (request, reply) => {
    const { id, picture } = request.params;
    const { rows } = await db.query<{ job: string }>(
      "SELECT job_id::text AS job FROM book_pictures WHERE id = $1 AND job_id::text = $2",
      [picture, id],
    );
    if (!rows[0]) throw new UnknownEntryError(picture);
    return sendPicture(reply, dataDir, rows[0].job, picture);
  });

  app.delete<OnePicture>("/api/admin/imports/:id/pictures/:picture", onePicture, async (request, reply) => {
    const { id, picture } = request.params;
    const { rows } = await db.query<{ job: string }>(
      "DELETE FROM book_pictures WHERE id = $1 AND job_id::text = $2 RETURNING job_id::text AS job",
      [picture, id],
    );
    if (!rows[0]) throw new UnknownEntryError(picture);
    await rm(pictureFile(dataDir, rows[0].job, picture), { force: true });
    return reply.code(204).send();
  });

  app.get<{ Params: { id: string } }>("/api/admin/imports/:id", async (request) => {
    const row = await jobRow(request.params.id);
    if (!row) throw new UnknownEntryError(request.params.id);
    await refresh(row);
    const counts = row.status === "done" ? await review.counts(row.id) : null;
    const { id, profile, status, error, steps, file_name: fileName } = row;
    return {
      id,
      profile,
      status,
      error,
      steps,
      counts,
      fileName,
      playerEdition: row.player_path !== null,
      saved: row.saved,
      goal: row.goal ?? null,
      missingGoalValues: row.missing_goal_values ?? [],
    };
  });

  // For the reviewer to check an entry against its page. Admin only: the full file holds the GM
  // chapters. `edition=players` shows what a player will get.
  app.get<{ Params: { id: string }; Querystring: { edition?: "players" } }>(
    "/api/admin/imports/:id/book",
    { schema: { querystring: { type: "object", properties: { edition: ENUM("players") } } } },
    async (request, reply) => {
      const column = request.query.edition === "players" ? "player_path" : "path";
      const { rows } = await db.query<{ file: string | null }>(
        `SELECT ${column} AS file FROM import_jobs WHERE id::text = $1`,
        [request.params.id],
      );
      const file = rows[0]?.file;
      if (!file) throw new UnknownEntryError(request.params.id);
      return reply.type("application/pdf").header("cache-control", "private, no-store").send(createReadStream(file));
    },
  );

  app.get<{
    Params: { id: string };
    Querystring: { list?: string; confidence?: string; status?: string; revealGm?: boolean };
  }>(
    "/api/admin/imports/:id/entries",
    {
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: {
            list: { type: "string" },
            confidence: ENUM("high", "check", "low"),
            status: ENUM("pending", "accepted", "skipped"),
            revealGm: { type: "boolean" },
          },
        },
      },
    },
    async (request) => {
      const { list, ...filter } = request.query;
      const found = await review.entries(request.params.id, {
        ...(filter as Parameters<typeof review.entries>[1]),
        ...(list ? { list: listName(list) } : {}),
      });
      return found.map((item) =>
        item.body === null ? { ...item, id: keyOf(request.params.id, item.list, item.id) } : item,
      );
    },
  );

  app.put<{ Params: { id: string; list: string; entry: string }; Body: Record<string, unknown> }>(
    "/api/admin/imports/:id/entries/:list/:entry",
    { schema: { body: { type: "object" } } },
    async (request, reply) => {
      const { id, list, entry } = request.params;
      const blank = ["label", "title", "name"].some((key) => {
        const value = request.body[key];
        return typeof value === "string" && !value.trim();
      });
      if (blank) return reply.code(400).send({ error: "An entry needs a name." });
      await review.edit(id, listName(list), await entryId(id, listName(list), entry), request.body);
      return reply.code(204).send();
    },
  );

  app.post<{ Params: { id: string; list: string; entry: string }; Body: { status: "accepted" | "skipped" } }>(
    "/api/admin/imports/:id/entries/:list/:entry/status",
    {
      schema: {
        body: {
          type: "object",
          required: ["status"],
          additionalProperties: false,
          properties: { status: ENUM("pending", "accepted", "skipped") },
        },
      },
    },
    async (request, reply) => {
      const { id, list, entry } = request.params;
      await review.setStatus(id, listName(list), await entryId(id, listName(list), entry), request.body.status);
      return reply.code(204).send();
    },
  );

  app.post<{ Params: { id: string } }>("/api/admin/imports/:id/accept-high", async (request) => {
    const { id } = request.params;
    const taken = await review.acceptHighConfidence(id);
    // Named as the list of entries names them, so that the accept can be taken back.
    const entries = taken.map(({ list, id: entry, audience }) => ({
      list,
      id: audience === "gm" ? keyOf(id, list, entry) : entry,
    }));
    return { accepted: entries.length, entries };
  });

  app.post<{ Params: { id: string }; Body: { entries: { list: string; id: string }[] } }>(
    "/api/admin/imports/:id/unaccept",
    {
      schema: {
        body: {
          type: "object",
          required: ["entries"],
          additionalProperties: false,
          properties: {
            entries: {
              type: "array",
              maxItems: 50_000,
              items: {
                type: "object",
                required: ["list", "id"],
                additionalProperties: false,
                properties: { list: { type: "string" }, id: { type: "string" } },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      // The keys of GM entries are read back once for each list, not once for each entry.
      const hidden = new Map<ListName, Map<string, string>>();
      const named: { list: ListName; id: string }[] = [];
      for (const entry of request.body.entries) {
        const list = listName(entry.list);
        if (!entry.id.startsWith("~")) named.push({ list, id: entry.id });
        else {
          let keys = hidden.get(list);
          if (!keys) {
            const all = await review.entries(id, { list, revealGm: true });
            keys = new Map(all.map((item) => [keyOf(id, list, item.id), item.id]));
            hidden.set(list, keys);
          }
          const real = keys.get(entry.id);
          if (real !== undefined) named.push({ list, id: real });
        }
      }
      await review.unaccept(id, named);
      return reply.code(204).send();
    },
  );

  app.post<{ Params: { id: string } }>("/api/admin/imports/:id/accept-rest", async (request) => ({
    accepted: await review.acceptRest(request.params.id),
  }));

  app.post<{ Params: { id: string } }>("/api/admin/imports/:id/accept-gm-unseen", async (request) => ({
    accepted: await review.acceptGmUnseen(request.params.id),
  }));

  app.post<{ Params: { id: string } }>("/api/admin/imports/:id/seed", (request) => review.seed(request.params.id));
}

interface RemovedImport {
  importer_job_id: string;
  path: string;
  player_path: string | null;
  player_path_no_setting: string | null;
  /** Ids of its pictures, whose rows go with it. */
  pictures: string[];
}

class BookInUseError extends Error {
  constructor(readonly campaigns: string[]) {
    super("The book is in use.");
  }
}

/** All or nothing: rule text left behind by a removed import could never be removed. */
function removeBook(db: Db, id: string): Promise<RemovedImport> {
  return db.transaction(async (tx) => {
    const { rows: seeds } = await tx.query<{ system_id: string; version: number }>(
      "SELECT system_id, version FROM seeds WHERE job_id::text = $1",
      [id],
    );
    const systems = [...new Set(seeds.map((seed) => seed.system_id))];
    if (systems.length > 0) {
      // Held until the end, so that no campaign starts on a version about to go.
      await tx.query("SELECT 1 FROM definitions WHERE system_id = ANY($1::text[]) FOR UPDATE", [systems]);
      // Only the versions saved from this book: a later one, from another book, stays.
      const used = await tx.query<{ name: string }>(
        `SELECT c.name FROM campaigns c
         JOIN seeds s ON s.system_id = c.system_id AND s.version = c.definition_version
         WHERE s.job_id::text = $1 ORDER BY c.name`,
        [id],
      );
      if (used.rows.length > 0) throw new BookInUseError(used.rows.map((row) => row.name));
    }
    const held = await tx.query<{ id: string }>("SELECT id::text AS id FROM book_pictures WHERE job_id::text = $1", [id]);
    const { rows } = await tx.query<RemovedImport & { system_id: string | null }>(
      `DELETE FROM import_jobs WHERE id::text = $1
       RETURNING importer_job_id, path, player_path, player_path_no_setting, system->>'id' AS system_id`,
      [id],
    );
    const row = rows[0];
    if (!row) throw new UnknownEntryError(id);
    for (const { system_id, version } of seeds) {
      await tx.query("DELETE FROM definitions WHERE system_id = $1 AND version = $2", [system_id, version]);
    }
    for (const system of systems) {
      await tx.query(
        "DELETE FROM systems WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM definitions WHERE system_id = $1)",
        [system],
      );
    }
    // A reviewer's own wording is rule text too. It stays only while something of the system does.
    await tx.query(
      `DELETE FROM entry_edits WHERE system_id = $1
         AND NOT EXISTS (SELECT 1 FROM definitions WHERE system_id = $1)
         AND NOT EXISTS (SELECT 1 FROM import_jobs WHERE system->>'id' = $1)`,
      [row.system_id],
    );
    return { ...row, pictures: held.rows.map((picture) => picture.id) };
  });
}

function listName(value: string): ListName {
  if (!isListName(value)) throw new UnknownEntryError(value);
  return value;
}

/** For display only: the name never becomes a path and never reaches the importer. */
function displayName(name: string): string | null {
  const last = name.split(/[\\/]/).pop() ?? "";
  return Array.from(last.replace(/\p{C}/gu, "").trim()).slice(0, 200).join("") || null;
}

async function isPdf(path: string): Promise<boolean> {
  const handle = await open(path, "r");
  try {
    const { buffer } = await handle.read(Buffer.alloc(5), 0, 5, 0);
    return buffer.toString("latin1") === "%PDF-";
  } finally {
    await handle.close();
  }
}

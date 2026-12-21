import type { Sessions } from "../session/service.js";
import multipart, { type MultipartFile } from "@fastify/multipart";
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { Db } from "../db/db.js";
import { type Importer, ImporterError } from "../imports/client.js";
import { abandoned, MAX_UPLOAD_BYTES, readingPdf } from "./upload.js";

export interface DocumentOptions {
  sessions: Sessions;
  db: Db;
  importer: Importer;
  dataDir: string;
  /** For whoever may manage the campaign in the URL. */
  guard: preHandlerHookHandler;
  /** For whoever may manage any campaign. */
  anyGuard: preHandlerHookHandler;
}

const MAX_NAME = 60;
const uuid = { type: "string", format: "uuid" } as const;
const byId = { params: { type: "object", properties: { id: uuid, document: uuid } } };

interface Sent {
  upload: MultipartFile;
  profile: string;
  name: string;
}

function textField(upload: MultipartFile, name: string): string {
  const field = upload.fields[name];
  return field && !Array.isArray(field) && field.type === "field" ? String(field.value).trim() : "";
}

/** Null once the request has been refused. */
async function sent(request: FastifyRequest, reply: FastifyReply): Promise<Sent | null> {
  const upload = await request.file();
  const profile = upload ? textField(upload, "profile") : "";
  const name = upload ? textField(upload, "name") : "";
  if (!upload || !profile || !name || name.length > MAX_NAME) {
    await reply.code(400).send({ error: `Send the profile, a name of at most ${MAX_NAME} characters, then the file.` });
    return null;
  }
  return { upload, profile, name };
}

/**
 * Setting books and rule variants of one campaign. Whoever uploads one may also play, so every
 * answer holds the name the uploader gave it and a count, never anything read from the file.
 */
export async function registerDocumentRoutes(app: FastifyInstance, options: DocumentOptions): Promise<void> {
  const { db, sessions, importer, dataDir, guard, anyGuard } = options;
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 4 } });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ImporterError) {
      if (error.status === 0) return reply.code(502).send({ error: error.message });
      return reply.code(422).send({ error: "The document could not be read with this profile." });
    }
    throw error;
  });

  app.get("/api/admin/reference-profiles", { preHandler: anyGuard }, () => importer.referenceProfiles());

  app.get<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id/documents",
    { preHandler: guard, schema: byId },
    async (request) => {
      const { rows } = await db.query(
        `SELECT id, kind, name, jsonb_array_length(sections) AS sections FROM reference_documents
         WHERE campaign_id = $1 ORDER BY created_at, id`,
        [request.params.id],
      );
      return rows;
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id/documents",
    { preHandler: guard, schema: byId },
    async (request, reply) => {
      const known = await db.query("SELECT 1 FROM campaigns WHERE id = $1", [request.params.id]);
      if (known.rows.length === 0) return reply.code(404).send({ error: "Not found." });
      const form = await sent(request, reply);
      if (!form) return reply;
      const received = await readingPdf(form.upload, dataDir, (path) => importer.reference(path, form.profile));
      if (!received.ok) return reply.code(received.status).send({ error: received.error });
      const { kind, sections } = received.value;
      if (abandoned(request)) return reply;
      const id = crypto.randomUUID();
      await db.query(
        "INSERT INTO reference_documents (id, campaign_id, kind, name, sections) VALUES ($1, $2, $3, $4, $5::jsonb)",
        [id, request.params.id, kind, form.name, JSON.stringify(sections)],
      );
      await sessions.reload(request.params.id);
      return reply.code(201).send({ id, kind, name: form.name, sections: sections.length });
    },
  );

  /** A newer file for a stored document. It keeps its place, and so its turn among the variants. */
  app.put<{ Params: { id: string; document: string } }>(
    "/api/admin/campaigns/:id/documents/:document",
    { preHandler: guard, schema: byId },
    async (request, reply) => {
      const { id, document } = request.params;
      const { rows } = await db.query<{ kind: string }>(
        "SELECT kind FROM reference_documents WHERE id = $1 AND campaign_id = $2",
        [document, id],
      );
      const held = rows[0];
      if (!held) return reply.code(404).send({ error: "Not found." });
      const form = await sent(request, reply);
      if (!form) return reply;
      const received = await readingPdf(form.upload, dataDir, (path) => importer.reference(path, form.profile));
      if (!received.ok) return reply.code(received.status).send({ error: received.error });
      const { kind, sections } = received.value;
      // Otherwise a setting book could turn into rules that every player reads.
      if (kind !== held.kind) return reply.code(409).send({ error: "This profile is for another kind of document." });
      if (abandoned(request)) return reply;
      await db.query("UPDATE reference_documents SET name = $2, sections = $3::jsonb WHERE id = $1", [
        document,
        form.name,
        JSON.stringify(sections),
      ]);
      await sessions.reload(id);
      return { id: document, kind, name: form.name, sections: sections.length };
    },
  );

  app.delete<{ Params: { id: string; document: string } }>(
    "/api/admin/campaigns/:id/documents/:document",
    { preHandler: guard, schema: byId },
    async (request, reply) => {
      const gone = await db.query("DELETE FROM reference_documents WHERE id = $1 AND campaign_id = $2 RETURNING 1", [
        request.params.document,
        request.params.id,
      ]);
      if (gone.rows.length) await sessions.reload(request.params.id);
      return reply.code(gone.rows.length ? 204 : 404).send();
    },
  );
}

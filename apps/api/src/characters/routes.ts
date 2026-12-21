import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import multipart from "@fastify/multipart";
import type { CharacterData, ImporterApi } from "@hireling/shared";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { Db } from "../db/db.js";
import { ImporterError, type Importer } from "../imports/client.js";
import type { Sessions } from "../session/service.js";
import { createSystemStore } from "../systems/store.js";

type SheetCharacter = ImporterApi["schemas"]["SheetCharacter"];

import { abandoned, readingPdf } from "../table/upload.js";

const MAX_SHEET_BYTES = 50 * 1024 * 1024;
const TOO_LARGE = `The file is too large. The limit is ${MAX_SHEET_BYTES / 1024 / 1024} MB.`;
const PORTRAIT = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/;

export interface CharacterImportOptions {
  db: Db;
  importer: Importer;
  sessions: Sessions;
  dataDir: string;
  /** For whoever may manage the campaign in the URL. */
  guard: preHandlerHookHandler;
  /** For whoever may manage any campaign. */
  anyGuard: preHandlerHookHandler;
  /** For whoever may manage the campaign the reading in the URL belongs to. */
  readingGuard: preHandlerHookHandler;
}

interface Choice {
  character: number;
  kind: "ability" | "item";
  index: number;
  id: string | null;
}

class NotFound extends Error {}

/**
 * Character sheets hold each player's secrets, and whoever imports them may be a player. The parsed
 * sheets therefore stay here; only names and matching results are ever sent back.
 */
export async function registerCharacterRoutes(app: FastifyInstance, options: CharacterImportOptions): Promise<void> {
  const { db, importer, sessions, dataDir, guard, anyGuard, readingGuard } = options;
  const systems = createSystemStore(db);
  await app.register(multipart, { limits: { fileSize: MAX_SHEET_BYTES, files: 1, fields: 4 } });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof NotFound) return reply.code(404).send({ error: "Not found." });
    if (error instanceof ImporterError) {
      if (error.status === 0) return reply.code(502).send({ error: error.message });
      return reply.code(422).send({ error: "The sheets could not be read with this layout." });
    }
    throw error;
  });

  async function campaign(id: string) {
    const { rows } = await db.query<{ system_id: string; definition_version: number; session: string }>(
      `SELECT c.system_id, c.definition_version,
              (SELECT id FROM game_sessions s WHERE s.campaign_id = c.id ORDER BY number DESC LIMIT 1) AS session
       FROM campaigns c WHERE c.id::text = $1`,
      [id],
    );
    const row = rows[0];
    const definition = row && (await systems.load(row.system_id, Number(row.definition_version)));
    if (!row || !definition) throw new NotFound();
    return { session: row.session, definition };
  }

  const summary = (character: SheetCharacter, index: number) => ({
    index,
    name: character.data.name,
    matches: character.matches,
    warnings: character.warnings,
  });

  // A reading nobody confirmed holds private parts of sheets: an hour later it is gone.
  const purge = setInterval(() => {
    void db.query("DELETE FROM sheet_imports WHERE created_at < now() - interval '1 hour'").catch(() => undefined);
  }, 10 * 60 * 1000);
  purge.unref();
  app.addHook("onClose", async () => clearInterval(purge));

  /** Start over or leaving: a reading nobody confirmed holds private parts of sheets. */
  app.delete<{ Params: { id: string } }>(
    "/api/admin/character-imports/:id",
    { preHandler: readingGuard },
    async (request, reply) => {
      await db.query("DELETE FROM sheet_imports WHERE id::text = $1", [request.params.id]);
      return reply.code(204).send();
    },
  );

  app.get("/api/admin/sheet-profiles", { preHandler: anyGuard }, () => importer.sheetProfiles());

  app.post<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id/characters/import",
    { preHandler: guard },
    async (request, reply) => {
      const { session, definition } = await campaign(request.params.id);
      const upload = await request.file();
      const profile = upload?.fields["profile"];
      if (!upload || !profile || Array.isArray(profile) || profile.type !== "field") {
        return reply.code(400).send({ error: "Send a sheet layout and then a PDF file." });
      }
      const read = await readingPdf(upload, dataDir, (path) => importer.sheets(path, definition, String(profile.value)));
      if (!read.ok) return reply.code(read.status).send({ error: read.status === 413 ? TOO_LARGE : read.error });
      const parsed = read.value;
      if (abandoned(request)) return reply;
      const id = crypto.randomUUID();
      // A read that was never confirmed holds private parts of sheets: it does not stay.
      await db.query("DELETE FROM sheet_imports WHERE created_at < now() - interval '1 hour' OR campaign_id = $1", [
        request.params.id,
      ]);
      await db.query("INSERT INTO sheet_imports (id, campaign_id, characters) VALUES ($1, $2, $3)", [
        id,
        request.params.id,
        JSON.stringify(parsed.characters),
      ]);
      const present = await sessions.view(session, { seat: "", kind: "player" });
      const names = new Set(present.characters.map((c) => c.name.toLowerCase()));
      return {
        id,
        characters: parsed.characters.map((character, index) => ({
          ...summary(character, index),
          exists: names.has(character.data.name.toLowerCase()),
        })),
      };
    },
  );

  app.post<{ Params: { id: string }; Body: { choices?: Choice[]; skip?: number[] } }>(
    "/api/admin/character-imports/:id/commit",
    {
      preHandler: readingGuard,
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: {
            skip: { type: "array", items: { type: "integer", minimum: 0 } },
            choices: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["character", "kind", "index", "id"],
                properties: {
                  character: { type: "integer", minimum: 0 },
                  kind: { type: "string", enum: ["ability", "item"] },
                  index: { type: "integer", minimum: 0 },
                  id: { type: ["string", "null"], maxLength: 80 },
                },
              },
            },
          },
        },
      },
    },
    async (request) => {
      // Removed in the same statement that reads it, so a repeated request cannot add everyone twice.
      const { rows } = await db.query<{ campaign_id: string; characters: SheetCharacter[] }>(
        "DELETE FROM sheet_imports WHERE id::text = $1 RETURNING campaign_id, characters",
        [request.params.id],
      );
      const found = rows[0];
      if (!found) throw new NotFound();
      const { session, definition } = await campaign(found.campaign_id);
      const known = {
        ability: new Set(definition.abilities.map((a) => a.id)),
        item: new Set(definition.items.map((i) => i.id)),
      };
      const skipped = new Set(request.body.skip ?? []);
      const added: string[] = [];
      const events: Parameters<Sessions["system"]>[1] = [];

      for (const [position, character] of found.characters.entries()) {
        if (skipped.has(position)) continue;
        const data = structuredClone(character.data) as CharacterData;
        data.origin = "imported";
        data.skills = character.skills;
        for (const choice of request.body.choices ?? []) {
          if (choice.character !== position || choice.id === null || !known[choice.kind].has(choice.id)) continue;
          const target = (choice.kind === "ability" ? data.abilities : data.items)[choice.index];
          if (target) target.id = choice.id;
        }
        await storePortrait(found.campaign_id, data);
        events.push({ type: "character-added", id: crypto.randomUUID(), seat: null, data });
        added.push(data.name);
      }
      // All of them or none, and the reading stays for another try.
      await sessions.system(session, events).catch(async (error: unknown) => {
        await db.query("INSERT INTO sheet_imports (id, campaign_id, characters) VALUES ($1, $2, $3)", [
          request.params.id,
          found.campaign_id,
          JSON.stringify(found.characters),
        ]);
        throw error;
      });
      return { added };
    },
  );

  /** Moves the picture into a file, so it is not repeated in every view and event. */
  async function storePortrait(campaignId: string, data: CharacterData): Promise<void> {
    const encoded = data.portrait ? PORTRAIT.exec(data.portrait)?.[1] : undefined;
    delete data.portrait;
    if (!encoded) return;
    const id = crypto.randomUUID();
    const path = join(dataDir, `${id}.png`);
    await mkdir(dataDir, { recursive: true });
    await writeFile(path, Buffer.from(encoded, "base64"));
    await db.query(
      `INSERT INTO files (id, campaign_id, kind, name, path, sha256, audience)
       VALUES ($1, $2, 'portrait', 'portrait.png', $3, '', 'player')`,
      [id, campaignId, path],
    );
    data.portrait = `/api/table/portraits/${id}`;
  }
}

/** Portraits are part of the public character card, for devices that joined that campaign. */
export function registerPortraitRoute(
  app: FastifyInstance,
  db: Db,
  campaignOf: (token: string | undefined) => Promise<string | null>,
  cookie: string,
): void {
  app.get<{ Params: { id: string } }>("/api/table/portraits/:id", async (request, reply) => {
    const campaignId = await campaignOf(request.cookies[cookie]);
    const { rows } = await db.query<{ path: string }>(
      "SELECT path FROM files WHERE id::text = $1 AND campaign_id = $2 AND kind = 'portrait'",
      [request.params.id, campaignId],
    );
    if (!rows[0]) return reply.code(404).send({ error: "Not found." });
    const type = rows[0].path.endsWith(".jpg") ? "image/jpeg" : "image/png";
    return reply
      .type(type)
      .header("x-content-type-options", "nosniff")
      .header("cache-control", "private, max-age=86400")
      .send(createReadStream(rows[0].path));
  });
}

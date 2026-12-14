import { unlink } from "node:fs/promises";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { Db } from "../db/db.js";
import type { Sessions } from "../session/service.js";

export interface ManageOptions {
  db: Db;
  sessions: Sessions;
  guard: preHandlerHookHandler;
}

const uuid = { type: "string", format: "uuid" } as const;
const byId = { params: { type: "object", properties: { id: uuid } } };

/** What the admin does to a campaign that already exists. */
export function registerCampaignRoutes(app: FastifyInstance, { db, sessions, guard }: ManageOptions): void {
  async function find(id: string) {
    const { rows } = await db.query<{
      name: string;
      roomCode: string;
      system: string;
      version: number;
      latest: number;
    }>(
      `SELECT c.name, c.room_code AS "roomCode", s.name AS system, c.definition_version AS version,
         (SELECT MAX(version) FROM definitions d WHERE d.system_id = c.system_id) AS latest
       FROM campaigns c JOIN systems s ON s.id = c.system_id WHERE c.id = $1`,
      [id],
    );
    const found = rows[0];
    return found && { ...found, version: Number(found.version), latest: Number(found.latest) };
  }

  app.get<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id",
    { preHandler: guard, schema: byId },
    async (request, reply) => {
      const campaign = await find(request.params.id);
      if (!campaign) return reply.code(404).send({ error: "Not found." });
      const seats = await db.query(
        `SELECT kind, character_id AS "character", display_name AS player, pin_hash IS NOT NULL AS pin
         FROM seats WHERE campaign_id = $1 ORDER BY kind, display_name`,
        [request.params.id],
      );
      return { ...campaign, seats: seats.rows };
    },
  );

  /** Takes the newest saved version of the system, for example after a corrected import. */
  app.post<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id/update",
    { preHandler: guard, schema: byId },
    async (request, reply) => {
      const campaign = await find(request.params.id);
      if (!campaign) return reply.code(404).send({ error: "Not found." });
      await db.query("UPDATE campaigns SET definition_version = $2 WHERE id = $1", [request.params.id, campaign.latest]);
      await sessions.reload(request.params.id);
      return { version: campaign.latest };
    },
  );

  app.post<{ Params: { id: string }; Body: { character: string } }>(
    "/api/admin/campaigns/:id/pin-reset",
    {
      preHandler: guard,
      schema: {
        ...byId,
        body: { type: "object", additionalProperties: false, required: ["character"], properties: { character: uuid } },
      },
    },
    async (request, reply) => {
      const reset = await db.query(
        `UPDATE seats SET pin_hash = NULL, failed_count = 0, locked_until = NULL
         WHERE campaign_id = $1 AND character_id = $2 RETURNING 1`,
        [request.params.id, request.body.character],
      );
      return reply.code(reset.rows.length ? 204 : 404).send();
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id",
    { preHandler: guard, schema: byId },
    async (request, reply) => {
      const files = await db.query<{ path: string }>("SELECT path FROM files WHERE campaign_id = $1", [
        request.params.id,
      ]);
      // Sessions, events, seats, devices and notes go with the campaign.
      const gone = await db.query("DELETE FROM campaigns WHERE id = $1 RETURNING 1", [request.params.id]);
      if (gone.rows.length === 0) return reply.code(404).send({ error: "Not found." });
      for (const { path } of files.rows) await unlink(path).catch(() => undefined);
      await sessions.forget(request.params.id);
      return reply.code(204).send();
    },
  );
}

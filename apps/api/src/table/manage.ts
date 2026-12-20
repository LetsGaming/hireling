import { unlink } from "node:fs/promises";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import { digest } from "../auth/secrets.js";
import type { Db } from "../db/db.js";
import { knowsSetting } from "../lookup/setting.js";
import type { Sessions } from "../session/service.js";

export interface ManageOptions {
  db: Db;
  sessions: Sessions;
  /** For the instance's admin. */
  guard: preHandlerHookHandler;
  /** For whoever may manage the campaign in the URL. */
  manageGuard: preHandlerHookHandler;
  /** The token hash of the sender's phone, if it manages the campaign. */
  managingDevice: (request: FastifyRequest, campaignId: string) => Promise<string | null>;
  /** The phone cookie of the sender, as sent. */
  sendersPhone: (request: FastifyRequest) => string | undefined;
}

const uuid = { type: "string", format: "uuid" } as const;
const byId = { params: { type: "object", properties: { id: uuid } } };

/** What is done to a campaign that already exists. */
export function registerCampaignRoutes(app: FastifyInstance, options: ManageOptions): void {
  const { db, sessions, guard, manageGuard, managingDevice, sendersPhone } = options;
  async function find(id: string) {
    const { rows } = await db.query<{
      name: string;
      roomCode: string;
      systemId: string;
      system: string;
      version: number;
      latest: number;
      settingClosed: boolean;
      attribution: string | null;
      adventure: boolean;
      hasPassword: boolean;
    }>(
      `SELECT c.name, c.room_code AS "roomCode", c.system_id AS "systemId", s.name AS system, c.definition_version AS version,
         c.setting_closed AS "settingClosed", c.gm_password_hash IS NOT NULL AS "hasPassword",
         EXISTS (SELECT 1 FROM adventures a WHERE a.campaign_id = c.id) AS adventure,
         (SELECT body->'system'->>'attribution' FROM definitions d
           WHERE d.system_id = c.system_id AND d.version = c.definition_version) AS attribution,
         (SELECT MAX(version) FROM definitions d WHERE d.system_id = c.system_id) AS latest
       FROM campaigns c JOIN systems s ON s.id = c.system_id WHERE c.id = $1`,
      [id],
    );
    const found = rows[0];
    return found && { ...found, version: Number(found.version), latest: Number(found.latest) };
  }

  app.get("/api/admin/campaigns", { preHandler: guard }, async () => {
    const { rows } = await db.query(`SELECT id, name, room_code AS "roomCode" FROM campaigns ORDER BY created_at DESC`);
    return rows;
  });

  app.get<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id",
    { preHandler: manageGuard, schema: byId },
    async (request, reply) => {
      const campaign = await find(request.params.id);
      if (!campaign) return reply.code(404).send({ error: "Not found." });
      const seats = await db.query(
        `SELECT kind, character_id AS "character", display_name AS player, pin_hash IS NOT NULL AS pin,
           EXISTS (SELECT 1 FROM devices d WHERE d.seat_id = seats.id) AS held
         FROM seats WHERE campaign_id = $1 ORDER BY kind, display_name`,
        [request.params.id],
      );
      const { rows } = await db.query<{ id: string }>("SELECT id FROM game_sessions WHERE campaign_id = $1", [
        request.params.id,
      ]);
      // Names and whether someone has them: nothing else of a character is the manager's business here.
      const view = rows[0] && (await sessions.view(rows[0].id, { seat: "", kind: "gm" }));
      // A character from a sheet is added without a seat; one a player makes is added with theirs.
      const imported = await db.query<{ id: string }>(
        "SELECT payload->>'id' AS id FROM events WHERE session_id = $1 AND type = 'character-added' AND payload->>'seat' IS NULL",
        [rows[0]?.id ?? null],
      );
      const sheets = new Set(imported.rows.map((row) => row.id));
      const characters = (view?.characters ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        claimed: c.seat !== null,
        premade: c.seat === null || sheets.has(c.id),
      }));
      const { settingClosed, ...rest } = campaign;
      const without = await db.query(
        `SELECT 1 FROM seeds s JOIN import_jobs j ON j.id = s.job_id
         WHERE s.system_id = $1 AND s.version = $2 AND j.player_path_no_setting IS NOT NULL`,
        [campaign.systemId, campaign.version],
      );
      const setting = {
        open: !settingClosed,
        /** Whether it can be closed. */
        known: await knowsSetting(db, campaign.systemId, campaign.version),
        /** Whether players have a book to open while it is closed. */
        book: without.rows.length > 0,
      };
      return { ...rest, setting, seats: seats.rows, characters };
    },
  );

  /** Takes the newest saved version of the system, for example after a corrected import. */
  app.post<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id/update",
    { preHandler: manageGuard, schema: byId },
    async (request, reply) => {
      const campaign = await find(request.params.id);
      if (!campaign) return reply.code(404).send({ error: "Not found." });
      // Moving to a version that does not know the chapter would open it to players without a word.
      if (campaign.settingClosed && !(await knowsSetting(db, campaign.systemId, campaign.latest))) {
        return reply.code(409).send({
          error:
            "The newer version does not say which part is the setting chapter, so it would be open to players. " +
            "Let players read it first, or import the rulebook again.",
        });
      }
      await db.query("UPDATE campaigns SET definition_version = $2 WHERE id = $1", [request.params.id, campaign.latest]);
      await sessions.reload(request.params.id);
      return { version: campaign.latest };
    },
  );

  /** Whether players may read the setting chapter of this campaign's book. The GM always may. */
  app.put<{ Params: { id: string }; Body: { open: boolean } }>(
    "/api/admin/campaigns/:id/setting",
    {
      preHandler: manageGuard,
      schema: {
        ...byId,
        body: { type: "object", additionalProperties: false, required: ["open"], properties: { open: { type: "boolean" } } },
      },
    },
    async (request, reply) => {
      const campaign = await find(request.params.id);
      if (!campaign) return reply.code(404).send({ error: "Not found." });
      const { open } = request.body;
      if (!open && !(await knowsSetting(db, campaign.systemId, campaign.version))) {
        return reply.code(409).send({ error: "Import the rulebook again first: this one does not say which part it is." });
      }
      await db.query("UPDATE campaigns SET setting_closed = $2 WHERE id = $1", [request.params.id, !open]);
      await sessions.reload(request.params.id);
      return reply.code(204).send();
    },
  );

  app.put<{ Params: { id: string }; Body: { name: string } }>(
    "/api/admin/campaigns/:id/name",
    {
      preHandler: manageGuard,
      schema: {
        ...byId,
        body: {
          type: "object",
          additionalProperties: false,
          required: ["name"],
          properties: { name: { type: "string", minLength: 1, maxLength: 60 } },
        },
      },
    },
    async (request, reply) => {
      const name = request.body.name.trim();
      if (!name) return reply.code(400).send({ error: "Give the campaign a name." });
      const done = await db.query("UPDATE campaigns SET name = $2 WHERE id = $1 RETURNING 1", [request.params.id, name]);
      if (!done.rows.length) return reply.code(404).send({ error: "Not found." });
      return reply.code(204).send();
    },
  );

  app.post<{ Params: { id: string }; Body: { character: string } }>(
    "/api/admin/campaigns/:id/pin-reset",
    {
      preHandler: manageGuard,
      schema: {
        ...byId,
        body: { type: "object", additionalProperties: false, required: ["character"], properties: { character: uuid } },
      },
    },
    async (request, reply) => {
      const reset = await db.query(
        `UPDATE seats SET pin_hash = NULL, first_device = NULL, failed_count = 0, locked_until = NULL, holder_failed_count = 0, holder_locked_until = NULL
         WHERE campaign_id = $1 AND character_id = $2 RETURNING 1`,
        [request.params.id, request.body.character],
      );
      return reply.code(reset.rows.length ? 204 : 404).send();
    },
  );

  /**
   * Takes a seat from a phone that is lost or unused. The seat stays, with its character, notes and,
   * for the GM, everything that is theirs alone; the phone has to join with the room code again.
   */
  app.post<{ Params: { id: string }; Body: { character?: string; gm?: true } }>(
    "/api/admin/campaigns/:id/free",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      onRequest: manageGuard,
      schema: {
        ...byId,
        body: {
          type: "object",
          additionalProperties: false,
          properties: { character: uuid, gm: { const: true } },
          oneOf: [{ required: ["character"] }, { required: ["gm"] }],
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const { character } = request.body;
      const own = await managingDevice(request, id);
      const phone = sendersPhone(request);
      const freed = await db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          `SELECT id FROM seats WHERE campaign_id = $1
             AND ${character ? "character_id = $2::uuid" : "kind = 'gm' AND $2::uuid IS NULL"} FOR UPDATE`,
          [id, character ?? null],
        );
        const seat = rows[0]?.id;
        if (!seat) return false;
        // The device itself goes, not only its seat: it may hold the right to manage the campaign.
        // The sender's own phone only leaves the seat, in use or not: deleting it would sign the manager
        // out, or drop the campaign from the phone.
        await tx.query(
          `DELETE FROM devices WHERE seat_id = $1 AND token_hash <> $2
             AND ($3::text IS NULL OR phone_hash IS DISTINCT FROM $3)`,
          [seat, own ?? "", phone ? digest(phone) : null],
        );
        await tx.query("UPDATE devices SET seat_id = NULL WHERE seat_id = $1", [seat]);
        if (character) {
          await tx.query(
            `UPDATE seats SET pin_hash = NULL, first_device = NULL, failed_count = 0, locked_until = NULL,
               holder_failed_count = 0, holder_locked_until = NULL WHERE id = $1`,
            [seat],
          );
        }
        return true;
      });
      if (!freed) return reply.code(404).send({ error: "Not found." });
      const { rows } = await db.query<{ id: string }>(
        "SELECT id FROM game_sessions WHERE campaign_id = $1 ORDER BY number DESC LIMIT 1",
        [id],
      );
      if (rows[0]) await sessions.refresh(rows[0].id);
      return reply.code(204).send();
    },
  );

  app.delete<{ Params: { id: string; character: string } }>(
    "/api/admin/campaigns/:id/characters/:character",
    { preHandler: manageGuard, schema: { params: { type: "object", properties: { id: uuid, character: uuid } } } },
    async (request, reply) => {
      const { id, character } = request.params;
      const { rows } = await db.query<{ id: string }>("SELECT id FROM game_sessions WHERE campaign_id = $1", [id]);
      if (!rows[0]) return reply.code(404).send({ error: "Not found." });
      const view = await sessions.view(rows[0].id, { seat: "", kind: "gm" });
      const portrait = view.characters.find((c) => c.id === character)?.portrait?.split("/").at(-1);
      const seat = await db.query<{ id: string }>("SELECT id FROM seats WHERE campaign_id = $1 AND character_id = $2", [
        id,
        character,
      ]);
      if (seat.rows[0]) await sessions.eraseOwnNotes(rows[0].id, seat.rows[0].id);
      // The seat first, so that no phone is left pointing at a character that is gone.
      await db.query("DELETE FROM seats WHERE campaign_id = $1 AND character_id = $2", [id, character]);
      if (!(await sessions.erase(rows[0].id, character))) return reply.code(404).send({ error: "Not found." });
      const file = await db.query<{ path: string }>(
        "DELETE FROM files WHERE id::text = $1 AND campaign_id = $2 AND kind = 'portrait' RETURNING path",
        [portrait ?? "", id],
      );
      if (file.rows[0]) await unlink(file.rows[0].path).catch(() => undefined);
      return reply.code(204).send();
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

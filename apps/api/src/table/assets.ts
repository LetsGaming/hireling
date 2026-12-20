import type { SystemDefinition } from "@hireling/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Db } from "../db/db.js";
import type { Viewer } from "../session/project.js";
import type { Sessions } from "../session/service.js";

export interface Asset {
  /** Absent for a statblock of the rulebook, which is used as it is. */
  id?: string;
  kind: "enemy" | "item";
  name: string;
  version: number;
  /** Pool maxima of an enemy. Never sent to players. */
  pools?: Record<string, number>;
  note?: string;
  /** The player who saved it, when a player did. */
  by?: string;
  /** The viewer saved it. */
  mine?: true;
  fromBook?: true;
}

export interface AssetOptions {
  db: Db;
  sessions: Sessions;
  member: (request: FastifyRequest) => Promise<{ sessionId: string; campaignId: string; viewer: Viewer } | null>;
  definitionOf: (campaignId: string) => Promise<SystemDefinition>;
}

const MAX_HITS = 20;
/** Saved names one player seat may have. */
const MAX_SAVED = 200;
const NAME = { type: "string", minLength: 1, maxLength: 120 } as const;

/**
 * What a table saves to use again. Using one copies it, so changing or removing it later leaves what
 * is already on the table, and what was, as it is.
 */
export function registerAssetRoutes(app: FastifyInstance, { db, sessions, member, definitionOf }: AssetOptions): void {
  /** The newest version of every saved name the viewer may see. */
  async function saved(campaignId: string, gm: boolean, seat: string): Promise<Asset[]> {
    const { rows } = await db.query<{
      id: string;
      kind: Asset["kind"];
      name: string;
      version: number;
      body: { pools?: Record<string, number>; note?: string };
      seat_id: string | null;
      by: string | null;
    }>(
      `SELECT DISTINCT ON (a.kind, lower(a.name), a.audience) a.id, a.kind, a.name, a.version, a.body, a.seat_id,
              s.display_name AS by
       FROM assets a LEFT JOIN seats s ON s.id = a.seat_id
       WHERE a.campaign_id = $1 AND ($2 OR a.audience = 'player')
       ORDER BY a.kind, lower(a.name), a.audience, a.version DESC`,
      [campaignId, gm],
    );
    return rows.map(({ id, kind, name, version, body, seat_id: author, by }) => ({
      id,
      kind,
      name,
      version: Number(version),
      ...(by ? { by } : {}),
      ...(author === seat ? { mine: true as const } : {}),
      // Numbers are the GM's, whatever a stored asset happens to hold.
      ...(gm && body.pools ? { pools: body.pools } : {}),
      ...(body.note !== undefined ? { note: body.note } : {}),
    }));
  }

  app.get<{ Querystring: { q: string; saved: boolean } }>(
    "/api/table/assets",
    { schema: { querystring: {
            type: "object",
            properties: { q: { ...NAME, minLength: 0, default: "" }, saved: { type: "boolean", default: false } },
          },
        },
      },
    async (request, reply) => {
      const who = await member(request);
      if (!who) return reply.code(401).send({ error: "Choose a character first." });
      const gm = who.viewer.kind === "gm";
      const asked = request.query.q.trim().toLowerCase();
      // The book's statblocks are the Gamemaster's.
      const statblocks: Asset[] =
        gm && asked && !request.query.saved
          ? (await definitionOf(who.campaignId)).entities.filter((e) => e.audience === "gm").map((entity) => ({
              kind: "enemy",
              name: entity.label,
              version: 1,
              pools: Object.fromEntries(
                Object.entries(entity.pools ?? {}).flatMap(([id, pool]) => (pool.max ? [[id, pool.max]] : [])),
              ),
              fromBook: true,
            }))
          : [];
      return [...(await saved(who.campaignId, gm, who.viewer.seat)), ...statblocks]
        .filter((asset) => asset.name.toLowerCase().includes(asked))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, MAX_HITS);
    },
  );

  app.post<{ Body: { npc?: string; kind?: Asset["kind"]; name?: string; note?: string } }>(
    "/api/table/assets",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: {
            npc: { type: "string", format: "uuid" },
            kind: { enum: ["enemy", "item"] },
            name: NAME,
            note: { type: "string", maxLength: 2000 },
          },
        },
      },
    },
    async (request, reply) => {
      const who = await member(request);
      if (!who) return reply.code(401).send({ error: "Choose a character first." });
      const gm = who.viewer.kind === "gm";
      const { npc, note } = request.body;
      let { name, kind } = request.body;
      let pools: Record<string, number> | undefined;
      if (npc !== undefined) {
        // Also one that has left the table, so that it can still be kept afterwards.
        const all = gm ? await sessions.everyNpc(who.sessionId) : undefined;
        const found = all?.get(npc);
        if (!all || !found) return reply.code(404).send({ error: "Not found." });
        kind = "enemy";
        const stem = (label: string) => label.replace(/ \d+$/, "");
        // One of a numbered group is kept under the group's name, so that adding it again numbers afresh.
        const grouped = [...all].some(([id, other]) => id !== npc && stem(other.label) === stem(found.label));
        name ??= grouped ? stem(found.label) : found.label;
        pools = Object.fromEntries(Object.entries(found.pools ?? {}).map(([id, pool]) => [id, pool.max]));
      }
      if (!name || !kind) return reply.code(400).send({ error: "Give it a name." });
      const audience = gm ? "gm" : "player";
      if (!gm) {
        const { rows } = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM assets WHERE seat_id = $1", [
          who.viewer.seat,
        ]);
        if ((rows[0]?.count ?? 0) >= MAX_SAVED)
          return reply.code(409).send({ error: "You have saved too many names. Delete some first." });
      }
      const id = crypto.randomUUID();
      await db.query(
        `INSERT INTO assets (id, campaign_id, version, kind, name, audience, body, seat_id)
         SELECT $1, $2, COALESCE(MAX(version), 0) + 1, $3, $4, $5, $6::jsonb, $7 FROM assets
         WHERE campaign_id = $2 AND kind = $3 AND lower(name) = lower($4) AND audience = $5`,
        [id, who.campaignId, kind, name, audience, JSON.stringify({ pools, note }), gm ? null : who.viewer.seat],
      );
      return reply.code(201).send({ id });
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/table/assets/:id",
    { schema: { params: { type: "object", properties: { id: { type: "string", format: "uuid" } } } } },
    async (request, reply) => {
      const who = await member(request);
      if (!who) return reply.code(401).send({ error: "Choose a character first." });
      // Every version of that name goes, a player's own and those nobody owns. A player only removes what they saved themselves; a name
      // saved before authors were kept has none, and stays open to every player.
      const gone = await db.query(
        `DELETE FROM assets a USING assets chosen
         WHERE chosen.id = $1 AND chosen.campaign_id = $2
           AND ($3 OR (chosen.audience = 'player' AND (chosen.seat_id IS NULL OR chosen.seat_id = $4)))
           AND a.campaign_id = chosen.campaign_id AND a.kind = chosen.kind
           AND ($3 OR a.seat_id IS NULL OR a.seat_id = $4)
           AND lower(a.name) = lower(chosen.name) AND a.audience = chosen.audience RETURNING 1`,
        [request.params.id, who.campaignId, who.viewer.kind === "gm", who.viewer.seat],
      );
      return reply.code(gone.rows.length ? 204 : 404).send();
    },
  );
}

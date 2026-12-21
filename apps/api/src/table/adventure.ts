import multipart from "@fastify/multipart";
import type { ImporterApi, SystemDefinition } from "@hireling/shared";
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { Db } from "../db/db.js";
import { type Importer, ImporterError } from "../imports/client.js";
import { foldTitle } from "../lookup/documents.js";
import { byTitle, named, type Titled } from "../lookup/mentions.js";
import type { Viewer } from "../session/project.js";
import type { Sessions } from "../session/service.js";
import type { SessionEvent, SessionState } from "../session/state.js";
import { TableError } from "./store.js";
import { abandoned, MAX_UPLOAD_BYTES, readingPdf } from "./upload.js";

type Adventure = ImporterApi["schemas"]["Adventure"];

export interface AdventureOptions {
  db: Db;
  importer: Importer;
  dataDir: string;
  /** For whoever may manage the campaign in the URL. */
  guard: preHandlerHookHandler;
  /** For whoever may manage any campaign. */
  anyGuard: preHandlerHookHandler;
  member: (request: FastifyRequest) => Promise<{ sessionId: string; campaignId: string; viewer: Viewer } | null>;
  sessions: Sessions;
  /** The campaign whose GM content the sender may read now: as its GM, or warned and allowed. */
  reader: (request: FastifyRequest) => Promise<string | null>;
  definitionOf: (campaignId: string) => Promise<SystemDefinition>;
  settingEntries: (campaignId: string) => Promise<Titled[]>;
}

const byId = { params: { type: "object", properties: { id: { type: "string", format: "uuid" } } } };

/** What is told to whoever uploads: numbers only. That person may well be one of the players. */
const counts = ({ scenes }: Adventure) => ({
  scenes: scenes.length,
  threats: scenes.reduce((sum, scene) => sum + scene.npcs.length, 0),
  tests: scenes.reduce((sum, scene) => sum + scene.tests.length, 0),
  facts: scenes.reduce((sum, scene) => sum + scene.facts.length, 0),
});

const MAX_NAME = 120;
const MAX_NOTES = 4000;
const MAX_COUNT = 50;

function setUp(
  scene: Adventure["scenes"][number],
  source: string,
  state: SessionState,
  definition: SystemDefinition,
): SessionEvent[] {
  const name = scene.title.trim().slice(0, MAX_NAME) || `Page ${scene.page}`;
  // The title too: a replaced adventure has other scenes at the same places.
  const own = `${source}:${name}`;
  const there = Object.entries(state.scenes).find(([, held]) => held.source === own || held.source === source);
  if (there) return state.scene === there[0] ? [] : [{ type: "scene-opened", scene: there[0], by: "gm" }];

  const notes = scene.text.trim().slice(0, MAX_NOTES);
  const events: SessionEvent[] = [
    { type: "scene-added", id: crypto.randomUUID(), name, by: "gm", source: own, ...(notes ? { notes } : {}) },
  ];
  for (const npc of scene.npcs) {
    const label = npc.name.trim().slice(0, MAX_NAME);
    const known = definition.entities.find((e) => e.label.toLowerCase() === label.toLowerCase());
    const pools = Object.entries(known?.pools ?? {}).filter(([, pool]) => pool.max);
    const count = Math.max(1, Math.min(MAX_COUNT, Math.floor(npc.count ?? 1)));
    for (let i = 0; label && i < count; i++) {
      events.push({
        type: "npc-added",
        id: crypto.randomUUID(),
        label: count === 1 ? label : `${label} ${i + 1}`,
        listed: false,
        pools: Object.fromEntries(pools.map(([id, pool]) => [id, { value: 0, max: pool.max }])),
      });
    }
  }
  return events;
}

export async function registerAdventureRoutes(app: FastifyInstance, options: AdventureOptions): Promise<void> {
  const { db, importer, dataDir, guard, anyGuard, member, definitionOf, sessions, settingEntries, reader } = options;
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 4 } });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof TableError) return reply.code(403).send({ error: error.reason });
    if (error instanceof ImporterError) {
      if (error.status === 0) return reply.code(502).send({ error: error.message });
      return reply.code(422).send({ error: "The adventure could not be read with this profile." });
    }
    throw error;
  });

  const stored = async (campaignId: string): Promise<Adventure | null> => {
    const { rows } = await db.query<{ body: Adventure }>("SELECT body FROM adventures WHERE campaign_id = $1", [campaignId]);
    return rows[0]?.body ?? null;
  };

  app.get("/api/admin/adventure-profiles", { preHandler: anyGuard }, () => importer.adventureProfiles());

  app.get<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id/adventure",
    { preHandler: guard, schema: byId },
    async (request, reply) => {
      const adventure = await stored(request.params.id);
      // Having none is not a fault, so it is not answered as one.
      return adventure ? counts(adventure) : reply.code(204).send();
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id/adventure",
    { preHandler: guard, schema: byId },
    async (request, reply) => {
      const known = await db.query("SELECT 1 FROM campaigns WHERE id = $1", [request.params.id]);
      if (known.rows.length === 0) return reply.code(404).send({ error: "Not found." });
      const upload = await request.file();
      const profile = upload?.fields["profile"];
      if (!upload || !profile || Array.isArray(profile) || profile.type !== "field") {
        return reply.code(400).send({ error: "Send the profile, then the file." });
      }
      const received = await readingPdf(upload, dataDir, (path) => importer.adventure(path, String(profile.value)));
      if (!received.ok) return reply.code(received.status).send({ error: received.error });
      if (abandoned(request)) return reply;
      await db.query(
        `INSERT INTO adventures (campaign_id, body) VALUES ($1, $2::jsonb)
         ON CONFLICT (campaign_id) DO UPDATE SET body = excluded.body`,
        [request.params.id, JSON.stringify(received.value)],
      );
      return counts(received.value);
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/admin/campaigns/:id/adventure",
    { preHandler: guard, schema: byId },
    async (request, reply) => {
      const gone = await db.query("DELETE FROM adventures WHERE campaign_id = $1 RETURNING 1", [request.params.id]);
      return reply.code(gone.rows.length ? 204 : 404).send();
    },
  );

  /**
   * Puts a scene on the table in one step, its threats unseen. Its text stays the GM's reading: only
   * the GM makes a fact of it. A scene set up before is only switched to.
   */
  app.post<{ Params: { index: number } }>(
    "/api/table/adventure/scenes/:index/open",
    { schema: { params: { type: "object", properties: { index: { type: "integer", minimum: 0 } } } } },
    async (request, reply) => {
      const who = await member(request);
      const adventure = who?.viewer.kind === "gm" ? await stored(who.campaignId) : null;
      const scene = adventure?.scenes[request.params.index];
      if (!who || !scene) return reply.code(404).send({ error: "Not found." });
      const definition = await definitionOf(who.campaignId);
      const source = `adventure:${request.params.index}`;
      await sessions.prepare(who.sessionId, (state) => setUp(scene, source, state, definition));
      return reply.code(204).send();
    },
  );

  /** The whole adventure, for whoever may read it. Anyone else is told there is none. */
  app.get("/api/table/adventure", async (request, reply) => {
    const campaignId = await reader(request);
    const adventure = campaignId === null ? null : await stored(campaignId);
    if (campaignId === null || !adventure) return reply.code(404).send({ error: "Not found." });
    const entities = (await definitionOf(campaignId)).entities;
    const poolsOf = (name: string) => {
      const found = entities.find((e) => e.label.toLowerCase() === name.toLowerCase());
      const pools = Object.entries(found?.pools ?? {}).flatMap(([id, pool]) => (pool.max ? [[id, pool.max]] : []));
      return pools.length > 0 ? { pools: Object.fromEntries(pools) } : {};
    };
    const setting = byTitle(await settingEntries(campaignId));
    return {
      scenes: adventure.scenes.map((scene) => {
        const npcs = scene.npcs.map((npc) => {
          const entry = setting.get(foldTitle(npc.name))?.id;
          return { ...npc, ...poolsOf(npc.name), ...(entry ? { entry } : {}) };
        });
        const text = [scene.title, scene.text, ...scene.facts.flatMap((fact) => [fact.title, fact.text])].join("\n");
        // A threat that opens its entry is not listed a second time.
        const threats = new Set(npcs.map((npc) => npc.entry));
        const links = named(text, setting).filter((entry) => !threats.has(entry.id));
        return { ...scene, npcs, ...(links.length > 0 ? { links } : {}) };
      }),
    };
  });
}

import type { FastifyInstance, FastifyReply } from "fastify";
import type { Db } from "../db/db.js";
import { unstorable } from "../input.js";
import { createSystemStore } from "../systems/store.js";
import { libraryPicture, libraryPicturesBy, pictureParams, sendPicture, withPicture } from "./pictures.js";
import { type Contents, contents, type RuleEntry, type RuleView, ruleView, searchRules } from "./rules.js";

/** Above what search as you type sends. */
const LIMIT = { rateLimit: { max: 240, timeWindow: "1 minute" } };

const querystring = {
  type: "object",
  properties: { q: { type: "string", maxLength: 100, default: "" }, warned: { type: "string" } },
};

interface Query {
  q: string;
  /** "1" once the reader has accepted the warning before the GM and setting chapters. */
  warned?: string;
}

/** One book's latest definition, with the entries already worked out from it. */
interface Held {
  version: number;
  stamp: string;
  entries: RuleEntry[];
  views: Map<string, RuleView>;
  contents: Map<boolean, Contents>;
}

/**
 * Reading a rulebook without a campaign, open to whoever reaches the server. It reads the stored
 * definitions alone: nothing a campaign changed or added, and of the uploaded files only the
 * pictures of a book whose licence allows it.
 */
export function registerLibraryRoutes(app: FastifyInstance, db: Db, dataDir?: string): void {
  const systems = createSystemStore(db);
  /**
   * The latest definition of each book, so that typing does not load the whole of it every time.
   * Kept by the time its row was written: a book removed and imported again gets the same version number.
   */
  const cache = new Map<string, Held>();

  async function heldOf(system: string): Promise<Held | null> {
    if (unstorable(system)) return null;
    const { rows } = await db.query<{ version: number; stamp: string }>(
      `SELECT version, created_at::text AS stamp FROM definitions
       WHERE system_id = $1 ORDER BY version DESC LIMIT 1`,
      [system],
    );
    const [latest] = rows;
    if (!latest) {
      cache.delete(system);
      return null;
    }
    const kept = cache.get(system);
    if (kept?.stamp === latest.stamp) return kept;
    const definition = await systems.load(system, Number(latest.version));
    if (!definition) return null;
    const held: Held = { version: Number(latest.version), stamp: latest.stamp, entries: definition.ruleEntries, views: new Map(), contents: new Map() };
    cache.set(system, held);
    return held;
  }

  /** `visibleTo` checks the audience alone, so the setting chapter is taken out here. */
  const shownOf = (entries: RuleEntry[], warned: boolean) =>
    warned ? entries : entries.filter((entry) => !entry.setting);

  /** An entry as one kind of reader sees it, worked out once. Only what exists is kept. */
  function viewOf({ entries, views }: Held, id: string, warned: boolean): RuleView | null {
    const key = `${warned} ${id}`;
    const kept = views.get(key);
    if (kept) return kept;
    const view = ruleView(shownOf(entries, warned), id, warned);
    if (view) views.set(key, view);
    return view;
  }

  const notFound = (reply: FastifyReply) => reply.code(404).send({ error: "Not found." });

  app.get<{ Params: { system: string }; Querystring: Query }>(
    "/api/library/:system/rules",
    { config: LIMIT, schema: { querystring } },
    async (request, reply) => {
      const entries = (await heldOf(request.params.system))?.entries;
      if (!entries) return notFound(reply);
      const warned = request.query.warned === "1";
      const hits = searchRules(shownOf(entries, warned), request.query.q, warned);
      // So that the list can mark them, as the entry itself does.
      const gmOnly = new Set(entries.filter((entry) => entry.audience === "gm").map((entry) => entry.id));
      return hits.map((hit) => (gmOnly.has(hit.id) ? { ...hit, audience: "gm" } : hit));
    },
  );

  app.get<{ Params: { system: string }; Querystring: Query }>(
    "/api/library/:system/contents",
    { config: LIMIT, schema: { querystring } },
    async (request, reply) => {
      const held = await heldOf(request.params.system);
      if (!held) return notFound(reply);
      const warned = request.query.warned === "1";
      let tree = held.contents.get(warned);
      if (!tree) held.contents.set(warned, (tree = contents(shownOf(held.entries, warned), warned)));
      // Asked each time, as for an entry: whether pictures are shown can change.
      const top = tree.sections.map((node) => node.id);
      const pictures = await libraryPicturesBy(db, request.params.system, held.version, top);
      return { ...tree, sections: tree.sections.map((node) => withPicture(node, pictures)) };
    },
  );

  app.get<{ Params: { system: string; id: string }; Querystring: Query }>(
    "/api/library/:system/rules/:id",
    { config: LIMIT, schema: { querystring } },
    async (request, reply) => {
      const held = await heldOf(request.params.system);
      const found = held && viewOf(held, request.params.id, request.query.warned === "1");
      if (!found) return notFound(reply);
      // Asked each time: a removed picture must not live on in the kept view.
      const ids = [found.id, ...found.parts.map((part) => part.id)];
      const pictures = await libraryPicturesBy(db, request.params.system, held.version, ids);
      const parts = found.parts.map((part) => ({ ...part, pictures: pictures.get(part.id) ?? [] }));
      return { ...found, parts, pictures: pictures.get(found.id) ?? [], book: false };
    },
  );

  app.get<{ Params: { system: string; picture: string }; Querystring: Query }>(
    "/api/library/:system/pictures/:picture",
    { config: LIMIT, schema: { querystring, params: pictureParams } },
    async (request, reply) => {
      const { system, picture } = request.params;
      const held = await heldOf(system);
      if (!held || !dataDir) return notFound(reply);
      const found = await libraryPicture(db, system, held.version, picture);
      // The entry decides, by the same filter as its text.
      if (!found || !viewOf(held, found.entry, request.query.warned === "1")) return notFound(reply);
      return sendPicture(reply, dataDir, found.job, picture);
    },
  );
}

import type { FastifyInstance, FastifyReply } from "fastify";
import type { Db } from "../db/db.js";
import { unstorable } from "../input.js";
import { createSystemStore } from "../systems/store.js";
import { type RuleEntry, type RuleView, ruleView, searchRules } from "./rules.js";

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
  stamp: string;
  entries: RuleEntry[];
  views: Map<string, RuleView>;
}

/**
 * Reading a rulebook without a campaign, open to whoever reaches the server. It reads the stored
 * definitions alone: nothing a campaign changed or added, and no uploaded file.
 */
export function registerLibraryRoutes(app: FastifyInstance, db: Db): void {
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
    const held: Held = { stamp: latest.stamp, entries: definition.ruleEntries, views: new Map() };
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

  app.get<{ Params: { system: string; id: string }; Querystring: Query }>(
    "/api/library/:system/rules/:id",
    { config: LIMIT, schema: { querystring } },
    async (request, reply) => {
      const held = await heldOf(request.params.system);
      const found = held && viewOf(held, request.params.id, request.query.warned === "1");
      return found ? { ...found, book: false } : notFound(reply);
    },
  );
}

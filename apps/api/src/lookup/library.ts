import type { FastifyInstance, FastifyReply } from "fastify";
import type { Db } from "../db/db.js";
import { unstorable } from "../input.js";
import { createSystemStore } from "../systems/store.js";
import { type RuleEntry, ruleView, searchRules } from "./rules.js";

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

/**
 * Reading a rulebook without a campaign, open to whoever reaches the server. It reads the stored
 * definitions alone: nothing a campaign changed or added, and no uploaded file.
 */
export function registerLibraryRoutes(app: FastifyInstance, db: Db): void {
  const systems = createSystemStore(db);
  /** The latest version of each book, so that typing does not load the whole definition every time. */
  const cache = new Map<string, { version: number; entries: RuleEntry[] }>();

  async function entriesOf(system: string): Promise<RuleEntry[] | null> {
    if (unstorable(system)) return null;
    const { rows } = await db.query<{ version: number | null }>(
      "SELECT MAX(version) AS version FROM definitions WHERE system_id = $1",
      [system],
    );
    const version = Number(rows[0]?.version ?? 0);
    if (!version) return null;
    const kept = cache.get(system);
    if (kept?.version === version) return kept.entries;
    const definition = await systems.load(system, version);
    if (!definition) return null;
    cache.set(system, { version, entries: definition.ruleEntries });
    return definition.ruleEntries;
  }

  /** `visibleTo` checks the audience alone, so the setting chapter is taken out here. */
  const shownOf = (entries: RuleEntry[], warned: boolean) =>
    warned ? entries : entries.filter((entry) => !entry.setting);

  const notFound = (reply: FastifyReply) => reply.code(404).send({ error: "Not found." });

  app.get<{ Params: { system: string }; Querystring: Query }>(
    "/api/library/:system/rules",
    { config: LIMIT, schema: { querystring } },
    async (request, reply) => {
      const entries = await entriesOf(request.params.system);
      if (!entries) return notFound(reply);
      const warned = request.query.warned === "1";
      return searchRules(shownOf(entries, warned), request.query.q, warned);
    },
  );

  app.get<{ Params: { system: string; id: string }; Querystring: Query }>(
    "/api/library/:system/rules/:id",
    { config: LIMIT, schema: { querystring } },
    async (request, reply) => {
      const entries = await entriesOf(request.params.system);
      const warned = request.query.warned === "1";
      const found = entries && ruleView(shownOf(entries, warned), request.params.id, warned);
      return found ? { ...found, book: false } : notFound(reply);
    },
  );
}

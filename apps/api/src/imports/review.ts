import { isDeepStrictEqual } from "node:util";
import { type Issue, type SystemDefinition, validateDefinition } from "@hireling/shared";
import type { Db, Queryable } from "../db/db.js";
import { createSystemStore } from "../systems/store.js";
import type { ImportDraft } from "./client.js";

const LISTS = [
  "attributes",
  "skills",
  "pools",
  "conditions",
  "testCategories",
  "keywords",
  "abilities",
  "items",
  "entityTypes",
  "entities",
  "cardFields",
  "ruleEntries",
  "derived",
  "goalTables",
] as const;

export type ListName = (typeof LISTS)[number];
export type Confidence = "high" | "check" | "low";
export type ReviewStatus = "pending" | "accepted" | "skipped";

export const isListName = (value: string): value is ListName => (LISTS as readonly string[]).includes(value);

export interface ReviewEntry {
  list: ListName;
  id: string;
  confidence: Confidence;
  reason: string | null;
  page: number | null;
  audience: "player" | "gm";
  status: ReviewStatus;
  edited: boolean;
  /** Withheld for GM-only entries unless the reviewer asked to see them. */
  body: Record<string, unknown> | null;
  /** The book's pictures in this rule entry, told only with its body. */
  pictures?: { id: string; page: number; width: number; height: number }[];
}

export interface EntryFilter {
  list?: ListName;
  confidence?: Confidence;
  status?: ReviewStatus;
  revealGm?: boolean;
  id?: string;
}

type Item = Record<string, unknown> & { id: string; audience?: "player" | "gm" };

export class UnknownEntryError extends Error {}

/** Why a seed was refused, for the interface to put into words. */
export type SeedProblem =
  /** Something about a GM entry. It says no more, because anything more would tell what the entry is. */
  | { code: "gm" }
  | { code: "system" }
  | { code: "shape"; list: ListName; id: string; field: string | null }
  | { code: "duplicate-id" | "no-maximum" | "cost-without-action"; list: ListName; id: string }
  | { code: "missing-outcome"; list: ListName; id: string; targetId: string; outcome: string }
  /** Without a target when the target is a GM entry. */
  | { code: "unknown-reference"; list: ListName; id: string; targetLists?: ListName[]; targetId?: string };

export class SeedRefusedError extends Error {
  constructor(readonly problems: SeedProblem[]) {
    super("The accepted entries do not fit together.");
  }
}

export function createReviewStore(db: Db) {
  const systems = createSystemStore(db);

  async function systemOf(jobId: string, source: Queryable = db): Promise<SystemDefinition["system"]> {
    const { rows } = await source.query<{ system: SystemDefinition["system"] }>(
      "SELECT system FROM import_jobs WHERE id = $1 AND system IS NOT NULL",
      [jobId],
    );
    if (!rows[0]) throw new UnknownEntryError(jobId);
    return rows[0].system;
  }

  return {
    /** Stores a finished draft. Edits a reviewer made to this system before are applied again. */
    async load(jobId: string, draft: ImportDraft): Promise<void> {
      const definition = draft.definition as SystemDefinition;
      const reports = new Map(draft.entries.map((e) => [`${e.list_name}/${e.id}`, e]));
      await db.transaction(async (tx) => {
        await tx.query("UPDATE import_jobs SET system = $2, goal = $3, missing_goal_values = $4 WHERE id = $1", [
          jobId,
          JSON.stringify(definition.system),
          definition.goal ? JSON.stringify(definition.goal) : null,
          JSON.stringify(draft.missing_goal_values ?? []),
        ]);
        await tx.query("DELETE FROM draft_entries WHERE job_id = $1", [jobId]);
        const kept = await tx.query<{ list: string; id: string; body: Item }>(
          "SELECT list, id, body FROM entry_edits WHERE system_id = $1",
          [definition.system.id],
        );
        const edits = new Map(kept.rows.map((row) => [`${row.list}/${row.id}`, row.body]));
        // The latest decision about each entry, taken from the imports of this system that are still there.
        const earlier = await tx.query<{ list: string; id: string; status: ReviewStatus; body: Item }>(
          `SELECT DISTINCT ON (d.list, d.id) d.list, d.id, d.status, d.body
           FROM draft_entries d JOIN import_jobs j ON j.id = d.job_id
           WHERE j.system->>'id' = $1 AND d.job_id <> $2 AND d.status <> 'pending'
           ORDER BY d.list, d.id, j.created_at DESC`,
          [definition.system.id, jobId],
        );
        const decided = new Map(earlier.rows.map((row) => [`${row.list}/${row.id}`, row]));

        for (const list of LISTS) {
          // The order of a draft is the order of the book.
          for (const [position, item] of ((definition[list] ?? []) as Item[]).entries()) {
            const key = `${list}/${item.id}`;
            const report = reports.get(key);
            const edit = edits.get(key);
            const body = edit ? keepingSetting(edit, item) : item;
            const before = decided.get(key);
            // Left out stays left out. An approval holds only for what was approved.
            const status =
              before && (before.status === "skipped" || isDeepStrictEqual(before.body, body)) ? before.status : undefined;
            await tx.query(
              `INSERT INTO draft_entries
                 (job_id, list, id, confidence, reason, page, audience, status, edited, body, position)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
              [
                jobId,
                list,
                item.id,
                report?.confidence ?? "check",
                report?.reason ?? null,
                report?.page ?? null,
                body.audience ?? "player",
                status ?? (edit ? "accepted" : "pending"),
                Boolean(edit),
                JSON.stringify(body),
                position,
              ],
            );
          }
        }
      });
    },

    async entries(jobId: string, filter: EntryFilter = {}): Promise<ReviewEntry[]> {
      const { rows } = await db.query<ReviewEntry>(
        `SELECT list, id, confidence, reason, page, audience, status, edited, body FROM draft_entries
         WHERE job_id = $1
           AND ($2::text IS NULL OR list = $2)
           AND ($2::text IS NULL OR $5::text IS NOT NULL OR $6::boolean OR audience <> 'gm')
           AND ($3::text IS NULL OR confidence = $3)
           AND ($4::text IS NULL OR status = $4)
           AND ($5::text IS NULL OR id = $5)
         ORDER BY CASE confidence WHEN 'low' THEN 0 WHEN 'check' THEN 1 ELSE 2 END,
           audience = 'gm',
           CASE WHEN audience = 'gm' THEN md5(list || '/' || id) END,
           list, position, page, id`,
        [
          jobId,
          filter.list ?? null,
          filter.confidence ?? null,
          filter.status ?? null,
          filter.id ?? null,
          filter.revealGm === true,
        ],
      );
      const shown = rows.map((row) =>
        row.audience === "gm" && !filter.revealGm ? { ...row, reason: null, page: null, body: null } : row,
      );
      const { rows: pictures } = await db.query<{ entry: string; id: string; page: number; width: number; height: number }>(
        "SELECT entry, id, page, width, height FROM book_pictures WHERE job_id = $1 ORDER BY number",
        [jobId],
      );
      const held = new Map<string, NonNullable<ReviewEntry["pictures"]>>();
      for (const { entry, ...picture } of pictures) held.set(entry, [...(held.get(entry) ?? []), picture]);
      return shown.map((row) => {
        const own = row.list === "ruleEntries" && row.body !== null ? held.get(row.id) : undefined;
        return own ? { ...row, pictures: own } : row;
      });
    },

    async edit(jobId: string, list: ListName, id: string, body: Record<string, unknown>): Promise<void> {
      const system = await systemOf(jobId);
      await db.transaction(async (tx) => {
        const found = await tx.query<{ body: Item }>(
          "SELECT body FROM draft_entries WHERE job_id = $1 AND list = $2 AND id = $3 FOR UPDATE",
          [jobId, list, id],
        );
        if (!found.rows[0]) throw new UnknownEntryError(`${list}/${id}`);
        const stored = keepingSetting({ ...body, id }, found.rows[0].body);
        await tx.query(
          `UPDATE draft_entries SET body = $4, edited = true, status = 'accepted', audience = $5
           WHERE job_id = $1 AND list = $2 AND id = $3`,
          [jobId, list, id, JSON.stringify(stored), body["audience"] === "gm" ? "gm" : "player"],
        );
        await tx.query(
          `INSERT INTO entry_edits (system_id, list, id, body) VALUES ($1, $2, $3, $4)
           ON CONFLICT (system_id, list, id) DO UPDATE SET body = excluded.body`,
          [system.id, list, id, JSON.stringify(stored)],
        );
      });
    },

    async setStatus(jobId: string, list: ListName, id: string, status: ReviewStatus): Promise<void> {
      const updated = await db.query(
        "UPDATE draft_entries SET status = $4 WHERE job_id = $1 AND list = $2 AND id = $3 RETURNING 1",
        [jobId, list, id, status],
      );
      if (updated.rows.length === 0) throw new UnknownEntryError(`${list}/${id}`);
    },

    /** Bulk accept. Only pending entries the importer is sure of. */
    async acceptHighConfidence(jobId: string): Promise<{ list: ListName; id: string; audience: string }[]> {
      const { rows } = await db.query<{ list: ListName; id: string; audience: string }>(
        `UPDATE draft_entries SET status = 'accepted'
         WHERE job_id = $1 AND status = 'pending' AND confidence = 'high' RETURNING list, id, audience`,
        [jobId],
      );
      return rows;
    },

    /** Takes back a bulk accept. What was skipped or reopened since stays as it is. */
    async unaccept(jobId: string, entries: { list: ListName; id: string }[]): Promise<void> {
      await db.query(
        `UPDATE draft_entries d SET status = 'pending'
         FROM jsonb_to_recordset($2::jsonb) AS e(list text, id text)
         WHERE d.job_id = $1 AND d.list = e.list AND d.id = e.id AND d.status = 'accepted'`,
        [jobId, JSON.stringify(entries)],
      );
    },

    /** Takes what is still undecided and readable. GM entries have their own, unopened way. */
    async acceptRest(jobId: string): Promise<number> {
      const { rows } = await db.query(
        `UPDATE draft_entries SET status = 'accepted'
         WHERE job_id = $1 AND status = 'pending' AND audience <> 'gm' RETURNING 1`,
        [jobId],
      );
      return rows.length;
    },

    /** Lets a reviewer who plays take the GM's entries into the system without reading any of them. */
    async acceptGmUnseen(jobId: string): Promise<number> {
      const { rows } = await db.query(
        `UPDATE draft_entries SET status = 'accepted'
         WHERE job_id = $1 AND status = 'pending' AND audience = 'gm' RETURNING 1`,
        [jobId],
      );
      return rows.length;
    },

    async counts(jobId: string): Promise<Record<ReviewStatus, number>> {
      const { rows } = await db.query<{ status: ReviewStatus; n: number | string }>(
        "SELECT status, count(*) AS n FROM draft_entries WHERE job_id = $1 GROUP BY status",
        [jobId],
      );
      const counts = { pending: 0, accepted: 0, skipped: 0 };
      for (const row of rows) counts[row.status] = Number(row.n);
      return counts;
    },

    /** Turns the accepted entries into the next version of the system definition. */
    async seed(jobId: string): Promise<{ systemId: string; version: number }> {
      const system = await systemOf(jobId);
      const kept = await db.query<{ goal: SystemDefinition["goal"] | null }>(
        "SELECT goal FROM import_jobs WHERE id = $1",
        [jobId],
      );
      const goal = kept.rows[0]?.goal;
      const { rows } = await db.query<{ list: ListName; body: Item }>(
        "SELECT list, body FROM draft_entries WHERE job_id = $1 AND status = 'accepted' ORDER BY list, position, page, id",
        [jobId],
      );
      const lists = Object.fromEntries(LISTS.map((list) => [list, [] as Item[]])) as Record<ListName, Item[]>;
      for (const row of rows) lists[row.list].push(row.body);
      // A system without derived values has no such list, so that its versions stay as they were.
      const { derived, goalTables, ...others } = lists;
      const definition = withoutLinksToLeftOut({
        system,
        ...others,
        ...(goal ? { goal } : {}),
        ...(derived.length ? { derived } : {}),
        ...(goalTables.length ? { goalTables } : {}),
      } as unknown as SystemDefinition);
      const result = validateDefinition(definition);
      if (!result.ok) {
        const gm = await db.query<{ list: ListName; id: string }>(
          "SELECT list, id FROM draft_entries WHERE job_id = $1 AND audience = 'gm'",
          [jobId],
        );
        const hidden = new Set(gm.rows.map((row) => `${row.list}/${row.id}`));
        throw new SeedRefusedError(seedProblems(result.issues, lists, hidden));
      }
      // Finishing again without a change must not make campaigns take a "new" version.
      const latest = await db.query<{ version: number; body: SystemDefinition }>(
        "SELECT version, body FROM definitions WHERE system_id = $1 ORDER BY version DESC LIMIT 1",
        [system.id],
      );
      const current = latest.rows[0];
      // Only for a book finished again: another book's version would lose its seed when this one is removed.
      const again =
        current &&
        isDeepStrictEqual(current.body, result.definition) &&
        (
          await db.query("SELECT 1 FROM seeds WHERE system_id = $1 AND version = $2 AND job_id = $3", [
            system.id,
            current.version,
            jobId,
          ])
        ).rows.length > 0;
      const saved = again && current ? { systemId: system.id, version: Number(current.version) } : await systems.save(definition);
      // Which book a version came from, so a table can open its pages.
      await db.query("INSERT INTO seeds (system_id, version, job_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [
        saved.systemId,
        saved.version,
        jobId,
      ]);
      return saved;
    },
  };
}

/** Where an entry stands in the book is the importer's to say: no edit adds or drops the mark. */
function keepingSetting(edited: Item, imported: Item): Item {
  const body = { ...edited };
  delete body["setting"];
  return imported["setting"] === true ? { ...body, setting: true } : body;
}

function seedProblems(issues: Issue[], lists: Record<ListName, Item[]>, hidden: Set<string>): SeedProblem[] {
  const problems = issues.map((issue): SeedProblem => {
    if (issue.code === "shape") {
      const [, list = "", index, field = null] = issue.path.split("/");
      const id = isListName(list) ? lists[list][Number(index)]?.id : undefined;
      if (!isListName(list) || id === undefined) return { code: "system" };
      if (hidden.has(`${list}/${id}`)) return { code: "gm" };
      const missing = /required property '(\w+)'/.exec(issue.message)?.[1] ?? null;
      return { code: "shape", list, id, field: field ?? missing };
    }
    const { list } = issue;
    if (list === "goal") return { code: "system" };
    if (hidden.has(`${list}/${issue.id}`)) return { code: "gm" };
    if (issue.code === "unknown-reference" && issue.targetLists.some((l) => hidden.has(`${l}/${issue.targetId}`))) {
      return { code: issue.code, list, id: issue.id };
    }
    // What is wrong inside a goal table is put as a field of the wrong shape.
    if ("roll" in issue) {
      return { code: "shape", list, id: issue.id, field: "rows" };
    }
    if (issue.code === "duplicate-value") return { code: "shape", list, id: issue.id, field: "value" };
    // Only the goal kind can name a pool of the GM's, and it was answered above.
    if (issue.code === "gm-pool") return { code: "system" };
    return { ...issue, list };
  });
  const distinct = [...new Map(problems.map((problem) => [JSON.stringify(problem), problem])).values()];
  // Last, so that its place among the others tells nothing.
  return distinct.sort((a, b) => Number(a.code === "gm") - Number(b.code === "gm"));
}

/** Links to entries the reviewer left out are dropped; anything structural stays and is validated. */
function withoutLinksToLeftOut(definition: SystemDefinition): SystemDefinition {
  const rules = new Set(definition.ruleEntries.map(({ id }) => id));
  const targets = new Set([...rules, ...definition.testCategories, ...definition.conditions].map((t) =>
    typeof t === "string" ? t : t.id,
  ));
  const optionalParent = (entry: SystemDefinition["ruleEntries"][number]) => {
    if (entry.parent === undefined || rules.has(entry.parent)) return entry;
    const rest = { ...entry };
    delete rest.parent;
    return rest;
  };
  const optionalRule = <T extends { ruleEntry?: string }>(item: T): T => {
    if (item.ruleEntry === undefined || rules.has(item.ruleEntry)) return item;
    const rest = { ...item };
    delete rest.ruleEntry;
    return rest;
  };
  const abilities = new Set(definition.abilities.map(({ id }) => id));
  const { goal, goalTables, ...rest } = definition;
  // A goal needs a pool the players have and the card field that picks its table.
  const goalFits =
    !goal ||
    (definition.pools.some((pool) => pool.id === goal.pool && pool.scope !== "gm") &&
      definition.cardFields.some((field) => field.id === goal.field));
  return {
    ...rest,
    ...(goalFits && goal ? { goal } : {}),
    ...(goalFits && goalTables ? { goalTables } : {}),
    entities: definition.entities.map((entity) =>
      entity.abilities ? { ...entity, abilities: entity.abilities.filter((id) => abilities.has(id)) } : entity,
    ),
    attributes: definition.attributes.map(optionalRule),
    skills: definition.skills.map(optionalRule),
    testCategories: definition.testCategories.map(optionalRule),
    keywords: definition.keywords.map(optionalRule),
    items: definition.items.map(optionalRule),
    abilities: definition.abilities.map(optionalRule),
    conditions: definition.conditions.map(optionalRule),
    pools: definition.pools.map((pool) =>
      optionalRule(pool.thresholds ? { ...pool, thresholds: pool.thresholds.map(optionalRule) } : pool),
    ),
    ...(definition.derived ? { derived: definition.derived.map(optionalRule) } : {}),
    ruleEntries: definition.ruleEntries.map(optionalParent).map((entry) => ({
      ...entry,
      edges: entry.edges.filter((edge) => targets.has(edge.to)),
    })),
  };
}

export type ReviewStore = ReturnType<typeof createReviewStore>;

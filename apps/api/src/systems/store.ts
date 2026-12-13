import { type SystemDefinition, validateDefinition } from "@hireling/shared";
import type { Db } from "../db/db.js";

export class InvalidDefinitionError extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join("\n"));
  }
}

export function createSystemStore(db: Db) {
  return {
    /** Stores a definition as the next version of its system. Old versions stay for running campaigns. */
    async save(input: unknown): Promise<{ systemId: string; version: number }> {
      const result = validateDefinition(input);
      if (!result.ok) throw new InvalidDefinitionError(result.errors);
      const { system } = result.definition;
      return db.transaction(async (tx) => {
        await tx.query(
          "INSERT INTO systems (id, name) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET name = excluded.name",
          [system.id, system.name],
        );
        const { rows } = await tx.query<{ version: number }>(
          `INSERT INTO definitions (system_id, version, body)
           SELECT $1, COALESCE(MAX(version), 0) + 1, $2::jsonb FROM definitions WHERE system_id = $1
           RETURNING version`,
          [system.id, JSON.stringify(result.definition)],
        );
        const [created] = rows;
        if (!created) throw new Error("the definition was not stored");
        return { systemId: system.id, version: Number(created.version) };
      });
    },

    async load(systemId: string, version?: number): Promise<SystemDefinition | null> {
      const { rows } = await db.query<{ body: SystemDefinition }>(
        `SELECT body FROM definitions WHERE system_id = $1 AND ($2::integer IS NULL OR version = $2)
         ORDER BY version DESC LIMIT 1`,
        [systemId, version ?? null],
      );
      return rows[0]?.body ?? null;
    },
  };
}

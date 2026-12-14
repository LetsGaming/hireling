import { validateDefinition } from "@hireling/shared";
import type { Db } from "../db/db.js";

interface StoredVersion {
  system_id: string;
  version: number;
  campaigns: number;
}

/**
 * Reports every stored definition that the schema of this release no longer accepts. It only reads:
 * the row stays as it is, so a later release or a new import can still use it.
 */
export async function checkDefinitions(db: Db, report: (line: string) => void): Promise<void> {
  const { rows } = await db.query<StoredVersion>(
    `SELECT d.system_id, d.version,
            (SELECT COUNT(*)::integer FROM campaigns c
              WHERE c.system_id = d.system_id AND c.definition_version = d.version) AS campaigns
     FROM definitions d ORDER BY d.system_id, d.version`,
  );
  // One body at a time: a whole book is large.
  for (const { system_id, version, campaigns } of rows) {
    const stored = await db.query<{ body: unknown }>(
      "SELECT body FROM definitions WHERE system_id = $1 AND version = $2",
      [system_id, version],
    );
    const result = validateDefinition(stored.rows[0]?.body);
    if (result.ok) continue;
    report(
      `Incompatible definition: system "${system_id}" version ${version} does not match the schema of this release ` +
        `(problems: ${result.errors.length}, first: ${result.errors[0]?.slice(0, 200)}). ` +
        `Campaigns on this version: ${campaigns}. Nothing was changed. ` +
        "Import or install the system again, then let each campaign take the new version.",
    );
  }
}

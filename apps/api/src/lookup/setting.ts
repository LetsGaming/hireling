import type { Db } from "../db/db.js";

/**
 * Whether a saved version of a system says which part of its book is the setting chapter. Without
 * that, closing the chapter to players would hide nothing.
 */
export async function knowsSetting(db: Db, systemId: string, version: number): Promise<boolean> {
  const { rows } = await db.query<{ known: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM definitions d, jsonb_array_elements(d.body->'ruleEntries') AS entry
       WHERE d.system_id = $1 AND d.version = $2 AND entry->'setting' = 'true'::jsonb
     ) OR EXISTS (
       SELECT 1 FROM seeds s JOIN import_jobs j ON j.id = s.job_id
       WHERE s.system_id = $1 AND s.version = $2 AND j.player_path_no_setting IS NOT NULL
     ) AS known`,
    [systemId, version],
  );
  return rows[0]?.known === true;
}

/**
 * Ids that any saved version of the system put in the setting chapter. A campaign's own rewrite
 * outlives the entry it replaced, so the current version alone does not say what it came from.
 */
export async function everInSetting(db: Db, campaignId: string): Promise<Set<string>> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT DISTINCT entry->>'id' AS id FROM campaigns c
     JOIN definitions d ON d.system_id = c.system_id, jsonb_array_elements(d.body->'ruleEntries') AS entry
     WHERE c.id = $1 AND entry->'setting' = 'true'::jsonb`,
    [campaignId],
  );
  return new Set(rows.map((row) => row.id));
}

export interface PlayerBook {
  file: string;
  /** PDF page minus printed page. */
  offset: number;
}

/**
 * The copy of the campaign's book that this seat may read: never the full one. A player of a
 * campaign that closed the setting chapter gets the copy without it, or none.
 */
export async function playerBook(db: Db, campaignId: string, seatId: string | null): Promise<PlayerBook | null> {
  const { rows } = await db.query<{ file: string | null; offset: number | null }>(
    `SELECT
       CASE WHEN c.setting_closed
              AND NOT EXISTS (SELECT 1 FROM seats WHERE id = $2 AND campaign_id = c.id AND kind = 'gm')
            THEN j.player_path_no_setting ELSE j.player_path END AS file,
       (SELECT d.page - (d.body->>'page')::integer FROM draft_entries d
        WHERE d.job_id = j.id AND d.list = 'ruleEntries' AND d.page IS NOT NULL AND d.body ? 'page' LIMIT 1) AS offset
     FROM campaigns c
     JOIN seeds s ON s.system_id = c.system_id AND s.version = c.definition_version
     JOIN import_jobs j ON j.id = s.job_id
     WHERE c.id = $1`,
    [campaignId, seatId],
  );
  const found = rows[0];
  return found?.file ? { file: found.file, offset: Number(found.offset ?? 0) } : null;
}

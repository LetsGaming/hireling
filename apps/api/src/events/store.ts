import type { Db, Queryable } from "../db/db.js";

export interface NewEvent {
  type: string;
  payload: unknown;
}

export interface StoredEvent extends NewEvent {
  /** What names this event outside the server. */
  id: string;
  position: number;
  actor: string | null;
  at: string;
}

export interface AppendResult {
  positions: number[];
  /** True when this command id had already been applied. */
  replayed: boolean;
}

export const UNDO = "undo";
export const REMOVED = "removed";

export class UnknownSessionError extends Error {}

export function createEventStore(db: Db) {
  async function append(
    sessionId: string,
    commandId: string,
    actor: string | null,
    events: NewEvent[],
  ): Promise<AppendResult> {
    return db.transaction(async (tx) => {
      // The row lock serialises writers of one session, so positions have no gaps and commit in order.
      const session = await tx.query<{ next_position: number }>(
        "SELECT next_position FROM game_sessions WHERE id = $1 FOR UPDATE",
        [sessionId],
      );
      const first = session.rows[0]?.next_position;
      if (first === undefined) throw new UnknownSessionError(sessionId);

      const known = await tx.query<{ positions: (number | string)[] }>(
        "SELECT positions FROM commands WHERE session_id = $1 AND command_id = $2",
        [sessionId, commandId],
      );
      if (known.rows[0]) return { positions: known.rows[0].positions.map(Number), replayed: true };

      const positions = events.map((_, index) => Number(first) + index);
      for (const [index, event] of events.entries()) {
        await tx.query(
          "INSERT INTO events (session_id, position, actor, type, payload) VALUES ($1, $2, $3, $4, $5)",
          [sessionId, positions[index], actor, event.type, JSON.stringify(event.payload)],
        );
      }
      await tx.query("INSERT INTO commands (session_id, command_id, positions) VALUES ($1, $2, $3)", [
        sessionId,
        commandId,
        positions,
      ]);
      await tx.query("UPDATE game_sessions SET next_position = $2 WHERE id = $1", [
        sessionId,
        Number(first) + events.length,
      ]);
      return { positions, replayed: false };
    });
  }

  async function read(sessionId: string, after = 0, source: Queryable = db): Promise<StoredEvent[]> {
    const { rows } = await source.query<StoredEvent>(
      "SELECT id, position, actor, type, payload, created_at AS at FROM events WHERE session_id = $1 AND position > $2 ORDER BY position",
      [sessionId, after],
    );
    return rows.map((row) => ({ ...row, position: Number(row.position), at: new Date(row.at).toISOString() }));
  }

  return {
    append,
    read,

    /** Events that still count: compensated events and the compensations themselves are left out. */
    async readEffective(sessionId: string, after = 0): Promise<StoredEvent[]> {
      const all = await read(sessionId);
      const undone = new Set(all.filter((e) => e.type === UNDO).map((e) => (e.payload as { undoes: number }).undoes));
      return all.filter((e) => e.position > after && e.type !== UNDO && e.type !== REMOVED && !undone.has(e.position));
    },

    undo(sessionId: string, commandId: string, actor: string | null, position: number): Promise<AppendResult> {
      return append(sessionId, commandId, actor, [{ type: UNDO, payload: { undoes: position } }]);
    },

    async saveSnapshot(sessionId: string, position: number, state: unknown): Promise<void> {
      await db.query(
        `INSERT INTO snapshots (session_id, position, state) VALUES ($1, $2, $3)
         ON CONFLICT (session_id, position) DO UPDATE SET state = excluded.state`,
        [sessionId, position, JSON.stringify(state)],
      );
    },

    async latestSnapshot(sessionId: string): Promise<{ position: number; state: unknown } | null> {
      const { rows } = await db.query<{ position: number; state: unknown }>(
        "SELECT position, state FROM snapshots WHERE session_id = $1 ORDER BY position DESC LIMIT 1",
        [sessionId],
      );
      return rows[0] ? { position: Number(rows[0].position), state: rows[0].state } : null;
    },

    /** Replaces what events say, to take one subject out of an event about several. */
    async rewrite(sessionId: string, changes: { position: number; payload: unknown }[]): Promise<void> {
      if (changes.length === 0) return;
      await db.transaction(async (tx) => {
        for (const { position, payload } of changes) {
          await tx.query("UPDATE events SET payload = $3::jsonb WHERE session_id = $1 AND position = $2", [
            sessionId,
            position,
            JSON.stringify(payload),
          ]);
        }
        await tx.query("DELETE FROM snapshots WHERE session_id = $1 AND position >= $2", [
          sessionId,
          Math.min(...changes.map((c) => c.position)),
        ]);
      });
    },

    /**
     * Permanently erases the content of events, for deletion requests. Positions stay, and every
     * snapshot that could hold the erased content is dropped.
     */
    async erase(sessionId: string, positions: number[]): Promise<void> {
      if (positions.length === 0) return;
      await db.transaction(async (tx) => {
        await tx.query(
          "UPDATE events SET type = $3, payload = '{}', actor = NULL WHERE session_id = $1 AND position = ANY($2::bigint[])",
          [sessionId, positions, REMOVED],
        );
        await tx.query("DELETE FROM snapshots WHERE session_id = $1 AND position >= $2", [
          sessionId,
          Math.min(...positions),
        ]);
      });
    },
  };
}

export type EventStore = ReturnType<typeof createEventStore>;

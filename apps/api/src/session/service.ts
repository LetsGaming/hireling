import type { Command, SessionView, SystemDefinition } from "@hireling/shared";
import type { Db } from "../db/db.js";
import { createEventStore } from "../events/store.js";
import { CommandError, resolve } from "./commands.js";
import { journal, type JournalEntry } from "./journal.js";
import { project, type Viewer } from "./project.js";
import {
  apply,
  emptyState,
  type NpcState,
  own,
  replay,
  type SessionEvent,
  type SessionState,
} from "./state.js";

/** Events that change only the record of play; a player may take back their own. */
const PLAYER_UNDOABLE = new Set<SessionEvent["type"]>([
  "pool-changed",
  "condition-added",
  "condition-removed",
  "damage-logged",
  "note-added",
  "note-shared",
  "sharing-set",
  "entry-added",
  "entry-removed",
  "pool-max-set",
  "attribute-set",
  "pool-removed",
  "character-renamed",
  "field-set",
  "intro-set",
  "background-set",
  "skill-set",
  "own-added",
  "own-set",
  "pool-added",
  "tests-declared",
  "test-outcome",
  "reminder-answered",
  "triggers-set",
  "reminder-setting-set",
  "character-placed",
]);

/** Whether this viewer may take back an event of this type that `actor` caused. */
function mayUndo(viewer: Viewer, actor: string | null, type: SessionEvent["type"], hasGm: boolean): boolean {
  // A note is its writer's alone, for the GM too: taking it back erases its words. What a player
  // has been told cannot be taken back either.
  if (viewer.kind === "gm") return type === "fact-revealed" ? false : !type.startsWith("note-") || actor === viewer.seat;
  if (actor !== viewer.seat) return false;
  // At a table without a GM, whoever may mark sessions, scenes and zones may also take that back.
  return PLAYER_UNDOABLE.has(type) || (!hasGm && ["session-", "scene-", "zone-"].some((kind) => type.startsWith(kind)));
}

/**
 * An event without one character: the same object if it never named them, `null` if it was about
 * them alone. An event about several, like a session's refills, stays for the others.
 */
function without(event: SessionEvent, character: string): SessionEvent | null {
  const names = (value: unknown): boolean =>
    value === character || (typeof value === "object" && value !== null && Object.values(value).some(names));
  if (!names(event)) return event;
  const drop = <T>(list: T[]) => list.filter((item) => !names(item));
  switch (event.type) {
    case "session-started":
      return { ...event, values: drop(event.values) };
    case "tests-declared":
      return { ...event, tests: drop(event.tests), reminders: drop(event.reminders) };
    case "test-outcome":
    case "reminders-raised":
      return { ...event, reminders: drop(event.reminders) };
    case "triggers-set": {
      const characters = drop(event.characters ?? []);
      // Without anyone left, the rule would become the whole table's.
      return characters.length > 0 ? { ...event, characters } : null;
    }
    default:
      return null;
  }
}

/** A closed setting chapter does not exist for the session, so nothing of it can be added or told. */
function withoutSetting(definition: SystemDefinition): SystemDefinition {
  const open = <T extends { setting?: true }>(list: T[]) => list.filter((item) => !item.setting);
  return { ...definition, abilities: open(definition.abilities), items: open(definition.items) };
}

interface Live {
  state: SessionState;
  definition: SystemDefinition;
  campaignId: string;
  revision: number;
  /** Serialises everything that reads or changes `state`. */
  queue: Promise<unknown>;
  listeners: Set<() => void>;
}

export interface Outcome {
  positions: number[];
  /** The same events, as a phone may name them. */
  events: string[];
  replayed: boolean;
}

export function createSessions(db: Db) {
  const store = createEventStore(db);
  const live = new Map<string, Promise<Live>>();

  async function load(sessionId: string): Promise<Live> {
    const { rows } = await db.query<{ body: SystemDefinition; campaign_id: string; setting_closed: boolean }>(
      `SELECT d.body, c.id AS campaign_id, c.setting_closed FROM game_sessions s
       JOIN campaigns c ON c.id = s.campaign_id
       JOIN definitions d ON d.system_id = c.system_id AND d.version = c.definition_version
       WHERE s.id = $1`,
      [sessionId],
    );
    if (!rows[0]) throw new CommandError("not-found");
    return {
      state: await readState(sessionId),
      definition: rows[0].setting_closed ? withoutSetting(rows[0].body) : rows[0].body,
      campaignId: rows[0].campaign_id,
      revision: 0,
      queue: Promise.resolve(),
      listeners: new Set(),
    };
  }

  async function readState(sessionId: string): Promise<SessionState> {
    return replay((await store.readEffective(sessionId)).map((event) => event.payload as SessionEvent));
  }

  function open(sessionId: string): Promise<Live> {
    let session = live.get(sessionId);
    if (!session) {
      session = load(sessionId);
      live.set(sessionId, session);
      session.catch(() => live.delete(sessionId));
    }
    return session;
  }

  function inTurn<T>(session: Live, work: () => Promise<T>): Promise<T> {
    const result = session.queue.then(work);
    session.queue = result.catch(() => undefined);
    return result;
  }

  async function gmSeat(campaignId: string): Promise<string | undefined> {
    const { rows } = await db.query<{ id: string }>("SELECT id FROM seats WHERE campaign_id = $1 AND kind = 'gm'", [
      campaignId,
    ]);
    return rows[0]?.id;
  }

  /** Whether somebody runs the game: a GM seat nobody holds leaves the table to run itself. */
  async function hasGm(campaignId: string): Promise<boolean> {
    const { rows } = await db.query(
      "SELECT 1 FROM seats s JOIN devices d ON d.seat_id = s.id WHERE s.campaign_id = $1 AND s.kind = 'gm'",
      [campaignId],
    );
    return rows.length > 0;
  }

  /** Takes a note's words out of the record for good, however it was taken away. */
  async function forgetNote(session: Live, sessionId: string, note: string): Promise<void> {
    const positions = (await store.read(sessionId)).flatMap(({ position, type, payload }) => {
      const about = payload as { id?: string; note?: string };
      const added = type === "note-added" && about.id === note;
      return added || ((type === "note-shared" || type === "note-removed") && about.note === note) ? [position] : [];
    });
    await store.erase(sessionId, positions);
    session.state = await readState(sessionId);
  }

  const named = async (sessionId: string, positions: number[]): Promise<string[]> => {
    const { rows } = await db.query<{ position: number | string; id: string }>(
      "SELECT position, id FROM events WHERE session_id = $1 AND position = ANY($2::bigint[])",
      [sessionId, positions],
    );
    const ids = new Map(rows.map((row) => [Number(row.position), row.id]));
    return positions.flatMap((position) => ids.get(position) ?? []);
  };

  const notify = (session: Live): void => session.listeners.forEach((listener) => listener());

  async function undo(session: Live, sessionId: string, commandId: string, viewer: Viewer, id: string) {
    const effective = await store.readEffective(sessionId);
    const target = effective.find((event) => event.id === id);
    if (!target) {
      // A repeat of an undo that already happened is answered like the first time.
      const all = await store.read(sessionId);
      const past = all.find((e) => e.id === id);
      const undone = all.some((e) => e.type === "undo" && (e.payload as { undoes: number }).undoes === past?.position);
      if (!undone || (viewer.kind !== "gm" && past?.actor !== viewer.seat)) {
        throw new CommandError("not-found");
      }
      return { positions: [], replayed: true };
    }
    const event = target.payload as SessionEvent;
    if (viewer.kind !== "gm" && target.actor !== viewer.seat) throw new CommandError("not-found");
    if (!mayUndo(viewer, target.actor, event.type, await hasGm(session.campaignId))) {
      throw new CommandError("not-allowed");
    }
    const result = await store.undo(sessionId, commandId, viewer.seat, target.position);
    session.state = await readState(sessionId);
    if (event.type === "note-added") await forgetNote(session, sessionId, event.id);
    return result;
  }

  return {
    /** Applies one command. The same command id is applied once. */
    async command(sessionId: string, commandId: string, viewer: Viewer, command: Command): Promise<Outcome> {
      type Applied = Omit<Outcome, "events">;
      const session = await open(sessionId);
      return inTurn(session, async () => {
        const known = await db.query<{ positions: (number | string)[] }>(
          "SELECT positions FROM commands WHERE session_id = $1 AND command_id = $2",
          [sessionId, commandId],
        );
        if (known.rows[0]) {
          const positions = known.rows[0].positions.map(Number);
          return { positions, events: await named(sessionId, positions), replayed: true };
        }

        let outcome: Applied;
        if (command.type === "undo") {
          outcome = await undo(session, sessionId, commandId, viewer, command.event);
        } else {
          const seats = await db.query<{ id: string }>("SELECT id FROM seats WHERE campaign_id = $1", [
            session.campaignId,
          ]);
          const events = resolve(command, viewer, session.state, {
            seats: new Set(seats.rows.map((row) => row.id)),
            definition: session.definition,
            hasGm: await hasGm(session.campaignId),
            gmSecrets: (await gmSeat(session.campaignId)) !== undefined,
          });
          outcome = await store.append(
            sessionId,
            commandId,
            viewer.seat,
            events.map((event) => ({ type: event.type, payload: event })),
          );
          if (!outcome.replayed) {
            for (const event of events) apply(session.state, event);
            if (command.type === "note.remove") await forgetNote(session, sessionId, command.note);
          }
        }
        notify(session);
        return { ...outcome, events: await named(sessionId, outcome.positions) };
      });
    },

    /** Records facts the server itself establishes, such as a character joining. */
    async system(sessionId: string, events: SessionEvent[]): Promise<void> {
      const session = await open(sessionId);
      await inTurn(session, async () => {
        await store.append(
          sessionId,
          crypto.randomUUID(),
          null,
          events.map((event) => ({ type: event.type, payload: event })),
        );
        for (const event of events) apply(session.state, event);
        notify(session);
      });
    },

    async view(sessionId: string, viewer: Viewer): Promise<SessionView> {
      const session = await open(sessionId);
      return inTurn(session, async () => {
        const partyPools = new Set(
          session.definition.pools.filter((pool) => pool.scope === "party").map((pool) => pool.id),
        );
        const { definition } = session;
        const seen = project(session.state, viewer, {
          hasGm: await hasGm(session.campaignId),
          // What a GM wrote stays theirs while their seat exists, held or not.
          gmSecrets: (await gmSeat(session.campaignId)) !== undefined,
          partyPools,
          definition,
        });
        return session.revision ? { ...seen, revision: session.revision } : seen;
      });
    },

    /** The record of play, as this viewer may know it. */
    async journal(sessionId: string, viewer: Viewer): Promise<JournalEntry[]> {
      const session = await open(sessionId);
      return inTurn(session, async () => {
        const partyPools = new Set(
          session.definition.pools.filter((pool) => pool.scope === "party").map((pool) => pool.id),
        );
        const { definition } = session;
        const gm = await gmSeat(session.campaignId);
        const table = { hasGm: await hasGm(session.campaignId), gmSecrets: gm !== undefined, partyPools, definition };
        const notes = new Set(project(session.state, viewer, table).notes.map((note) => note.id));
        return journal(await store.readEffective(sessionId), viewer, {
          notes,
          partyPools,
          ...(gm !== undefined ? { gm } : {}),
          undo: (actor, type) => mayUndo(viewer, actor, type, table.hasGm),
        });
      });
    },

    /** Every enemy the record holds, also those no longer on the table, as each was last seen. */
    async everyNpc(sessionId: string): Promise<Map<string, NpcState>> {
      const session = await open(sessionId);
      return inTurn(session, async () => {
        const state = emptyState();
        const found = new Map<string, NpcState>();
        for (const { payload } of await store.readEffective(sessionId)) {
          const event = payload as SessionEvent;
          apply(state, event);
          // Later events change this same object, and removing it from the table leaves it as it was.
          const added = event.type === "npc-added" ? own(state.npcs, event.id) : undefined;
          if (event.type === "npc-added" && added) found.set(event.id, added);
        }
        return found;
      });
    },

    /** Server-made events that depend on what is there: read and written without anything in between. */
    async prepare(sessionId: string, build: (state: SessionState) => SessionEvent[]): Promise<void> {
      const session = await open(sessionId);
      await inTurn(session, async () => {
        const events = build(session.state);
        if (events.length === 0) return;
        await store.append(
          sessionId,
          crypto.randomUUID(),
          null,
          events.map((event) => ({ type: event.type, payload: event })),
        );
        for (const event of events) apply(session.state, event);
        notify(session);
      });
    },

    /** Calls `listener` after every change. Returns how to stop. */
    async watch(sessionId: string, listener: () => void): Promise<() => void> {
      const session = await open(sessionId);
      session.listeners.add(listener);
      return () => session.listeners.delete(listener);
    },

    /** Reads the rules of a campaign again, after they changed, and tells the phones. */
    async reload(campaignId: string): Promise<void> {
      for (const [sessionId, opened] of live) {
        const session = await opened;
        if (session.campaignId !== campaignId) continue;
        await inTurn(session, async () => {
          session.definition = (await load(sessionId)).definition;
          session.revision += 1;
          notify(session);
        });
      }
    },

    /** Takes a character out of the record for good: every event about it is erased. */
    async erase(sessionId: string, character: string): Promise<boolean> {
      const session = await open(sessionId);
      return inTurn(session, async () => {
        if (!Object.hasOwn(session.state.characters, character)) return false;
        const events = await store.read(sessionId);
        const erased: number[] = [];
        const rewritten: { position: number; payload: unknown }[] = [];
        for (const { position, payload } of events) {
          const rest = without(payload as SessionEvent, character);
          if (rest === null) erased.push(position);
          else if (rest !== payload) rewritten.push({ position, payload: rest });
        }
        await store.rewrite(sessionId, rewritten);
        await store.erase(sessionId, erased);
        session.state = await readState(sessionId);
        notify(session);
        return true;
      });
    },

    /**
     * Erases the words of the notes only one seat could read. Once the seat is gone nobody can, and
     * the record would keep them for good.
     */
    async eraseOwnNotes(sessionId: string, seat: string): Promise<void> {
      const session = await open(sessionId);
      await inTurn(session, async () => {
        const own = Object.entries(session.state.notes)
          .filter(([, note]) => note.author === seat && (note.audience ?? "owner") === "owner")
          .map(([id]) => id);
        for (const note of own) await forgetNote(session, sessionId, note);
      });
    },

    /** Drops a campaign that no longer exists. Its watchers find out they are no longer seated. */
    async forget(campaignId: string): Promise<void> {
      for (const [sessionId, opened] of live) {
        const session = await opened;
        if (session.campaignId !== campaignId) continue;
        live.delete(sessionId);
        notify(session);
      }
    },

    /** Tells every watcher to look again, after something outside the event stream changed. */
    async refresh(sessionId: string): Promise<void> {
      const session = await open(sessionId);
      // Who sits where is not part of the view: the revision makes phones read it again.
      session.revision += 1;
      notify(session);
    },
  };
}

export type Sessions = ReturnType<typeof createSessions>;

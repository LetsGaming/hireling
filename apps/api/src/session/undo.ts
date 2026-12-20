import type { Viewer } from "./project.js";
import type { SessionEvent } from "./state.js";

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
  "derived-set",
  "own-added",
  "own-set",
  "pool-added",
  "tests-declared",
  "test-outcome",
  "reminder-answered",
  "triggers-set",
  "reminder-setting-set",
  "character-placed",
  "goal-set",
]);

export interface Undoable {
  position: number;
  actor: string | null;
  payload: unknown;
}

/**
 * Whether this viewer may take an event back, for the server and for what the journal offers.
 * `events` are the effective ones of the whole record, in order.
 */
export function undoRule(viewer: Viewer, events: readonly Undoable[], hasGm: boolean): (event: Undoable) => boolean {
  const typeOf = (event: Undoable) => (event.payload as SessionEvent).type;
  // Nothing from before the last session start can be taken back.
  const since = events.findLast((event) => typeOf(event) === "session-started")?.position ?? 0;
  return (event) => {
    if (event.position < since) return false;
    const type = typeOf(event);
    // A later save of the sheet holds the tick, so taking a pick back would not free it: "allow" does.
    if (type === "goal-picked") return false;
    // A note is its writer's alone, for the GM too: taking it back erases its words.
    if (viewer.kind === "gm") return !type.startsWith("note-") || event.actor === viewer.seat;
    if (event.actor !== viewer.seat) return false;
    // At a table without a GM, whoever may mark sessions, scenes and zones may also take that back.
    return (
      PLAYER_UNDOABLE.has(type) ||
      (!hasGm && ["session-", "scene-", "zone-", "goal-achieved"].some((kind) => type.startsWith(kind)))
    );
  };
}

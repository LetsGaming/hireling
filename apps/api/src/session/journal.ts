import type { Target } from "@hireling/shared";
import { apply, emptyState, own, type SessionEvent, type SessionState } from "./state.js";
import type { Viewer } from "./project.js";

export interface JournalEntry {
  /** Names the event this line came from; one event may give several lines. */
  id: string;
  at: string;
  /** The number of the session it happened in. */
  session: number;
  kind: "session" | "pool" | "condition" | "test" | "damage" | "note" | "npc" | "scene" | "reveal";
  /** Who it happened to, by name. Absent for the table as a whole. */
  who?: string;
  /** A pool, condition or test category id, for the screen to name. */
  ref?: string;
  text?: string;
  /** The skill a test uses. */
  skill?: string;
  /** A pool change, or damage done. */
  amount?: number;
  what?: "started" | "paused" | "resumed" | "ended" | "added" | "removed" | "declared" | "passed" | "failed" | "skipped" | "opened";
  /** The enemy that left the table. The GM's lines only. */
  npc?: string;
  /** Who did it, by character name, when that is not the one it happened to. */
  by?: string;
  /** This viewer may take it back. */
  undo?: true;
}

export interface Recorded {
  id: string;
  position: number;
  at: string;
  actor: string | null;
  payload: unknown;
}

type Line = Omit<JournalEntry, "id" | "at" | "session" | "by" | "undo">;

export interface May {
  /** Notes the viewer can read now: one taken back or removed is gone from the journal too. */
  notes: ReadonlySet<string>;
  /** Shared pools players may see. */
  partyPools: ReadonlySet<string>;
  /** The GM's seat, if the table has one. */
  gm?: string;
  undo: (actor: string | null, type: SessionEvent["type"]) => boolean;
}

/**
 * What happened, as this viewer may know it. Like the live view it names what is included: the GM
 * reads everything about the table, a player what was their own or everyone's, and nothing about
 * another character beyond what the whole table saw.
 */
export function journal(events: Recorded[], viewer: Viewer, may: May): JournalEntry[] {
  const state = emptyState();
  const gm = viewer.kind === "gm";
  const entries: JournalEntry[] = [];
  for (const { id, at, actor, payload } of events) {
    const event = payload as SessionEvent;
    // Read before applying: a removed condition is named by what was there.
    const lines = read(event, state, viewer, gm, may);
    const author = actor === null ? undefined : actor === may.gm ? "GM" : nameAt(state, actor);
    apply(state, event);
    for (const line of lines) {
      // A note is signed where it is shown, and a change to one's own sheet needs no name.
      const by = line.kind !== "note" && author !== line.who ? author : undefined;
      entries.push({
        id,
        at,
        session: state.session.number,
        ...line,
        ...(by !== undefined ? { by } : {}),
        // Undoing a note would remove it for good; its author does that where it is shown.
        ...(line.kind !== "note" && line.kind !== "reveal" && line.kind !== "scene" && may.undo(actor, event.type) ? { undo: true as const } : {}),
      });
    }
  }
  return entries;
}

const tested = ({ test, skill }: { test: string; skill?: string }) => ({
  ref: test,
  ...(skill !== undefined ? { skill } : {}),
});

const nameAt = (state: SessionState, seat: string): string | undefined =>
  Object.values(state.characters).find((character) => character.seat === seat)?.data.name;

function read(event: SessionEvent, state: SessionState, viewer: Viewer, gm: boolean, may: May): Line[] {
  const mine = (character: string) => gm || own(state.characters, character)?.seat === viewer.seat;
  const name = (character: string) => own(state.characters, character)?.data.name;
  const whom = (target: Target): Line["who"] | null => {
    if (target.kind === "shared") return undefined;
    if (target.kind === "npc") return gm ? (own(state.npcs, target.id)?.label ?? null) : null;
    return mine(target.id) ? (name(target.id) ?? null) : null;
  };
  const line = (who: Line["who"], rest: Omit<Line, "who">): Line => ({ ...(who !== undefined ? { who } : {}), ...rest });

  switch (event.type) {
    case "session-started":
    case "session-paused":
    case "session-resumed":
    case "session-ended":
      return [{ kind: "session", what: event.type.slice("session-".length) as "started" }];
    case "pool-changed": {
      const who = whom(event.target);
      // A shared pool the players do not have is the GM's.
      if (who === null || (event.target.kind === "shared" && !gm && !may.partyPools.has(event.pool))) return [];
      return [line(who, { kind: "pool", ref: event.pool, amount: event.delta })];
    }
    case "condition-added":
    case "condition-removed": {
      const who = whom(event.target);
      if (who === null || event.target.kind === "shared") return [];
      const held =
        event.type === "condition-added"
          ? event.condition
          : (event.target.kind === "npc" ? own(state.npcs, event.target.id) : own(state.characters, event.target.id))
              ?.conditions.find((c) => c.instance === event.instance);
      if (!held) return [];
      const what = event.type === "condition-added" ? "added" : "removed";
      return [
        line(who, {
          kind: "condition",
          what,
          ...(held.condition ? { ref: held.condition } : {}),
          ...(held.text ? { text: held.text } : {}),
        }),
      ];
    }
    case "tests-declared":
      return event.tests
        .filter((test) => mine(test.character) || test.by === viewer.seat)
        .map((test) => line(name(test.character), { kind: "test", what: "declared", ...tested(test) }));
    case "test-outcome": {
      const test = own(state.tests, event.declared);
      if (!test || !(mine(test.character) || test.by === viewer.seat)) return [];
      return [line(name(test.character), { kind: "test", what: event.outcome, ...tested(test) })];
    }
    case "damage-logged":
      return gm || event.by === viewer.seat ? [{ kind: "damage", text: event.against, amount: event.amount }] : [];
    case "npc-removed": {
      const label = gm ? own(state.npcs, event.npc)?.label : undefined;
      return label === undefined ? [] : [{ kind: "npc", what: "removed", text: label, npc: event.npc }];
    }
    case "scene-removed":
      return gm
        ? Object.entries(state.npcs)
            .filter(([, npc]) => npc.scene === event.scene)
            .map(([id, npc]) => ({ kind: "npc", what: "removed", text: npc.label, npc: id }))
        : [];
    case "scene-added":
      return gm ? [{ kind: "scene", what: "added", text: event.name }] : [];
    case "scene-opened": {
      const scene = own(state.scenes, event.scene);
      return gm && scene ? [{ kind: "scene", what: "opened", text: scene.name }] : [];
    }
    case "fact-revealed": {
      const fact = own(state.facts, event.fact);
      return gm && fact ? [{ kind: "reveal", text: fact.text }] : [];
    }
    case "note-added":
      return may.notes.has(event.id) ? [{ kind: "note", text: event.text }] : [];
    default:
      return [];
  }
}

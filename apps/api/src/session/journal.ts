import type { BackgroundSection, CharacterData, SystemDefinition, Target } from "@hireling/shared";
import { combiner, type Merge } from "./combine.js";
import { hiddenFromGm, sameWords } from "./goals.js";
import { apply, type DeclaredTest, emptyState, own, ownSkill, replay, type SessionEvent, type SessionState } from "./state.js";
import type { Viewer } from "./project.js";

export interface JournalEntry {
  /** Names the event this line came from; one event may give several lines. */
  id: string;
  at: string;
  /** The number of the session it happened in. */
  session: number;
  kind: "session" | "pool" | "condition" | "test" | "damage" | "note" | "npc" | "scene" | "reveal" | "sheet" | "goal" | "setup";
  /** Which part of a sheet was edited. What was written there is not repeated. */
  part?: "entry" | "attribute" | "skill" | "derived" | "score" | "maximum" | "pool" | "name" | "field" | "intro" | "background";
  /** Who it happened to, by name. Absent for the table as a whole. */
  who?: string;
  /** A pool, condition or test category id, for the screen to name. */
  ref?: string;
  text?: string;
  /** The skill a test uses. */
  skill?: string;
  /** What the GM called a test. The GM's lines only. */
  name?: string;
  /** The characters who were told a fact, or had it taken back. The GM's lines only. */
  to?: string;
  /** A pool change, or damage done. */
  amount?: number;
  what?: "started" | "paused" | "resumed" | "ended" | "added" | "removed" | "declared" | "passed" | "failed" | "skipped" | "opened" | "set" | "achieved" | "allowed";
  /** The enemy that left the table. The GM's lines only. */
  npc?: string;
  /** Who did it, by character name, when that is not the one it happened to. */
  by?: string;
  /** This viewer may take it back. */
  undo?: true;
  /** What was picked, on a step of a character's setup. */
  picked?: string;
  /** What this line was gathered from, oldest first. */
  steps?: JournalEntry[];
}

export interface Recorded {
  id: string;
  position: number;
  at: string;
  actor: string | null;
  payload: unknown;
}

type Line = Omit<JournalEntry, "id" | "at" | "session" | "by" | "undo" | "picked" | "steps">;

export interface May {
  /** Notes the viewer can read now: one taken back or removed is gone from the journal too. */
  notes: ReadonlySet<string>;
  /** Shared pools players may see. */
  partyPools: ReadonlySet<string>;
  /** The GM's seat, if the table has one. */
  gm?: string;
  goal?: SystemDefinition["goal"];
  undo: (event: Recorded) => boolean;
}

/**
 * What happened, as this viewer may know it. Like the live view it names what is included: the GM
 * reads everything about the table, a player what was their own or everyone's, and nothing about
 * another character beyond what the whole table saw.
 */
export function journal(events: Recorded[], viewer: Viewer, may: May): JournalEntry[] {
  const state = emptyState();
  const gm = viewer.kind === "gm";
  const combined = combiner();
  /** The session in which each character first chose something; later ones are ordinary changes. */
  const setups = new Map<string, number>();
  const chosen = new Set<string>();
  // What is hidden from the GM now stays hidden in the lines from before it was.
  const { goal } = may;
  const now = replay(events.map((event) => event.payload as SessionEvent)).characters;
  const unread = new Set(
    goal
      ? Object.entries(now)
          .filter(([, character]) => character.seat !== viewer.seat && hiddenFromGm(character, goal))
          .map(([id]) => id)
      : [],
  );
  const hidden = hiddenBlocks(events, now);
  for (const recorded of events) {
    const { id, at, actor, payload } = recorded;
    const event = payload as SessionEvent;
    // Read before applying: a removed condition is named by what was there.
    const lines = read(event, state, viewer, gm, may, unread, hidden);
    const author = actor === null ? undefined : actor === may.gm ? "GM" : nameAt(state, actor);
    const merges = lines.map((line, index) => mergeOf(event, line, index, state, viewer, actor, hidden));
    apply(state, event);
    if (event.type.startsWith("session-")) combined.boundary();
    if (event.type === "goal-achieved" || event.type === "goal-allowed") chosen.add(event.character);
    lines.forEach((line, index) => {
      // A note is signed where it is shown, and a change to one's own sheet needs no name.
      const by = line.kind !== "note" && author !== line.who ? author : undefined;
      let merge = merges[index]?.(state);
      const character = "character" in event ? event.character : undefined;
      if (typeof character === "string" && merge?.how === "value" && merge.choice !== undefined) {
        const first = setups.get(character) ?? state.session.number;
        setups.set(character, first);
        if (first === state.session.number && !chosen.has(character)) {
          const thing = `setup:${character}`;
          if (line.part === "background") combined.replaced(thing, "background");
          merge = { how: "setup", thing, ...merge.choice };
        }
      }
      combined.add(
        {
          id,
          at,
          session: state.session.number,
          ...line,
          ...(by !== undefined ? { by } : {}),
          // Notes, reveals and scenes are taken back only right after they were done, not from the record.
          ...(line.kind !== "note" && line.kind !== "reveal" && line.kind !== "scene" && may.undo(recorded) ? { undo: true as const } : {}),
        },
        merge,
      );
    });
  }
  return combined.entries();
}

/**
 * A block once hidden stays hidden unless the sheet holds it openly now: deleting or renaming it must
 * not bring back what it said. A renamed block is known by its options.
 */
function hiddenBlocks(events: Recorded[], now: SessionState["characters"]): Hidden {
  const key = (character: string, word: string) => `${character}|${word.trim().toLowerCase()}`;
  const headings = new Set<string>();
  const options = new Set<string>();
  for (const { payload } of events) {
    const event = payload as SessionEvent;
    const [character, sections] =
      event.type === "character-added"
        ? [event.id, event.data.background]
        : event.type === "background-set"
          ? [event.character, event.sections]
          : [undefined, []];
    for (const section of character === undefined ? [] : sections.filter((s) => s.gmHidden)) {
      headings.add(key(character as string, section.heading));
      for (const choice of section.choices ?? []) options.add(key(character as string, choice.text));
    }
  }
  const texts = (section: BackgroundSection) => JSON.stringify(section.choices?.map((c) => c.text) ?? []);
  return (character, section) => {
    if (section.gmHidden) return true;
    const once = headings.has(key(character, section.heading)) || Boolean(section.choices?.some((c) => options.has(key(character, c.text))));
    if (!once) return false;
    // Opened again only if the same block stands openly, and nothing of that name is hidden.
    const named = own(now, character)?.data.background.filter((s) => sameWords(s.heading, section.heading)) ?? [];
    return named.some((s) => s.gmHidden) || !named.some((s) => texts(s) === texts(section));
  };
}

/** Whether a block of a character's background is kept from the GM, then or now. */
type Hidden = (character: string, section: BackgroundSection) => boolean;
type Choice = { block: string; picked: string };
type Found = (Extract<Merge, { how: "value" }> & { choice?: Choice }) | Exclude<Merge, { how: "value" }>;

/**
 * How a line may join others. Called before the event is applied, to hold what was there; the
 * function it returns is called after, with what is there then.
 */
function mergeOf(
  event: SessionEvent,
  line: Line,
  index: number,
  state: SessionState,
  viewer: Viewer,
  actor: string | null,
  hidden: Hidden,
): (after: SessionState) => Found | undefined {
  const of = (target: Target) => (target.kind === "shared" ? "shared" : `${target.kind}:${target.id}`);
  const sum = (about: string, thing: string, amount: number) => {
    const burst = `${actor}|${about}`;
    return () => ({ how: "sum" as const, burst, thing: `${burst}|${thing}`, amount });
  };
  /** A value of one character's sheet, read before and after. */
  const value = (character: string, thing: string, held: (data: CharacterData) => unknown, choice?: (data: CharacterData) => Choice) => {
    const read = (from: SessionState) => {
      const data = own(from.characters, character)?.data;
      return JSON.stringify(data ? (held(data) ?? null) : null);
    };
    const before = read(state);
    const burst = `${actor}|character:${character}`;
    return (after: SessionState): Found => {
      const data = own(after.characters, character)?.data;
      return {
        how: "value",
        burst,
        thing: `${burst}|${thing}`,
        before,
        after: read(after),
        ...(choice && data ? { choice: choice(data) } : {}),
      };
    };
  };
  const alone = () => undefined;

  switch (event.type) {
    case "pool-changed":
      return sum(of(event.target), `pool:${event.pool}`, event.delta);
    case "condition-added":
    case "condition-removed":
      return sum(of(event.target), `condition:${line.ref ?? line.text}`, event.type === "condition-added" ? 1 : -1);
    case "entry-added":
    case "entry-removed":
      return sum(`character:${event.character}`, `entry:${event.kind}:${event.label}`, event.type === "entry-added" ? 1 : -1);
    case "pool-added":
    case "pool-removed":
      return sum(`character:${event.character}`, `own-pool:${event.pool}`, event.type === "pool-added" ? 1 : -1);
    case "attribute-set":
      return value(event.character, `attribute:${event.attribute}`, (data) => data.attributes[event.attribute]);
    case "skill-set":
      return value(event.character, `skill:${event.skill}`, (data) => data.skills?.[event.skill]);
    case "derived-set":
      return value(event.character, `derived:${event.id}`, (data) => data.derived?.[event.id]);
    case "own-added":
    case "own-set":
      return value(event.character, `own:${event.id}`, (data) => data.own?.find((entry) => entry.id === event.id)?.value);
    case "pool-max-set":
      return value(event.character, `maximum:${event.pool}`, (data) => data.pools[event.pool]?.max);
    case "character-renamed":
      return value(event.character, "name", (data) => data.name);
    case "field-set":
      return value(event.character, `field:${event.field}`, (data) => data.fields[event.field]);
    case "intro-set":
      return value(event.character, "intro", (data) => data.intro);
    case "background-set": {
      const before = own(state.characters, event.character)?.data.background ?? [];
      const headings = line.text?.split(", ") ?? [];
      // Compared only, never sent: a change to what this viewer may not read still counts as one.
      const held = (sections: BackgroundSection[]) => (headings.length ? sections.filter((s) => headings.includes(s.heading)) : sections);
      const was = new Map(before.map((s) => [s.heading, JSON.stringify(s)]));
      const changed = event.sections.filter((s) => was.get(s.heading) !== JSON.stringify(s));
      // Only a tick in a block of options is a choice; writing in one is an edit.
      const chose = changed.length > 0 && changed.every((s) => s.choices);
      const mine = own(state.characters, event.character)?.seat === viewer.seat;
      return value(
        event.character,
        `background:${line.text}`,
        (data) => held(data.background),
        chose
          ? () => ({
              block: changed.map((s) => s.heading).join(", "),
              picked: changed
                .filter((s) => mine || !hidden(event.character, s))
                .flatMap((s) => s.choices?.filter((c) => c.kept).map((c) => c.text) ?? [])
                .join("; "),
            })
          : undefined,
      );
    }
    case "goal-set":
    case "goal-picked": {
      const burst = `${actor}|character:${event.character}`;
      const choice = { block: "goal", picked: "" };
      return () => ({ how: "value", burst, thing: `${burst}|goal`, before: "", after: event.text, choice });
    }
    case "tests-declared": {
      // In the order of the lines `read` made of them.
      const test = event.tests.filter((t) => viewer.kind === "gm" || own(state.characters, t.character)?.seat === viewer.seat || t.by === viewer.seat)[index];
      return test ? () => ({ how: "test", thing: `test:${test.id}` }) : alone;
    }
    case "test-outcome":
      return () => ({ how: "test", thing: `test:${event.declared}` });
    default:
      return alone;
  }
}

const tested = (state: SessionState, declared: DeclaredTest, gm: boolean) => {
  const { test, skill, name } = declared;
  const text = ownSkill(state, declared);
  return {
    ref: test,
    ...(skill !== undefined ? { skill } : {}),
    ...(text !== undefined ? { text } : {}),
    ...(gm && name !== undefined ? { name } : {}),
  };
};

const nameAt = (state: SessionState, seat: string): string | undefined =>
  Object.values(state.characters).find((character) => character.seat === seat)?.data.name;

function read(
  event: SessionEvent,
  state: SessionState,
  viewer: Viewer,
  gm: boolean,
  may: May,
  unread: ReadonlySet<string>,
  hidden: Hidden,
): Line[] {
  const mine = (character: string) => gm || own(state.characters, character)?.seat === viewer.seat;
  const name = (character: string) => own(state.characters, character)?.data.name;
  const whom = (target: Target): Line["who"] | null => {
    if (target.kind === "shared") return undefined;
    if (target.kind === "npc") return gm ? (own(state.npcs, target.id)?.label ?? null) : null;
    return mine(target.id) ? (name(target.id) ?? null) : null;
  };
  const line = (who: Line["who"], rest: Omit<Line, "who">): Line => ({ ...(who !== undefined ? { who } : {}), ...rest });
  /** A change to a sheet, for its owner and the GM. */
  const edited = (character: string, rest: Omit<Line, "who" | "kind">): Line[] => {
    const who = mine(character) ? name(character) : undefined;
    return who === undefined ? [] : [{ who, kind: "sheet", ...rest }];
  };
  const sheet = (character: string) => own(state.characters, character)?.data;
  const to = (value: number | null) => (value === null ? {} : { amount: value });
  /** A goal is its owner's and the GM's to read. */
  const aimed = (character: string, what: "set" | "achieved" | "allowed", rest: Partial<Line> = {}, text?: string): Line[] => {
    const who = mine(character) ? name(character) : undefined;
    if (who === undefined) return [];
    return [{ who, kind: "goal", what, ...(text !== undefined && !unread.has(character) ? { text } : {}), ...rest }];
  };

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
        .map((test) => line(name(test.character), { kind: "test", what: "declared", ...tested(state, test, gm) }));
    case "test-outcome": {
      const test = own(state.tests, event.declared);
      if (!test || !(mine(test.character) || test.by === viewer.seat)) return [];
      return [line(name(test.character), { kind: "test", what: event.outcome, ...tested(state, test, gm) })];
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
    case "fact-revealed":
    case "fact-withdrawn": {
      const fact = own(state.facts, event.fact);
      if (!gm || !fact) return [];
      const seats = event.type === "fact-revealed" ? event.to : fact.to;
      const readers = seats.flatMap((seat) => nameAt(state, seat) ?? []).join(", ");
      return [
        {
          kind: "reveal",
          ...(event.type === "fact-withdrawn" ? { what: "removed" as const } : {}),
          text: fact.text,
          ...(readers ? { to: readers } : {}),
        },
      ];
    }
    case "npc-added":
      return gm ? [{ kind: "npc", what: "added", text: event.label }] : [];
    case "entry-added":
    case "entry-removed":
      return edited(event.character, { part: "entry", what: event.type === "entry-added" ? "added" : "removed", text: event.label });
    case "attribute-set":
      return edited(event.character, { part: "attribute", ref: event.attribute, ...to(event.value) });
    case "skill-set":
      return edited(event.character, { part: "skill", ref: event.skill, ...to(event.value) });
    case "derived-set":
      return edited(event.character, { part: "derived", ref: event.id, ...to(event.value) });
    case "own-added":
      return edited(event.character, { part: "score", text: event.label, amount: event.value });
    case "own-set": {
      const held = sheet(event.character)?.own?.find((entry) => entry.id === event.id);
      return held ? edited(event.character, { part: "score", text: held.label, ...to(event.value) }) : [];
    }
    case "pool-max-set":
    case "pool-removed": {
      const label = own(sheet(event.character)?.pools ?? {}, event.pool)?.label;
      const named = { ref: event.pool, ...(label !== undefined ? { text: label } : {}) };
      return edited(
        event.character,
        event.type === "pool-max-set" ? { part: "maximum", ...named, amount: event.max } : { part: "pool", what: "removed", ...named },
      );
    }
    case "pool-added":
      return edited(event.character, { part: "pool", what: "added", ref: event.pool, text: event.label });
    case "character-renamed":
      return edited(event.character, { part: "name", text: event.name });
    case "field-set":
      return edited(event.character, { part: "field", ref: event.field });
    case "intro-set":
      return edited(event.character, { part: "intro" });
    case "background-set":
    {
      // Headings only, and of a block kept from the GM only for its owner.
      const owns = own(state.characters, event.character)?.seat === viewer.seat;
      const readable = (sections: BackgroundSection[]) =>
        new Map(sections.filter((s) => owns || !hidden(event.character, s)).map((s) => [s.heading, JSON.stringify(s)]));
      const before = readable(sheet(event.character)?.background ?? []);
      const after = readable(event.sections);
      const changed = [...new Set([...before.keys(), ...after.keys()])].filter((h) => before.get(h) !== after.get(h));
      return edited(event.character, { part: "background", ...(changed.length ? { text: changed.join(", ") } : {}) });
    }
    case "goal-set":
    case "goal-picked":
      return aimed(event.character, "set", {}, event.text);
    case "goal-achieved": {
      const { target, pool: id, amount } = event.paid;
      const held = own((target.kind === "shared" ? state.sharedPools : sheet(event.character)?.pools) ?? {}, id);
      const gained = held ? Math.min(amount, held.max - held.value) : 0;
      // As with a change to a shared pool: one the players do not have is the GM's.
      const secret = target.kind === "shared" && !gm && !may.partyPools.has(id);
      return aimed(event.character, "achieved", secret ? {} : { ref: id, amount: gained }, event.goal.text);
    }
    case "goal-allowed":
      return aimed(event.character, "allowed");
    case "note-added":
      return may.notes.has(event.id) ? [{ kind: "note", text: event.text }] : [];
    default:
      return [];
  }
}

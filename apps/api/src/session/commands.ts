import {
  type BackgroundSection,
  type Command,
  MAX_ZONES,
  originOf,
  type ShareAudience,
  type SystemDefinition,
  type Target,
} from "@hireling/shared";
import { currentGoal, goalBlocks, lockedPart, rolled } from "./goals.js";
import type { Viewer } from "./project.js";
import { crossed, readsOthers, remindersFor } from "./reminders.js";
import { own, type SessionEvent, type SessionState } from "./state.js";

/**
 * A refused command. "Not found" also covers things the sender may not know exist, so an error
 * never confirms that something hidden is there.
 */
export class CommandError extends Error {
  constructor(readonly reason: "not-found" | "not-allowed" | "out-of-bounds" | "invalid") {
    super(reason);
  }
}

export interface Rules {
  definition: SystemDefinition;
  hasGm: boolean;
  /** A GM seat exists, so there are things only the GM may read. */
  gmSecrets?: boolean;
  /** The seats of the campaign, to which something may be addressed. */
  seats?: ReadonlySet<string>;
}

const fail = (reason: CommandError["reason"]): never => {
  throw new CommandError(reason);
};

export const MAX_ENTRIES = 200;
/** As many as the command schema takes, so that the owner can still save what the GM added to. */
export const MAX_SECTIONS = 20;

/**
 * The GM was sent only part of a sheet's blocks, so a GM's list replaces the plain ones alone:
 * blocks with options and blocks kept from the GM stay as they are, where they are.
 */
function withUnreadKept(stored: BackgroundSection[], sent: BackgroundSection[]): BackgroundSection[] {
  const plain = sent.filter((section) => !section.choices).map(({ heading, text }) => ({ heading, text }));
  const merged = stored.flatMap((section) => (section.choices || section.gmHidden ? [section] : plain.splice(0, 1)));
  return [...merged, ...plain];
}
/** Notes one seat may have, so that no seat can fill the table's history without end. */
export const MAX_NOTES = 500;

/** Checks that the sender may do this, and resolves it into events with all ids chosen. */
export function resolve(
  command: Exclude<Command, { type: "undo" }>,
  viewer: Viewer,
  state: SessionState,
  { definition, hasGm, gmSecrets, seats }: Rules,
  newId: () => string = () => crypto.randomUUID(),
): SessionEvent[] {
  const gm = viewer.kind === "gm";
  /** How an event names who made a change that others are told about. */
  const by = gm ? "gm" : viewer.seat;
  const gmOnly = (): void => {
    if (!gm) fail("not-allowed");
  };

  /** The pools of a target the sender may change. */
  function writable(target: Target) {
    if (target.kind === "shared") return state.sharedPools;
    if (target.kind === "npc") {
      const npc = own(state.npcs, target.id);
      if (!npc || (!gm && !npc.listed)) return fail("not-found");
      gmOnly();
      return npc.pools;
    }
    const character = own(state.characters, target.id);
    if (!character) return fail("not-found");
    if (!gm && character.seat !== viewer.seat) return fail("not-allowed");
    return character.data.pools;
  }

  const poolScope = (id: string) => definition.pools.find((pool) => pool.id === id)?.scope;

  /** Text addressed to nobody at the table would be accepted and reach no one. */
  function factAudience(to: string[]): string[] {
    if (seats && to.some((seat) => !seats.has(seat))) fail("not-found");
    return [...new Set(to)];
  }
  const reaches = <T extends ShareAudience>(audience: T): T => {
    if (Array.isArray(audience)) factAudience(audience);
    return audience;
  };

  /** A character whose sheet the sender may change: their own, or any for the GM. */
  function editable(id: string) {
    const character = own(state.characters, id);
    if (!character) return fail("not-found");
    if (!gm && character.seat !== viewer.seat) return fail("not-allowed");
    return character;
  }

  /** Only the owner says what their goal is. */
  function ownedForGoal(id: string) {
    const goal = definition.goal ?? fail("not-found");
    const character = own(state.characters, id) ?? fail("not-found");
    if (gm || character.seat !== viewer.seat) return fail("not-allowed");
    return { goal, character };
  }

  /** What the GM decides about a goal falls to the owner while nobody is in the GM's seat. */
  function refereed(id: string) {
    const goal = definition.goal ?? fail("not-found");
    const character = own(state.characters, id) ?? fail("not-found");
    if (!gm && (hasGm || character.seat !== viewer.seat)) return fail("not-allowed");
    return { goal, character, current: currentGoal(character, goal) };
  }

  function note(id: string) {
    const found = own(state.notes, id);
    if (!found || found.author !== viewer.seat) return fail("not-found");
    return found;
  }

  switch (command.type) {
    case "pool.change": {
      const pools = writable(command.target);
      if (command.target.kind === "shared" && !gm && poolScope(command.pool) !== "party") fail("not-found");
      const pool = own(pools, command.pool) ?? fail("not-found");
      const next = pool.value + command.delta;
      if (next < 0 || next > pool.max) fail("out-of-bounds");
      const changed: SessionEvent = {
        type: "pool-changed",
        target: command.target,
        pool: command.pool,
        delta: command.delta,
        ...(command.target.kind === "shared" ? { by } : {}),
      };
      if (command.target.kind !== "character" || !crossed(definition, command.pool, pool.value, next)) return [changed];
      const happened = { threshold: command.pool, actor: command.target.id };
      const reminders = remindersFor(happened, state, definition, newId);
      return reminders.length > 0 ? [changed, { type: "reminders-raised", reminders }] : [changed];
    }

    case "condition.add": {
      if (command.target.kind === "shared") return fail("invalid");
      writable(command.target);
      if ((command.condition === undefined) === (command.text === undefined)) fail("invalid");
      if (command.condition && !definition.conditions.some((c) => c.id === command.condition)) fail("not-found");
      const condition = {
        instance: newId(),
        ...(command.condition ? { condition: command.condition } : {}),
        ...(command.text ? { text: command.text } : {}),
      };
      return [{ type: "condition-added", target: command.target, condition }];
    }

    case "condition.remove": {
      if (command.target.kind === "shared") return fail("invalid");
      writable(command.target);
      const owner =
        command.target.kind === "npc" ? own(state.npcs, command.target.id) : own(state.characters, command.target.id);
      if (!owner?.conditions.some((c) => c.instance === command.instance)) fail("not-found");
      return [{ type: "condition-removed", target: command.target, instance: command.instance }];
    }

    case "npc.add": {
      gmOnly();
      const given = [...(command.pool ? [command.pool] : []), ...(command.extra ?? [])];
      if (given.some((pool) => poolScope(pool.id) !== "entity")) fail("not-found");
      // A second group of one name counts on, so that no two at the table are called the same.
      const taken = Object.values(state.npcs)
        .filter((npc) => npc.scene === state.scene)
        .map((npc) => {
          if (npc.label === command.label) return 1;
          const tail = npc.label.startsWith(`${command.label} `) ? npc.label.slice(command.label.length + 1) : "";
          return /^\d+$/.test(tail) ? Number(tail) : 0;
        });
      const last = Math.max(0, ...taken);
      return Array.from({ length: command.count }, (_, index) => ({
        type: "npc-added",
        id: newId(),
        label: command.count === 1 && last === 0 ? command.label : `${command.label} ${last + index + 1}`,
        listed: command.listed,
        pools: Object.fromEntries(given.map((pool) => [pool.id, { value: 0, max: pool.max }])),
      }));
    }

    case "scene.add":
    case "scene.open": {
      // With a GM, scenes are theirs; without one, any member keeps them.
      if (!gm && hasGm) fail("not-allowed");
      if (command.type === "scene.add") {
        const { name, notes } = command;
        const table = gm ? {} : { table: true as const };
        return [{ type: "scene-added", id: newId(), name, by, ...table, ...(notes !== undefined ? { notes } : {}) }];
      }
      if (!own(state.scenes, command.scene)) fail("not-found");
      return [{ type: "scene-opened", scene: command.scene, by }];
    }

    case "scene.rename":
    case "scene.remove": {
      if (!gm && hasGm) fail("not-allowed");
      const named = own(state.scenes, command.scene) ?? fail("not-found");
      // Notes a player is not shown are not theirs to write over.
      if (command.type === "scene.rename" && command.notes !== undefined && !gm && gmSecrets && !named.table)
        fail("not-allowed");
      return command.type === "scene.rename"
        ? [
            {
              type: "scene-renamed",
              scene: command.scene,
              name: command.name,
              ...(command.notes !== undefined ? { notes: command.notes } : {}),
            },
          ]
        : [{ type: "scene-removed", scene: command.scene, by }];
    }

    case "zone.add":
    case "zone.remove":
    case "zone.rename":
    case "zone.link": {
      if (!gm && hasGm) fail("not-allowed");
      const scene = own(state.scenes, command.scene) ?? fail("not-found");
      if (command.type === "zone.add") {
        if (Object.keys(scene.zones).length >= MAX_ZONES) fail("out-of-bounds");
        return [{ type: "zone-added", scene: command.scene, id: newId(), name: command.name }];
      }
      const { scene: id, zone } = command;
      if (!own(scene.zones, zone)) fail("not-found");
      if (command.type === "zone.remove") return [{ type: "zone-removed", scene: id, zone }];
      if (command.type === "zone.rename") return [{ type: "zone-renamed", scene: id, zone, name: command.name }];
      if (!own(scene.zones, command.other)) fail("not-found");
      if (command.other === zone) fail("invalid");
      return [{ type: "zone-linked", scene: id, zone, other: command.other, next: command.next }];
    }

    case "character.place": {
      // At a table without a GM, anyone says where anyone is.
      if (hasGm) editable(command.character);
      else if (!own(state.characters, command.character)) fail("not-found");
      const current = state.scene;
      const scene = current === null ? undefined : own(state.scenes, current);
      if (current === null || !scene || (command.zone !== null && !own(scene.zones, command.zone))) return fail("not-found");
      return [{ type: "character-placed", scene: current, character: command.character, zone: command.zone, by }];
    }

    case "npc.rename":
    case "npc.remove":
    case "npc.pool": {
      gmOnly();
      if (!own(state.npcs, command.npc)) fail("not-found");
      if (command.type === "npc.rename") return [{ type: "npc-renamed", npc: command.npc, label: command.label }];
      if (command.type === "npc.remove") return [{ type: "npc-removed", npc: command.npc }];
      if (poolScope(command.pool) !== "entity") fail("not-found");
      return [{ type: "npc-pool-set", npc: command.npc, pool: command.pool, max: command.max }];
    }

    case "npc.list":
    case "npc.down": {
      gmOnly();
      if (!own(state.npcs, command.npc)) fail("not-found");
      return command.type === "npc.list"
        ? [{ type: "npc-listed", npc: command.npc, listed: command.listed }]
        : [{ type: "npc-down", npc: command.npc, down: command.down }];
    }

    case "damage.log": {
      if (poolScope(command.pool) !== "entity") fail("not-found");
      let against = command.against;
      if (command.npc !== undefined) {
        const npc = own(state.npcs, command.npc);
        if (!npc || (!gm && !npc.listed)) return fail("not-found");
        against = npc.label;
      }
      return [
        {
          type: "damage-logged",
          by: viewer.seat,
          against,
          amount: command.amount,
          pool: command.pool,
          ...(command.npc !== undefined && hasGm ? { npc: command.npc } : {}),
        },
      ];
    }

    case "fact.add": {
      gmOnly();
      const to = factAudience(command.to);
      const id = newId();
      const added: SessionEvent = { type: "fact-added", id, text: command.text, to: [] };
      // Telling is its own event, so that it can be taken back without the words.
      return to.length ? [added, { type: "fact-revealed", fact: id, to }] : [added];
    }

    case "fact.reveal":
      gmOnly();
      if (!own(state.facts, command.fact)) fail("not-found");
      return [{ type: "fact-revealed", fact: command.fact, to: factAudience(command.to) }];

    case "fact.edit":
      gmOnly();
      if (!own(state.facts, command.fact)) fail("not-found");
      return [{ type: "fact-edited", fact: command.fact, text: command.text }];

    case "fact.remove": {
      gmOnly();
      const fact = own(state.facts, command.fact) ?? fail("not-found");
      // A player may have read it: it is taken back before it is removed.
      if (fact.to.length) fail("not-allowed");
      return [{ type: "fact-removed", fact: command.fact }];
    }

    case "fact.withdraw": {
      gmOnly();
      const fact = own(state.facts, command.fact) ?? fail("not-found");
      if (!fact.to.length) fail("invalid");
      return [{ type: "fact-withdrawn", fact: command.fact }];
    }

    case "fact.meant": {
      gmOnly();
      if (!own(state.facts, command.fact)) fail("not-found");
      if (command.character !== null && !own(state.characters, command.character)) fail("not-found");
      return [{ type: "fact-meant", fact: command.fact, character: command.character }];
    }

    case "entry.add": {
      editable(command.character);
      const known = command.kind === "item" ? definition.items : definition.abilities;
      if (command.ref !== undefined && !known.some((e) => e.id === command.ref)) fail("not-found");
      const held = editable(command.character).data[command.kind === "item" ? "items" : "abilities"];
      // A second tap before the sheet came back would put a rulebook ability there twice.
      if (command.kind !== "item" && command.ref !== undefined && held.some((entry) => entry.id === command.ref)) {
        fail("invalid");
      }
      // Far above any real sheet, and it keeps one player from growing what everyone is sent.
      if (held.length >= MAX_ENTRIES) fail("out-of-bounds");
      return [
        {
          type: "entry-added",
          character: command.character,
          kind: command.kind,
          label: command.label,
          ref: command.ref ?? `free-${newId()}`,
          self: !gm,
          ...(command.note !== undefined ? { note: command.note } : {}),
        },
      ];
    }

    case "entry.remove": {
      const data = editable(command.character).data;
      const list = command.kind === "item" ? data.items : data.abilities;
      if (list[command.index]?.label !== command.label) fail("not-found");
      const { character, kind, index, label } = command;
      return [{ type: "entry-removed", character, kind, index, label }];
    }

    case "pool.max": {
      // A pool of the definition, or one the sheet already holds.
      const held = own(editable(command.character).data.pools, command.pool);
      if (!held && poolScope(command.pool) !== "entity") fail("not-found");
      const pool = definition.pools.find((p) => p.id === command.pool);
      // A pool new to the sheet starts where the definition says a character's pools start.
      const value = !held && pool && (pool.start ?? (pool.role === "harm" ? "empty" : "full")) === "full" ? command.max : 0;
      return [
        {
          type: "pool-max-set",
          character: command.character,
          pool: command.pool,
          max: command.max,
          ...(held ? {} : { value }),
        },
      ];
    }

    case "pool.remove": {
      const pools = editable(command.character).data.pools;
      if (!own(pools, command.pool)) fail("not-found");
      return [{ type: "pool-removed", character: command.character, pool: command.pool }];
    }

    case "attribute.set":
      editable(command.character);
      if (!definition.attributes.some((a) => a.id === command.attribute)) fail("not-found");
      return [
        { type: "attribute-set", character: command.character, attribute: command.attribute, value: command.value },
      ];

    case "session.pause":
    case "session.resume":
    case "session.end": {
      if (!gm && hasGm) fail("not-allowed");
      const { status } = state.session;
      const allowed = { "session.pause": status === "open", "session.resume": status === "paused", "session.end": status !== "ended" };
      if (!allowed[command.type]) fail("invalid");
      const done = { "session.pause": "session-paused", "session.resume": "session-resumed", "session.end": "session-ended" } as const;
      if (command.type === "session.resume") return [{ type: done[command.type] }];
      // The time is part of the record, so that a replay says the same.
      const at = new Date().toISOString();
      const note = command.type === "session.end" ? command.note : undefined;
      return [{ type: done[command.type], at, ...(note !== undefined ? { note } : {}) }];
    }

    case "session.start": {
      if (!gm && hasGm) fail("not-allowed");
      if (state.session.status !== "ended") fail("invalid");
      const offered = resettable(definition);
      if (command.reset.some((id) => !offered.includes(id))) fail("not-found");
      const values = definition.pools
        .filter((pool) => command.reset.includes(pool.id))
        .flatMap((pool) => {
          // A table starts its shared pools empty, so a new session does too unless the definition says full.
          const start = pool.start ?? (pool.scope !== "entity" || pool.role === "harm" ? "empty" : "full");
          const at = (max: number) => (start === "empty" ? 0 : max);
          if (pool.scope !== "entity") {
            const held = own(state.sharedPools, pool.id);
            // A pool without a real maximum has nothing to be full of.
            return held ? [{ pool: pool.id, value: held.unbounded ? 0 : at(held.max) }] : [];
          }
          return Object.entries(state.characters).flatMap(([character, { data }]) => {
            const held = own(data.pools, pool.id);
            return held ? [{ character, pool: pool.id, value: at(held.max) }] : [];
          });
        });
      return [{ type: "session-started", values }];
    }

    case "own.add": {
      editable(command.character);
      const { character, kind, label, value } = command;
      return [{ type: "own-added", character, id: `own-${newId()}`, kind, label, value }];
    }

    case "own.set": {
      const entries = editable(command.character).data.own ?? [];
      if (!entries.some((entry) => entry.id === command.id)) fail("not-found");
      return [{ type: "own-set", character: command.character, id: command.id, value: command.value }];
    }

    case "pool.add":
      editable(command.character);
      return [
        {
          type: "pool-added",
          character: command.character,
          pool: `own-${newId()}`,
          label: command.label,
          max: command.max,
        },
      ];

    case "character.name":
      editable(command.character);
      return [{ type: "character-renamed", character: command.character, name: command.name }];

    case "character.field": {
      editable(command.character);
      // A picture and the introduction have their own ways.
      const known = definition.cardFields.find((f) => f.id === command.field);
      if (!known || (known.kind !== "text" && known.kind !== "list")) fail("not-found");
      return [{ type: "field-set", character: command.character, field: command.field, value: command.value }];
    }

    case "character.intro":
      editable(command.character);
      return [{ type: "intro-set", character: command.character, text: command.text }];

    case "character.background": {
      const { data } = editable(command.character);
      const sections = gm ? withUnreadKept(data.background, command.sections) : command.sections;
      if (sections.length > MAX_SECTIONS) fail("invalid");
      const { goal } = definition;
      if (goal && originOf(data) === "imported" && lockedPart(sections, goal) !== lockedPart(data.background, goal)) {
        fail("not-allowed");
      }
      return [
        {
          type: "background-set",
          character: command.character,
          // The text of a block with options is what is kept of them, so that the two cannot disagree.
          sections: sections.map((section) =>
            section.choices
              ? { ...section, text: section.choices.filter((choice) => choice.kept).map((choice) => choice.text).join("\n") }
              : section,
          ),
        },
      ];
    }

    case "goal.pick": {
      const { goal, character } = ownedForGoal(command.character);
      if (originOf(character.data) !== "imported") fail("not-allowed");
      if (currentGoal(character, goal) && !character.allowed) fail("not-allowed");
      const block =
        goalBlocks(character.data.background, goal).find((s) => s.choices?.some((c) => c.text === command.text)) ??
        fail("not-found");
      if (character.achieved?.includes(command.text)) fail("not-allowed");
      return [{ type: "goal-picked", character: command.character, heading: block.heading, text: command.text }];
    }

    case "goal.set": {
      const { goal, character } = ownedForGoal(command.character);
      if (originOf(character.data) !== "entered" || character.goal?.achieved) fail("not-allowed");
      if ((command.roll === undefined) === (command.text === undefined)) fail("invalid");
      if (command.roll !== undefined && command.roll > goal.die) fail("out-of-bounds");
      const text =
        command.roll === undefined
          ? command.text?.trim()
          : rolled(character, definition, goal, command.roll);
      if (text === undefined) return fail("not-found");
      const source = command.roll === undefined ? "typed" : "roll";
      return [{ type: "goal-set", character: command.character, text, source }];
    }

    case "goal.achieve": {
      const { goal, character, current } = refereed(command.character);
      if (!current || current.achieved) return fail("invalid");
      const shared = poolScope(goal.pool) !== "entity";
      // Without the pool nothing would be paid, and the goal would be used up all the same.
      const pool = own(shared ? state.sharedPools : character.data.pools, goal.pool) ?? fail("invalid");
      const next = Math.min(pool.max, pool.value + goal.amount);
      const reminders =
        !shared && crossed(definition, goal.pool, pool.value, next)
          ? remindersFor({ threshold: goal.pool, actor: command.character }, state, definition, newId)
          : [];
      const target: Target = shared ? { kind: "shared" } : { kind: "character", id: command.character };
      const { text, source } = current;
      return [
        {
          type: "goal-achieved",
          character: command.character,
          goal: { text, source },
          paid: { target, pool: goal.pool, amount: goal.amount },
          ...(reminders.length > 0 ? { reminders } : {}),
        },
      ];
    }

    case "goal.allow": {
      const { character, current } = refereed(command.character);
      if (originOf(character.data) !== "imported") fail("not-allowed");
      if (!current || character.allowed) fail("invalid");
      return [{ type: "goal-allowed", character: command.character }];
    }

    case "skill.set":
      editable(command.character);
      if (!definition.skills.some((s) => s.id === command.skill)) fail("not-found");
      return [{ type: "skill-set", character: command.character, skill: command.skill, value: command.value }];

    case "derived.set":
      editable(command.character);
      // A pool's maximum is the pool's own to hold.
      if (!definition.derived?.some((d) => d.id === command.id && d.pool === undefined)) fail("not-found");
      return [{ type: "derived-set", character: command.character, id: command.id, value: command.value }];

    case "test.declare": {
      if (command.name !== undefined) gmOnly();
      const category = definition.testCategories.find((c) => c.id === command.test) ?? fail("not-found");
      if (command.skill !== undefined && !definition.skills.some((s) => s.id === command.skill)) {
        // A skill the book does not name is on one sheet, and only who may change that sheet names it.
        const sheet = "character" in command.who ? editable(command.who.character).data : undefined;
        if (!sheet?.own?.some((entry) => entry.kind === "skill" && entry.id === command.skill)) fail("not-found");
      }
      // Anyone may declare for anyone, so reminders also work for players without the app.
      // The whole table is who plays: a character nobody has taken is not at it. A table where
      // nobody has one yet, such as a GM alone, means all of them.
      const taken = Object.keys(state.characters).filter((id) => state.characters[id]?.seat);
      const named =
        "table" in command.who
          ? taken.length
            ? taken
            : Object.keys(state.characters)
          : "characters" in command.who
            ? command.who.characters
            : [command.who.character];
      const actors = named.every((id) => own(state.characters, id)) ? named : fail("not-found");
      const tests = actors.map((character) => ({
        id: newId(),
        character,
        by: viewer.seat,
        test: category.id,
        ...(command.skill !== undefined ? { skill: command.skill } : {}),
        ...(command.name !== undefined ? { name: command.name.trim() } : {}),
      }));
      const reminders = actors.flatMap((actor) =>
        remindersFor({ test: category.id, on: "declared", actor }, state, definition, newId),
      );
      return [{ type: "tests-declared", tests, reminders }];
    }

    case "test.outcome": {
      const test = own(state.tests, command.declared);
      if (!test) return fail("not-found");
      const mine = test.by === viewer.seat || own(state.characters, test.character)?.seat === viewer.seat;
      if (!gm && !mine) return fail("not-found");
      if (test.outcome !== undefined) return fail("invalid");
      const reminders =
        command.outcome === "skipped"
          ? []
          : remindersFor({ test: test.test, on: command.outcome, actor: test.character }, state, definition, newId);
      return [{ type: "test-outcome", declared: command.declared, outcome: command.outcome, reminders }];
    }

    case "reminder.answer": {
      const reminder = own(state.reminders, command.reminder);
      const owner = reminder ? own(state.characters, reminder.owner) : undefined;
      // Another player's reminder does not exist for the sender.
      if (!reminder || !owner || owner.seat !== viewer.seat) return fail("not-found");
      const answered = { type: "reminder-answered", reminder: command.reminder, yes: command.yes } as const;
      if (!command.yes || !reminder.cost) return [answered];
      const pool = own(owner.data.pools, reminder.cost.pool);
      if (!pool || pool.value < reminder.cost.amount) return fail("out-of-bounds");
      return [{ ...answered, paid: { character: reminder.owner, ...reminder.cost } }];
    }

    case "reminder.setting": {
      const character = editable(command.character);
      if (!character.data.abilities.some((a) => a.id === command.ability)) fail("not-found");
      return [
        {
          type: "reminder-setting-set",
          character: command.character,
          ability: command.ability,
          setting: command.setting,
        },
      ];
    }

    case "triggers.set": {
      // The GM says when an ability applies for the table; a player only for their own reminders.
      const holders = Object.entries(state.characters)
        .filter(([, c]) => c.seat === viewer.seat && c.data.abilities.some((a) => a.id === command.ability))
        .map(([id]) => id);
      if (!gm && holders.length === 0) return fail("not-allowed");
      // A reminder appearing is itself information: only the GM may write one that answers to
      // another character's scores or pools.
      if (!gm && command.triggers.some(readsOthers)) fail("not-allowed");
      for (const { event, cost, type } of command.triggers) {
        if ("test" in event && !definition.testCategories.some((c) => c.id === event.test)) fail("not-found");
        if ("threshold" in event && poolScope(event.threshold) !== "entity") fail("not-found");
        if (cost && (type !== "cta" || poolScope(cost.pool) !== "entity")) fail("invalid");
      }
      const set = { type: "triggers-set", ability: command.ability, triggers: command.triggers } as const;
      return [gm ? set : { ...set, characters: holders }];
    }

    case "note.add":
      if (Object.values(state.notes).filter((n) => n.author === viewer.seat).length >= MAX_NOTES) fail("out-of-bounds");
      return [
        { type: "note-added", id: newId(), author: viewer.seat, text: command.text, audience: reaches(command.audience) },
      ];

    case "note.share":
      note(command.note);
      return [{ type: "note-shared", note: command.note, audience: reaches(command.audience) }];

    case "note.remove":
      note(command.note);
      return [{ type: "note-removed", note: command.note }];

    case "share.set": {
      const own = Object.entries(state.characters).find(([, c]) => c.seat === viewer.seat);
      if (!own) return fail("not-found");
      return [{ type: "sharing-set", character: own[0], section: command.section, audience: reaches(command.audience) }];
    }
  }
}

/** The pools the definition sends back to their start when a session begins. */
export const resettable = (definition: SystemDefinition): string[] =>
  definition.pools.filter((pool) => pool.reset === "session-start").map((pool) => pool.id);

import type { Command, SystemDefinition, Target } from "@hireling/shared";
import type { Viewer } from "./project.js";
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
}

const fail = (reason: CommandError["reason"]): never => {
  throw new CommandError(reason);
};

/** Checks that the sender may do this, and resolves it into events with all ids chosen. */
export function resolve(
  command: Exclude<Command, { type: "undo" }>,
  viewer: Viewer,
  state: SessionState,
  { definition, hasGm }: Rules,
  newId: () => string = () => crypto.randomUUID(),
): SessionEvent[] {
  const gm = viewer.kind === "gm";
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

  function factAudience(to: string[]): string[] {
    return [...new Set(to)];
  }

  /** A character whose sheet the sender may change: their own, or any for the GM. */
  function editable(id: string) {
    const character = own(state.characters, id);
    if (!character) return fail("not-found");
    if (!gm && character.seat !== viewer.seat) return fail("not-allowed");
    return character;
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
      return [{ type: "pool-changed", target: command.target, pool: command.pool, delta: command.delta }];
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
      const { pool } = command;
      if (pool && poolScope(pool.id) !== "entity") fail("not-found");
      return Array.from({ length: command.count }, (_, index) => ({
        type: "npc-added",
        id: newId(),
        label: command.count === 1 ? command.label : `${command.label} ${index + 1}`,
        listed: command.listed,
        pools: pool ? { [pool.id]: { value: 0, max: pool.max } } : {},
      }));
    }

    case "scene.add":
    case "scene.open": {
      // With a GM, scenes are theirs; without one, any member keeps them.
      if (!gm && hasGm) fail("not-allowed");
      if (command.type === "scene.add") return [{ type: "scene-added", id: newId(), name: command.name }];
      if (!own(state.scenes, command.scene)) fail("not-found");
      return [{ type: "scene-opened", scene: command.scene }];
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

    case "fact.add":
      gmOnly();
      return [{ type: "fact-added", id: newId(), text: command.text, to: factAudience(command.to) }];

    case "fact.reveal":
      gmOnly();
      if (!own(state.facts, command.fact)) fail("not-found");
      return [{ type: "fact-revealed", fact: command.fact, to: factAudience(command.to) }];

    case "entry.add": {
      editable(command.character);
      const known = command.kind === "item" ? definition.items : definition.abilities;
      if (command.ref !== undefined && !known.some((e) => e.id === command.ref)) fail("not-found");
      return [
        {
          type: "entry-added",
          character: command.character,
          kind: command.kind,
          label: command.label,
          ref: command.ref ?? `free-${newId()}`,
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

    case "pool.max":
      editable(command.character);
      if (poolScope(command.pool) !== "entity") fail("not-found");
      return [{ type: "pool-max-set", character: command.character, pool: command.pool, max: command.max }];

    case "attribute.set":
      editable(command.character);
      if (!definition.attributes.some((a) => a.id === command.attribute)) fail("not-found");
      return [
        { type: "attribute-set", character: command.character, attribute: command.attribute, value: command.value },
      ];

    case "note.add":
      return [
        { type: "note-added", id: newId(), author: viewer.seat, text: command.text, audience: command.audience },
      ];

    case "note.share":
      note(command.note);
      return [{ type: "note-shared", note: command.note, audience: command.audience }];

    case "note.remove":
      note(command.note);
      return [{ type: "note-removed", note: command.note }];

    case "share.set": {
      const own = Object.entries(state.characters).find(([, c]) => c.seat === viewer.seat);
      if (!own) return fail("not-found");
      return [{ type: "sharing-set", character: own[0], section: command.section, audience: command.audience }];
    }
  }
}

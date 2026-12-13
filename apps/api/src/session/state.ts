import type { CharacterData, ConditionInstance, PoolValue, ShareAudience, Target } from "@hireling/shared";

/** What the server knows about a session. It never leaves the server; see `project.ts`. */
export interface SessionState {
  characters: Record<string, CharacterState>;
  npcs: Record<string, NpcState>;
  scenes: Record<string, { name: string }>;
  /** The scene the table is in, or null before the first one. */
  scene: string | null;
  sharedPools: Record<string, PoolValue>;
  damage: { by: string; against: string; amount: number }[];
  facts: Record<string, { text: string; to: string[] }>;
  notes: Record<string, { author: string; text: string; audience: ShareAudience }>;
}

export interface CharacterState {
  seat: string | null;
  data: CharacterData;
  conditions: ConditionInstance[];
  sharing: Record<string, ShareAudience>;
}

export interface NpcState {
  label: string;
  /** The scene it was added in. */
  scene: string | null;
  listed: boolean;
  pools: Record<string, PoolValue>;
  conditions: ConditionInstance[];
  down: boolean;
}

/** Events are the resolved facts: ids are already chosen, so replay gives the same state. */
export type SessionEvent =
  | { type: "character-added"; id: string; seat: string | null; data: CharacterData }
  | { type: "character-seated"; id: string; seat: string | null }
  | { type: "shared-pool-added"; pool: string; value: number; max: number }
  | { type: "pool-changed"; target: Target; pool: string; delta: number }
  | { type: "condition-added"; target: Target; condition: ConditionInstance }
  | { type: "condition-removed"; target: Target; instance: string }
  | { type: "npc-added"; id: string; label: string; listed: boolean; pools: Record<string, PoolValue> }
  | { type: "npc-listed"; npc: string; listed: boolean }
  | { type: "scene-added"; id: string; name: string }
  | { type: "scene-opened"; scene: string }
  | { type: "npc-down"; npc: string; down: boolean }
  | { type: "damage-logged"; by: string; against: string; amount: number; npc?: string; pool: string }
  | { type: "fact-added"; id: string; text: string; to: string[] }
  | { type: "fact-revealed"; fact: string; to: string[] }
  | { type: "note-added"; id: string; author: string; text: string; audience: ShareAudience }
  | { type: "note-shared"; note: string; audience: ShareAudience }
  | { type: "note-removed"; note: string }
  | { type: "sharing-set"; character: string; section: string; audience: ShareAudience }
  | { type: "entry-added"; character: string; kind: "item" | "ability"; label: string; ref: string }
  | { type: "entry-removed"; character: string; kind: "item" | "ability"; index: number; label: string }
  | { type: "pool-max-set"; character: string; pool: string; max: number }
  | { type: "attribute-set"; character: string; attribute: string; value: number };

export const emptyState = (): SessionState => ({
  characters: {},
  npcs: {},
  scenes: {},
  scene: null,
  sharedPools: {},
  damage: [],
  facts: {},
  notes: {},
});

/**
 * Looks up an id that came from outside. Plain indexing would also answer to "constructor" or
 * "__proto__" with the object's own machinery, and writing to that changes every object.
 */
export const own = <T>(record: Record<string, T>, id: string): T | undefined =>
  Object.hasOwn(record, id) ? record[id] : undefined;

const clamp = (value: number, max: number): number => Math.max(0, Math.min(max, value));

function poolsOf(state: SessionState, target: Target): Record<string, PoolValue> | undefined {
  if (target.kind === "shared") return state.sharedPools;
  return target.kind === "npc" ? own(state.npcs, target.id)?.pools : own(state.characters, target.id)?.data.pools;
}

function conditionsOf(state: SessionState, target: Target): ConditionInstance[] | undefined {
  if (target.kind === "shared") return undefined;
  return (target.kind === "npc" ? own(state.npcs, target.id) : own(state.characters, target.id))?.conditions;
}

/**
 * Applies one event in place. An event whose subject is gone (undone or erased) does nothing,
 * so compensating an earlier event can never break replay.
 */
export function apply(state: SessionState, event: SessionEvent): void {
  switch (event.type) {
    case "character-added":
      state.characters[event.id] = {
        seat: event.seat,
        data: structuredClone(event.data),
        conditions: [],
        sharing: {},
      };
      break;
    case "character-seated": {
      const character = own(state.characters, event.id);
      if (character) character.seat = event.seat;
      break;
    }
    case "shared-pool-added":
      state.sharedPools[event.pool] = { value: event.value, max: event.max };
      break;
    case "pool-changed": {
      const pool = own(poolsOf(state, event.target) ?? {}, event.pool);
      if (pool) pool.value = clamp(pool.value + event.delta, pool.max);
      break;
    }
    case "condition-added":
      conditionsOf(state, event.target)?.push({ ...event.condition });
      break;
    case "condition-removed": {
      const list = conditionsOf(state, event.target);
      const at = list?.findIndex((c) => c.instance === event.instance) ?? -1;
      if (at >= 0) list?.splice(at, 1);
      break;
    }
    case "npc-added":
      state.npcs[event.id] = {
        label: event.label,
        scene: state.scene,
        listed: event.listed,
        pools: structuredClone(event.pools),
        conditions: [],
        down: false,
      };
      break;
    case "npc-listed": {
      const npc = own(state.npcs, event.npc);
      if (npc) npc.listed = event.listed;
      break;
    }
    case "scene-added":
      state.scenes[event.id] = { name: event.name };
      state.scene = event.id;
      break;
    case "scene-opened":
      if (own(state.scenes, event.scene)) state.scene = event.scene;
      break;
    case "npc-down": {
      const npc = own(state.npcs, event.npc);
      if (npc) npc.down = event.down;
      break;
    }
    case "damage-logged": {
      state.damage.push({ by: event.by, against: event.against, amount: event.amount });
      // Against a tracked NPC the GM's pool fills as well.
      const npc = event.npc ? own(state.npcs, event.npc) : undefined;
      const pool = npc ? own(npc.pools, event.pool) : undefined;
      if (pool) pool.value = clamp(pool.value + event.amount, pool.max);
      break;
    }
    case "fact-added":
      state.facts[event.id] = { text: event.text, to: [...event.to] };
      break;
    case "fact-revealed": {
      const fact = own(state.facts, event.fact);
      if (fact) fact.to = [...new Set([...fact.to, ...event.to])];
      break;
    }
    case "note-added":
      state.notes[event.id] = { author: event.author, text: event.text, audience: event.audience };
      break;
    case "note-shared": {
      const note = own(state.notes, event.note);
      if (note) note.audience = event.audience;
      break;
    }
    case "note-removed":
      Reflect.deleteProperty(state.notes, event.note);
      break;
    case "entry-added": {
      const data = own(state.characters, event.character)?.data;
      if (event.kind === "item") data?.items.push({ id: event.ref, label: event.label });
      else data?.abilities.push({ id: event.ref, label: event.label });
      break;
    }
    case "entry-removed": {
      const list = own(state.characters, event.character)?.data[event.kind === "item" ? "items" : "abilities"];
      // The label guards against removing a neighbour after an earlier event was undone.
      if (list?.[event.index]?.label === event.label) list.splice(event.index, 1);
      break;
    }
    case "pool-max-set": {
      const pools = own(state.characters, event.character)?.data.pools;
      if (!pools) break;
      const value = own(pools, event.pool)?.value ?? 0;
      // Defining a key that came from outside must not reach the object's prototype.
      Object.defineProperty(pools, event.pool, {
        value: { value: Math.min(value, event.max), max: event.max },
        enumerable: true,
        writable: true,
        configurable: true,
      });
      break;
    }
    case "attribute-set": {
      const attributes = own(state.characters, event.character)?.data.attributes;
      if (attributes) {
        Object.defineProperty(attributes, event.attribute, {
          value: event.value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      break;
    }
    case "sharing-set": {
      const character = own(state.characters, event.character);
      if (character) character.sharing[event.section] = event.audience;
      break;
    }
  }
}

export function replay(events: readonly SessionEvent[]): SessionState {
  const state = emptyState();
  for (const event of events) apply(state, event);
  return state;
}

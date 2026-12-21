import { type BackgroundSection, type CharacterData, type CharacterGoal, type ConditionInstance, originOf, type PoolValue, type ShareAudience, type Target, type Trigger } from "@hireling/shared";

/** What the server knows about a session. It never leaves the server; see `project.ts`. */
export interface Reminder {
  id: string;
  owner: string;
  ability: string;
  actor: string;
  type: "informational" | "cta";
  text: string;
  range?: { distance: number; unit: string };
  cost?: { pool: string; amount: number };
  quiet?: boolean;
}

export interface DeclaredTest {
  character: string;
  by: string;
  test: string;
  skill?: string;
  /** What the GM called it; for the GM alone. */
  name?: string;
  outcome?: "passed" | "failed" | "skipped";
}

export interface SessionState {
  session: {
    number: number;
    status: "open" | "paused" | "ended";
    since?: string;
    note?: string;
    lastPlayed?: string;
  };
  tests: Record<string, DeclaredTest>;
  /** Open reminders by id. */
  reminders: Record<string, Reminder>;
  /** Keyed by character and ability; absent means "always". */
  reminderSettings: Record<string, "quiet" | "off">;
  /** A player's own triggers, keyed by character and ability. They replace the table's for that character. */
  ownTriggers: Record<string, Trigger[]>;
  /** Abilities a player put on their own sheet, keyed by character and ability. */
  selfAdded: Record<string, true>;
  /** Triggers the GM wrote for the whole table, by ability id. */
  triggers: Record<string, Trigger[]>;
  characters: Record<string, CharacterState>;
  npcs: Record<string, NpcState>;
  scenes: Record<string, SceneState>;
  /** The scene the table is in, or null before the first one. */
  scene: string | null;
  sharedPools: Record<string, PoolValue>;
  /** Who last changed a shared pool: a seat id, or "gm". */
  sharedBy: Record<string, string>;
  /** Who last changed which scene runs: a seat id, or "gm". */
  sceneBy?: string;
  /** How often that happened: tells a change apart for those who may not learn which scene it is. */
  sceneChanges: number;
  damage: { by: string; against: string; amount: number }[];
  facts: Record<string, { text: string; to: string[]; meant?: string }>;
  notes: Record<string, { author: string; text: string; audience: ShareAudience }>;
}

export interface SceneState {
  name: string;
  notes?: string;
  source?: string;
  /** Made by the players, so nothing in it is a GM's preparation. */
  table?: true;
  zones: Record<string, { name: string; next: string[] }>;
  /** The zone each placed character is in, by character id. */
  places: Record<string, string>;
  /** Who last moved each character, by character id: a seat id, or "gm". */
  movedBy: Record<string, string>;
}

export interface CharacterState {
  seat: string | null;
  data: CharacterData;
  conditions: ConditionInstance[];
  sharing: Record<string, ShareAudience>;
  goal?: CharacterGoal;
  /** The words of every goal achieved, which a pre-made may not pick again. */
  achieved?: string[];
  /** A pre-made may pick again although it holds a goal. */
  allowed?: true;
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
  | { type: "portrait-set"; character: string; portrait: string }
  | { type: "pool-removed"; character: string; pool: string }
  | { type: "character-seated"; id: string; seat: string | null }
  | { type: "shared-pool-added"; pool: string; value: number; max: number; unbounded?: true }
  /** `by` is said for shared pools only: a seat id, or "gm". */
  | { type: "pool-changed"; target: Target; pool: string; delta: number; by?: string }
  | { type: "condition-added"; target: Target; condition: ConditionInstance }
  | { type: "condition-removed"; target: Target; instance: string }
  | { type: "npc-added"; id: string; label: string; listed: boolean; pools: Record<string, PoolValue> }
  | { type: "npc-listed"; npc: string; listed: boolean }
  /** `source` says what it was prepared from, so that it is not prepared twice. */
  /** `by` on scene and place events is a seat id, or "gm"; older records have none. */
  | { type: "scene-added"; id: string; name: string; notes?: string; source?: string; table?: true; by?: string }
  | { type: "scene-opened"; scene: string; by?: string }
  | { type: "npc-down"; npc: string; down: boolean }
  | { type: "zone-added"; scene: string; id: string; name: string }
  | { type: "zone-removed"; scene: string; zone: string }
  | { type: "zone-renamed"; scene: string; zone: string; name: string }
  | { type: "zone-linked"; scene: string; zone: string; other: string; next: boolean }
  | { type: "character-placed"; scene: string; character: string; zone: string | null; by?: string }
  | { type: "damage-logged"; by: string; against: string; amount: number; npc?: string; pool: string }
  | { type: "fact-added"; id: string; text: string; to: string[] }
  | { type: "fact-revealed"; fact: string; to: string[] }
  | { type: "fact-edited"; fact: string; text: string }
  | { type: "fact-removed"; fact: string }
  | { type: "fact-withdrawn"; fact: string }
  | { type: "fact-meant"; fact: string; character: string | null }
  | { type: "note-added"; id: string; author: string; text: string; audience: ShareAudience }
  | { type: "note-shared"; note: string; audience: ShareAudience }
  | { type: "note-removed"; note: string }
  | { type: "sharing-set"; character: string; section: string; audience: ShareAudience }
  | { type: "tests-declared"; tests: (DeclaredTest & { id: string })[]; reminders: Reminder[] }
  | { type: "test-outcome"; declared: string; outcome: "passed" | "failed" | "skipped"; reminders: Reminder[] }
  | { type: "reminders-raised"; reminders: Reminder[] }
  | { type: "reminder-answered"; reminder: string; yes: boolean; paid?: { character: string; pool: string; amount: number } }
  /** `characters` limits the rule to them; without it, it is the table's. */
  | { type: "triggers-set"; ability: string; triggers: Trigger[]; characters?: string[] }
  | { type: "reminder-setting-set"; character: string; ability: string; setting: "always" | "quiet" | "off" }
  | { type: "entry-added"; character: string; kind: "item" | "ability"; label: string; ref: string; self: boolean; note?: string }
  | { type: "entry-removed"; character: string; kind: "item" | "ability"; index: number; label: string }
  | { type: "pool-max-set"; character: string; pool: string; max: number; value?: number }
  | { type: "attribute-set"; character: string; attribute: string; value: number | null }
  | { type: "character-renamed"; character: string; name: string }
  | { type: "field-set"; character: string; field: string; value: string | string[] }
  | { type: "intro-set"; character: string; text: string }
  | { type: "background-set"; character: string; sections: BackgroundSection[] }
  | { type: "npc-renamed"; npc: string; label: string }
  | { type: "npc-removed"; npc: string }
  | { type: "npc-pool-set"; npc: string; pool: string; max: number }
  | { type: "scene-renamed"; scene: string; name: string; notes?: string }
  | { type: "scene-removed"; scene: string; by?: string }
  | { type: "session-paused"; at?: string }
  | { type: "session-resumed" }
  | { type: "session-ended"; at?: string; note?: string }
  | { type: "session-started"; values: { character?: string; pool: string; value: number }[] }
  | { type: "skill-set"; character: string; skill: string; value: number | null }
  | { type: "derived-set"; character: string; id: string; value: number | null }
  | { type: "own-added"; character: string; id: string; kind: "attribute" | "skill"; label: string; value: number }
  | { type: "own-set"; character: string; id: string; value: number | null }
  | { type: "pool-added"; character: string; pool: string; label: string; max: number }
  | { type: "goal-set"; character: string; text: string; source: "roll" | "typed" }
  | { type: "goal-picked"; character: string; heading: string; text: string }
  | {
      type: "goal-achieved";
      character: string;
      goal: CharacterGoal;
      /** The reward as the definition names it; the pool's maximum bounds it when applied. */
      paid: { target: Target; pool: string; amount: number };
      reminders?: Reminder[];
    }
  | { type: "goal-allowed"; character: string };

export const emptyState = (): SessionState => ({
  session: { number: 1, status: "open" },
  characters: {},
  tests: {},
  reminders: {},
  triggers: {},
  ownTriggers: {},
  selfAdded: {},
  reminderSettings: {},
  npcs: {},
  scenes: {},
  scene: null,
  sharedPools: {},
  sharedBy: {},
  sceneChanges: 0,
  damage: [],
  facts: {},
  notes: {},
});

/** The name of a skill only this character's sheet has. */
export const ownSkill = (state: SessionState, { character, skill }: DeclaredTest): string | undefined =>
  state.characters[character]?.data.own?.find((entry) => entry.kind === "skill" && entry.id === skill)?.label;

/**
 * Looks up an id that came from outside. Plain indexing would also answer to "constructor" or
 * "__proto__" with the object's own machinery, and writing to that changes every object.
 */
export const own = <T>(record: Record<string, T>, id: string): T | undefined =>
  Object.hasOwn(record, id) ? record[id] : undefined;

/** Ids hold no spaces, so two of them joined with one cannot collide. */
export const settingKey = (character: string, ability: string): string => `${character} ${ability}`;

/** Sets a key that came from outside without touching the object's prototype. */
const define = <T>(record: Record<string, T>, key: string, value: T): void => {
  Object.defineProperty(record, key, { value, enumerable: true, writable: true, configurable: true });
};

const raise = (state: SessionState, reminders: Reminder[]): void => {
  for (const reminder of reminders) state.reminders[reminder.id] = { ...reminder };
};

const changedScene = (state: SessionState, by: string | undefined): void => {
  state.sceneChanges += 1;
  if (by !== undefined) state.sceneBy = by;
  else delete state.sceneBy;
};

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
    case "portrait-set": {
      const data = own(state.characters, event.character)?.data;
      if (data) data.portrait = event.portrait;
      break;
    }
    case "pool-removed": {
      const pools = own(state.characters, event.character)?.data.pools;
      if (pools) Reflect.deleteProperty(pools, event.pool);
      break;
    }
    case "character-seated": {
      const character = own(state.characters, event.id);
      if (character) character.seat = event.seat;
      break;
    }
    case "shared-pool-added":
      state.sharedPools[event.pool] = {
        value: event.value,
        max: event.max,
        ...(event.unbounded ? { unbounded: event.unbounded } : {}),
      };
      break;
    case "pool-changed": {
      const pool = own(poolsOf(state, event.target) ?? {}, event.pool);
      if (pool) pool.value = clamp(pool.value + event.delta, pool.max);
      if (pool && event.by !== undefined) define(state.sharedBy, event.pool, event.by);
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
    case "npc-renamed": {
      const npc = own(state.npcs, event.npc);
      if (npc) npc.label = event.label;
      break;
    }
    case "npc-removed":
      Reflect.deleteProperty(state.npcs, event.npc);
      break;
    case "npc-pool-set": {
      const pools = own(state.npcs, event.npc)?.pools;
      if (pools) define(pools, event.pool, { value: Math.min(own(pools, event.pool)?.value ?? 0, event.max), max: event.max });
      break;
    }
    case "scene-renamed": {
      const scene = own(state.scenes, event.scene);
      if (!scene) break;
      scene.name = event.name;
      if (event.notes === "") delete scene.notes;
      else if (event.notes !== undefined) scene.notes = event.notes;
      break;
    }
    case "scene-removed":
      if (!own(state.scenes, event.scene)) break;
      Reflect.deleteProperty(state.scenes, event.scene);
      for (const [id, npc] of Object.entries(state.npcs)) if (npc.scene === event.scene) Reflect.deleteProperty(state.npcs, id);
      // No other scene starts by itself: its enemies and zones would be shown without anybody asking.
      if (state.scene === event.scene) {
        state.scene = null;
        changedScene(state, event.by);
      }
      break;
    case "scene-added":
      state.scenes[event.id] = {
        name: event.name,
        ...(event.notes ? { notes: event.notes } : {}),
        ...(event.source ? { source: event.source } : {}),
        ...(event.table ? { table: true as const } : {}),
        zones: {},
        places: {},
        movedBy: {},
      };
      // Whoever was at the table before the first scene existed is in it.
      if (state.scene === null) for (const npc of Object.values(state.npcs)) npc.scene ??= event.id;
      state.scene = event.id;
      changedScene(state, event.by);
      break;
    case "scene-opened":
      if (own(state.scenes, event.scene)) {
        state.scene = event.scene;
        changedScene(state, event.by);
      }
      break;
    case "zone-added": {
      const scene = own(state.scenes, event.scene);
      if (scene) scene.zones[event.id] = { name: event.name, next: [] };
      break;
    }
    case "zone-removed": {
      const scene = own(state.scenes, event.scene);
      if (!scene) break;
      Reflect.deleteProperty(scene.zones, event.zone);
      for (const zone of Object.values(scene.zones)) zone.next = zone.next.filter((id) => id !== event.zone);
      for (const [character, zone] of Object.entries(scene.places)) {
        if (zone !== event.zone) continue;
        Reflect.deleteProperty(scene.places, character);
        // Nobody moved them: the zone is gone.
        Reflect.deleteProperty(scene.movedBy, character);
      }
      break;
    }
    case "zone-renamed": {
      const zones = own(state.scenes, event.scene)?.zones;
      const zone = zones && own(zones, event.zone);
      if (zone) zone.name = event.name;
      break;
    }
    case "zone-linked": {
      const zones = own(state.scenes, event.scene)?.zones;
      const zone = zones && own(zones, event.zone);
      const other = zones && own(zones, event.other);
      if (!zone || !other) break;
      for (const [from, to] of [
        [zone, event.other],
        [other, event.zone],
      ] as const) {
        from.next = from.next.filter((id) => id !== to);
        if (event.next) from.next.push(to);
      }
      break;
    }
    case "character-placed": {
      const scene = own(state.scenes, event.scene);
      if (!scene || !own(state.characters, event.character)) break;
      // Moving into a zone that is gone still means having left the one before.
      if (event.zone !== null && own(scene.zones, event.zone)) define(scene.places, event.character, event.zone);
      else Reflect.deleteProperty(scene.places, event.character);
      if (event.by !== undefined) define(scene.movedBy, event.character, event.by);
      else Reflect.deleteProperty(scene.movedBy, event.character);
      break;
    }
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
    case "fact-edited": {
      const fact = own(state.facts, event.fact);
      if (fact) fact.text = event.text;
      break;
    }
    case "fact-removed":
      Reflect.deleteProperty(state.facts, event.fact);
      break;
    case "fact-withdrawn": {
      const fact = own(state.facts, event.fact);
      if (fact) fact.to = [];
      break;
    }
    case "fact-meant": {
      const fact = own(state.facts, event.fact);
      if (!fact) break;
      if (event.character === null) delete fact.meant;
      else fact.meant = event.character;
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
      const { note } = event;
      if (event.kind === "item") data?.items.push({ id: event.ref, label: event.label, ...(note ? { note } : {}) });
      else {
        data?.abilities.push({ id: event.ref, label: event.label, ...(note ? { text: note } : {}) });
        if (event.self) state.selfAdded[settingKey(event.character, event.ref)] = true;
      }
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
      const held = own(pools, event.pool);
      const value = Math.min(held?.value ?? event.value ?? 0, event.max);
      define(pools, event.pool, { value, max: event.max, ...(held?.label !== undefined ? { label: held.label } : {}) });
      break;
    }
    case "character-renamed": {
      const data = own(state.characters, event.character)?.data;
      if (data) data.name = event.name;
      break;
    }
    case "field-set": {
      const fields = own(state.characters, event.character)?.data.fields;
      if (!fields) break;
      if (event.value.length === 0) Reflect.deleteProperty(fields, event.field);
      else define(fields, event.field, structuredClone(event.value));
      break;
    }
    case "intro-set": {
      const data = own(state.characters, event.character)?.data;
      if (!data) break;
      if (event.text) data.intro = event.text;
      else delete data.intro;
      break;
    }
    case "background-set": {
      const data = own(state.characters, event.character)?.data;
      if (!data) break;
      // Guessed from the blocks, so it is settled before they are first written over.
      data.origin = originOf(data);
      data.background = structuredClone(event.sections);
      break;
    }
    case "session-paused":
      state.session.status = "paused";
      if (event.at) state.session.since = event.at;
      break;
    case "session-resumed":
      state.session.status = "open";
      delete state.session.since;
      break;
    case "session-ended":
      state.session.status = "ended";
      // What was open belonged to the session that ended; it must not lie over the next screens.
      state.reminders = {};
      if (event.at) state.session.since = event.at;
      if (event.note) state.session.note = event.note;
      else delete state.session.note;
      break;
    case "session-started": {
      const { number, note, since } = state.session;
      state.session = {
        number: number + 1,
        status: "open",
        ...(note ? { note } : {}),
        ...(since ? { lastPlayed: since } : {}),
      };
      state.damage = [];
      // A goal drawn or written for a session ends with it.
      for (const character of Object.values(state.characters)) {
        if (character.goal && character.goal.source !== "sheet") delete character.goal;
      }
      for (const { character, pool, value } of event.values) {
        const pools = character === undefined ? state.sharedPools : own(state.characters, character)?.data.pools;
        const held = pools ? own(pools, pool) : undefined;
        if (held) held.value = clamp(value, held.max);
      }
      break;
    }
    case "own-added": {
      const { character, id, kind, label, value } = event;
      const data = own(state.characters, character)?.data;
      if (data) (data.own ??= []).push({ id, kind, label, value });
      break;
    }
    case "own-set": {
      const data = own(state.characters, event.character)?.data;
      const at = data?.own?.findIndex((entry) => entry.id === event.id) ?? -1;
      const entry = data?.own?.[at];
      if (!entry) break;
      if (event.value === null) data.own?.splice(at, 1);
      else entry.value = event.value;
      break;
    }
    case "pool-added": {
      const pools = own(state.characters, event.character)?.data.pools;
      if (pools) define(pools, event.pool, { value: event.max, max: event.max, label: event.label });
      break;
    }
    case "skill-set": {
      const data = own(state.characters, event.character)?.data;
      if (!data) break;
      if (event.value === null) Reflect.deleteProperty(data.skills ?? {}, event.skill);
      else define((data.skills ??= {}), event.skill, event.value);
      break;
    }
    case "derived-set": {
      const data = own(state.characters, event.character)?.data;
      if (!data) break;
      if (event.value === null) Reflect.deleteProperty(data.derived ?? {}, event.id);
      else define((data.derived ??= {}), event.id, event.value);
      break;
    }
    case "attribute-set": {
      const attributes = own(state.characters, event.character)?.data.attributes;
      if (!attributes) break;
      if (event.value === null) Reflect.deleteProperty(attributes, event.attribute);
      else define(attributes, event.attribute, event.value);
      break;
    }
    case "tests-declared":
      for (const { id, ...test } of event.tests) state.tests[id] = { ...test };
      raise(state, event.reminders);
      break;
    case "test-outcome": {
      const test = own(state.tests, event.declared);
      if (test) test.outcome = event.outcome;
      raise(state, event.reminders);
      break;
    }
    case "reminders-raised":
      raise(state, event.reminders);
      break;
    case "reminder-answered": {
      Reflect.deleteProperty(state.reminders, event.reminder);
      const { paid } = event;
      const pools = paid ? own(state.characters, paid.character)?.data.pools : undefined;
      const pool = paid && pools ? own(pools, paid.pool) : undefined;
      if (paid && pool) pool.value = clamp(pool.value - paid.amount, pool.max);
      break;
    }
    case "triggers-set":
      for (const [rules, key] of event.characters
        ? event.characters.map((id) => [state.ownTriggers, settingKey(id, event.ability)] as const)
        : [[state.triggers, event.ability] as const]) {
        // Defining a key that came from outside must not reach the object's prototype.
        Object.defineProperty(rules, key, {
          value: structuredClone(event.triggers),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      // A rule for the table replaces what players wrote for themselves before it.
      if (!event.characters) {
        for (const id of Object.keys(state.characters)) {
          Reflect.deleteProperty(state.ownTriggers, settingKey(id, event.ability));
        }
      }
      break;
    case "reminder-setting-set": {
      const key = settingKey(event.character, event.ability);
      if (event.setting === "always") Reflect.deleteProperty(state.reminderSettings, key);
      else state.reminderSettings[key] = event.setting;
      break;
    }
    case "goal-set": {
      const character = own(state.characters, event.character);
      if (character) character.goal = { text: event.text, source: event.source };
      break;
    }
    case "goal-picked": {
      const character = own(state.characters, event.character);
      if (!character) break;
      character.goal = { text: event.text, source: "sheet" };
      delete character.allowed;
      for (const section of character.data.background) {
        if (section.heading !== event.heading || !section.choices) continue;
        for (const choice of section.choices) choice.kept = choice.text === event.text;
        section.text = section.choices.filter((choice) => choice.kept).map((choice) => choice.text).join("\n");
      }
      break;
    }
    case "goal-achieved": {
      const character = own(state.characters, event.character);
      if (!character) break;
      character.goal = { ...event.goal, achieved: true };
      (character.achieved ??= []).push(event.goal.text);
      delete character.allowed;
      const { target, pool: id, amount } = event.paid;
      const pool = own(poolsOf(state, target) ?? {}, id);
      if (pool) pool.value = clamp(pool.value + amount, pool.max);
      raise(state, event.reminders ?? []);
      break;
    }
    case "goal-allowed": {
      const character = own(state.characters, event.character);
      if (character) character.allowed = true;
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

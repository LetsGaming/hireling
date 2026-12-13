import { type Static, Type } from "typebox";
import type { SystemDefinition } from "./definition.js";

/** Commands a client may send, and the view the server answers with. No game-specific meaning. */

const closed = { additionalProperties: false } as const;
const Id = Type.String({ minLength: 1, maxLength: 80 });
const Text = Type.String({ minLength: 1, maxLength: 2000 });
const Short = Type.String({ minLength: 1, maxLength: 120 });
const Amount = Type.Integer({ minimum: -999, maximum: 999 });

/** Who besides the owner sees something: nobody, everyone playing, or named seats. */
export const Audience_ = Type.Union([
  Type.Literal("owner"),
  Type.Literal("party"),
  Type.Array(Id, { minItems: 1, maxItems: 20 }),
]);

const Target = Type.Union([
  Type.Object({ kind: Type.Literal("character"), id: Id }, closed),
  Type.Object({ kind: Type.Literal("npc"), id: Id }, closed),
  /** Shared pools, not tied to one entity. */
  Type.Object({ kind: Type.Literal("shared") }, closed),
]);

export const Command = Type.Union([
  Type.Object({ type: Type.Literal("pool.change"), target: Target, pool: Id, delta: Amount }, closed),
  Type.Object(
    {
      type: Type.Literal("condition.add"),
      target: Target,
      /** A condition of the system, or free text such as a modifier the table agreed on. */
      condition: Type.Optional(Id),
      text: Type.Optional(Short),
    },
    closed,
  ),
  Type.Object({ type: Type.Literal("condition.remove"), target: Target, instance: Id }, closed),
  Type.Object(
    {
      type: Type.Literal("npc.add"),
      label: Short,
      count: Type.Integer({ minimum: 1, maximum: 50 }),
      pool: Type.Optional(Type.Object({ id: Id, max: Type.Integer({ minimum: 1, maximum: 999 }) }, closed)),
      /** Players see the name. Numbers and conditions stay with the GM. */
      listed: Type.Boolean(),
    },
    closed,
  ),
  Type.Object({ type: Type.Literal("npc.list"), npc: Id, listed: Type.Boolean() }, closed),
  /** A room or encounter. A new one becomes the current one. */
  Type.Object({ type: Type.Literal("scene.add"), name: Short }, closed),
  Type.Object({ type: Type.Literal("scene.open"), scene: Id }, closed),
  Type.Object({ type: Type.Literal("npc.down"), npc: Id, down: Type.Boolean() }, closed),
  Type.Object(
    { type: Type.Literal("damage.log"), against: Short, npc: Type.Optional(Id), pool: Id, amount: Type.Integer({ minimum: 1, maximum: 999 }) },
    closed,
  ),
  Type.Object({ type: Type.Literal("fact.add"), text: Text, to: Type.Array(Id, { maxItems: 20 }) }, closed),
  Type.Object({ type: Type.Literal("fact.reveal"), fact: Id, to: Type.Array(Id, { minItems: 1, maxItems: 20 }) }, closed),
  Type.Object({ type: Type.Literal("note.add"), text: Text, audience: Audience_ }, closed),
  Type.Object({ type: Type.Literal("note.share"), note: Id, audience: Audience_ }, closed),
  Type.Object({ type: Type.Literal("note.remove"), note: Id }, closed),
  /** A section of the sender's own character: "intro", "background", "abilities", "items", "attributes" or "pool:<id>". */
  Type.Object(
    { type: Type.Literal("share.set"), section: Type.String({ pattern: "^(intro|background|abilities|items|attributes|pool:[a-z0-9-]+)$" }), audience: Audience_ },
    closed,
  ),
  /** Gear and talents of a character. A `ref` links to the definition; without it the label is free text. */
  Type.Object(
    { type: Type.Literal("entry.add"), character: Id, kind: Type.Union([Type.Literal("item"), Type.Literal("ability")]), label: Short, ref: Type.Optional(Id) },
    closed,
  ),
  Type.Object(
    { type: Type.Literal("entry.remove"), character: Id, kind: Type.Union([Type.Literal("item"), Type.Literal("ability")]), index: Type.Integer({ minimum: 0 }), label: Short },
    closed,
  ),
  Type.Object({ type: Type.Literal("pool.max"), character: Id, pool: Id, max: Type.Integer({ minimum: 1, maximum: 999 }) }, closed),
  Type.Object({ type: Type.Literal("attribute.set"), character: Id, attribute: Id, value: Type.Integer({ minimum: 0, maximum: 999 }) }, closed),
  Type.Object({ type: Type.Literal("undo"), position: Type.Integer({ minimum: 1 }) }, closed),
]);

export type Command = Static<typeof Command>;
export type ShareAudience = Static<typeof Audience_>;
export type Target = Static<typeof Target>;

export interface PoolValue {
  value: number;
  max: number;
}

export interface ConditionInstance {
  instance: string;
  condition?: string;
  text?: string;
}

export interface CharacterData {
  name: string;
  /** Card fields by field id. Every one is optional. */
  fields: Record<string, string | string[]>;
  portrait?: string;
  intro?: string;
  attributes: Record<string, number>;
  /** Skill id to its total. */
  skills?: Record<string, number>;
  abilities: { id: string; label: string; text?: string }[];
  items: { id?: string; label: string }[];
  /** Owner-only text such as secrets and objectives. */
  background: { heading: string; text: string }[];
  pools: Record<string, PoolValue>;
}

/** What one viewer knows about a character. Sections that are not shared are absent, not empty. */
export interface CharacterView {
  id: string;
  seat: string | null;
  mine: boolean;
  name: string;
  fields: Record<string, string | string[]>;
  portrait?: string;
  intro?: string;
  attributes?: Record<string, number>;
  skills?: Record<string, number>;
  abilities?: CharacterData["abilities"];
  items?: CharacterData["items"];
  background?: CharacterData["background"];
  pools: Record<string, PoolValue>;
  conditions?: ConditionInstance[];
  /** Only on the owner's own view. */
  sharing?: Record<string, ShareAudience>;
}

export interface NpcView {
  id: string;
  label: string;
  /** GM only. */
  listed?: boolean;
  pools?: Record<string, PoolValue>;
  conditions?: ConditionInstance[];
  down?: boolean;
  /** The pool is full and nobody has decided yet. GM only. */
  suggestDown?: boolean;
}

export interface TallyView {
  against: string;
  total: number;
}

export interface SessionView {
  me: { seat: string; kind: "player" | "gm" };
  hasGm: boolean;
  characters: CharacterView[];
  npcs: NpcView[];
  /** The GM's list; without a GM, everyone's. With a GM, players never learn a scene's name. */
  scenes: { id: string; name: string; current: boolean }[];
  sharedPools: Record<string, PoolValue>;
  /** The viewer's own logged hits; without a GM, the whole party's. */
  tally: TallyView[];
  facts: { id: string; text: string; to?: string[] }[];
  notes: { id: string; text: string; author: string; audience?: ShareAudience; mine: boolean }[];
}

/** The parts of a system definition a table screen draws from. Never rule entries or entities. */
export interface PublicDefinition {
  system: { id: string; name: string };
  attributes: SystemDefinition["attributes"];
  pools: (Omit<SystemDefinition["pools"][number], "thresholds"> & {
    thresholds?: { above: number; label: string }[];
  })[];
  conditions: { id: string; label: string; modifiers?: { target: string; value: number }[] }[];
  testCategories: { id: string; label: string }[];
  cardFields: SystemDefinition["cardFields"];
}

/** What a joined device sees before it has a seat, and what names the people at the table. */
export interface Lobby {
  campaign: { name: string; roomCode: string };
  /** This device started the campaign, so it may take the GM seat. */
  owner: boolean;
  hasGm: boolean;
  /** The seat this device holds. */
  mine: string | null;
  characters: {
    id: string;
    name: string;
    fields: Record<string, string | string[]>;
    portrait?: string;
    intro?: string;
    /** The player's name, while a device holds the seat. */
    heldBy: string | null;
    pin: boolean;
    mine?: boolean;
  }[];
}

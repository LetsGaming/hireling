import { type Static, Type } from "typebox";
import { Trigger } from "./definition.js";
import type { SystemDefinition } from "./definition.js";

/** Commands a client may send, and the view the server answers with. No game-specific meaning. */

const closed = { additionalProperties: false } as const;
const Id = Type.String({ minLength: 1, maxLength: 80 });
const Text = Type.String({ minLength: 1, maxLength: 2000 });
/** A fact may be a whole passage of an adventure. */
const FactText = Type.String({ minLength: 1, maxLength: 4000 });
const Short = Type.String({ minLength: 1, maxLength: 120, pattern: "\\S" });
export const MAX_TEST_NAME = 80;

/** Carries the id of the campaign whose GM-only material the sender was warned about and asked to see. */
export const GM_WARNING_HEADER = "x-hireling-gm-warning";
/** Carries the id of the campaign a table draft request is meant for, which the phone may have left. */
export const DRAFT_CAMPAIGN_HEADER = "x-hireling-draft-campaign";
const Amount = Type.Integer({ minimum: -999, maximum: 999 });

/** How many zones one scene may have. */
export const MAX_ZONES = 12;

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
      /** Further pools, for an enemy saved with more than one. */
      extra: Type.Optional(
        Type.Array(Type.Object({ id: Id, max: Type.Integer({ minimum: 1, maximum: 999 }) }, closed), { maxItems: 8 }),
      ),
      /** Players see the name. Numbers and conditions stay with the GM. */
      listed: Type.Boolean(),
    },
    closed,
  ),
  Type.Object({ type: Type.Literal("npc.list"), npc: Id, listed: Type.Boolean() }, closed),
  /** A room or encounter. A new one becomes the current one. */
  Type.Object({ type: Type.Literal("scene.add"), name: Short, notes: Type.Optional(Text) }, closed),
  Type.Object({ type: Type.Literal("scene.open"), scene: Id }, closed),
  Type.Object({ type: Type.Literal("npc.rename"), npc: Id, label: Short }, closed),
  Type.Object({ type: Type.Literal("npc.remove"), npc: Id }, closed),
  /** Gives an enemy that is taking damage something to track it in. */
  Type.Object({ type: Type.Literal("npc.pool"), npc: Id, pool: Id, max: Type.Integer({ minimum: 1, maximum: 999 }) }, closed),
  /** `notes` replaces the notes of the scene; an empty text clears them. */
  Type.Object(
    { type: Type.Literal("scene.rename"), scene: Id, name: Short, notes: Type.Optional(Type.String({ maxLength: 2000 })) },
    closed,
  ),
  /** Takes the enemies in it away too. */
  Type.Object({ type: Type.Literal("scene.remove"), scene: Id }, closed),
  Type.Object({ type: Type.Literal("npc.down"), npc: Id, down: Type.Boolean() }, closed),
  /** Parts of a scene that say who is near whom. A scene has none until one is added. */
  Type.Object({ type: Type.Literal("zone.add"), scene: Id, name: Short }, closed),
  Type.Object({ type: Type.Literal("zone.remove"), scene: Id, zone: Id }, closed),
  Type.Object({ type: Type.Literal("zone.rename"), scene: Id, zone: Id, name: Short }, closed),
  /** Whether two zones are next to each other. */
  Type.Object({ type: Type.Literal("zone.link"), scene: Id, zone: Id, other: Id, next: Type.Boolean() }, closed),
  /** Where a character is in the current scene; `null` for nowhere said. */
  Type.Object({ type: Type.Literal("character.place"), character: Id, zone: Type.Union([Id, Type.Null()]) }, closed),
  Type.Object(
    { type: Type.Literal("damage.log"), against: Short, npc: Type.Optional(Id), pool: Id, amount: Type.Integer({ minimum: 1, maximum: 999 }) },
    closed,
  ),
  Type.Object({ type: Type.Literal("fact.add"), text: FactText, to: Type.Array(Id, { maxItems: 20 }) }, closed),
  Type.Object({ type: Type.Literal("fact.reveal"), fact: Id, to: Type.Array(Id, { minItems: 1, maxItems: 20 }) }, closed),
  Type.Object({ type: Type.Literal("fact.edit"), fact: Id, text: FactText }, closed),
  /** Only a fact nobody knows can be removed. */
  Type.Object({ type: Type.Literal("fact.remove"), fact: Id }, closed),
  /** Takes a revealed fact from everyone who was told it. */
  Type.Object({ type: Type.Literal("fact.withdraw"), fact: Id }, closed),
  /** Whom the GM has in mind for a fact, or `null` for nobody. A note to themself: it tells nobody anything. */
  Type.Object({ type: Type.Literal("fact.meant"), fact: Id, character: Type.Union([Id, Type.Null()]) }, closed),
  Type.Object({ type: Type.Literal("note.add"), text: Text, audience: Audience_ }, closed),
  Type.Object({ type: Type.Literal("note.share"), note: Id, audience: Audience_ }, closed),
  Type.Object({ type: Type.Literal("note.remove"), note: Id }, closed),
  /** A section of the sender's own character: "intro", "background", "abilities", "items", "attributes" or "pool:<id>". */
  Type.Object(
    { type: Type.Literal("share.set"), section: Type.String({ pattern: "^(intro|background|abilities|items|attributes|pool:[a-z0-9-]+)$" }), audience: Audience_ },
    closed,
  ),
  /** Gear and abilities of a character. A `ref` links to the definition; without it the label is free text. */
  Type.Object(
    {
      type: Type.Literal("entry.add"),
      character: Id,
      kind: Type.Union([Type.Literal("item"), Type.Literal("ability")]),
      label: Short,
      ref: Type.Optional(Id),
      /** What an ability does, or how many of a thing. */
      note: Type.Optional(Text),
    },
    closed,
  ),
  Type.Object(
    { type: Type.Literal("entry.remove"), character: Id, kind: Type.Union([Type.Literal("item"), Type.Literal("ability")]), index: Type.Integer({ minimum: 0 }), label: Short },
    closed,
  ),
  Type.Object({ type: Type.Literal("pool.max"), character: Id, pool: Id, max: Type.Integer({ minimum: 1, maximum: 999 }) }, closed),
  Type.Object({ type: Type.Literal("attribute.set"), character: Id, attribute: Id, value: Type.Union([Type.Integer({ minimum: 0, maximum: 999 }), Type.Null()]) }, closed),
  /** Types a derived value over, or with `null` goes back to what the formula gives. */
  Type.Object({ type: Type.Literal("derived.set"), character: Id, id: Id, value: Type.Union([Type.Integer({ minimum: 0, maximum: 999 }), Type.Null()]) }, closed),
  /** Nothing is rolled: this only says that a test is being made, so reminders can appear. */
  Type.Object(
    {
      type: Type.Literal("test.declare"),
      /** A character, or everyone at the table. */
      who: Type.Union([
        Type.Object({ character: Id }, closed),
        Type.Object({ characters: Type.Array(Id, { minItems: 1, maxItems: 20, uniqueItems: true }) }, closed),
        Type.Object({ table: Type.Literal(true) }, closed),
      ]),
      test: Id,
      skill: Type.Optional(Id),
      /** What the GM calls it, such as the name an adventure gives. Only the GM sets and reads it. */
      name: Type.Optional(Type.String({ minLength: 1, maxLength: MAX_TEST_NAME, pattern: "\\S" })),
    },
    closed,
  ),
  Type.Object(
    { type: Type.Literal("test.outcome"), declared: Id, outcome: Type.Union([Type.Literal("passed"), Type.Literal("failed"), Type.Literal("skipped")]) },
    closed,
  ),
  /** "yes" is "in range" or "do it"; a cost is paid with it. */
  Type.Object({ type: Type.Literal("reminder.answer"), reminder: Id, yes: Type.Boolean() }, closed),
  /** How loud one ability's reminders are for one character. */
  Type.Object(
    {
      type: Type.Literal("reminder.setting"),
      character: Id,
      ability: Id,
      setting: Type.Union([Type.Literal("always"), Type.Literal("quiet"), Type.Literal("off")]),
    },
    closed,
  ),
  /** Writes what an ability reacts to, during play. An empty list silences it. */
  Type.Object({ type: Type.Literal("triggers.set"), ability: Id, triggers: Type.Array(Trigger, { maxItems: 12 }) }, closed),
  /** The parts of a sheet its owner writes. An empty value clears it. */
  Type.Object({ type: Type.Literal("character.name"), character: Id, name: Short }, closed),
  Type.Object(
    {
      type: Type.Literal("character.field"),
      character: Id,
      field: Id,
      value: Type.Union([Type.String({ maxLength: 120 }), Type.Array(Short, { maxItems: 20 })]),
    },
    closed,
  ),
  Type.Object({ type: Type.Literal("character.intro"), character: Id, text: Type.String({ maxLength: 4000 }) }, closed),
  Type.Object(
    {
      type: Type.Literal("character.background"),
      character: Id,
      sections: Type.Array(
        Type.Object(
          {
            heading: Short,
            text: Type.String({ maxLength: 4000 }),
            choices: Type.Optional(
              Type.Array(Type.Object({ text: Type.String({ maxLength: 1000 }), kept: Type.Boolean() }, closed), {
                maxItems: 20,
              }),
            ),
            choose: Type.Optional(Type.Integer({ minimum: 0, maximum: 20 })),
            most: Type.Optional(Type.Integer({ minimum: 1, maximum: 20 })),
            note: Type.Optional(Type.String({ maxLength: 1000 })),
            gmHidden: Type.Optional(Type.Boolean()),
          },
          closed,
        ),
        { maxItems: 20 },
      ),
    },
    closed,
  ),
  /** `null` takes the skill off the sheet. */
  Type.Object(
    {
      type: Type.Literal("skill.set"),
      character: Id,
      skill: Id,
      value: Type.Union([Type.Integer({ minimum: 0, maximum: 999 }), Type.Null()]),
    },
    closed,
  ),
  /** A score the book does not name. */
  Type.Object(
    {
      type: Type.Literal("own.add"),
      character: Id,
      kind: Type.Union([Type.Literal("attribute"), Type.Literal("skill")]),
      label: Short,
      value: Type.Integer({ minimum: 0, maximum: 999 }),
    },
    closed,
  ),
  Type.Object(
    { type: Type.Literal("own.set"), character: Id, id: Id, value: Type.Union([Type.Integer({ minimum: 0, maximum: 999 }), Type.Null()]) },
    closed,
  ),
  Type.Object({ type: Type.Literal("pool.add"), character: Id, label: Short, max: Type.Integer({ minimum: 1, maximum: 999 }) }, closed),
  /** Marks in the record of play: the GM's to set, and anyone's at a table without one. */
  Type.Object({ type: Type.Literal("session.pause") }, closed),
  Type.Object({ type: Type.Literal("session.resume") }, closed),
  /** `note` is a line for the next time, shown to everyone. */
  Type.Object({ type: Type.Literal("session.end"), note: Type.Optional(Text) }, closed),
  /** Starts the next one. `reset` names the pools a person confirmed, out of the view's `resets`. */
  Type.Object({ type: Type.Literal("session.start"), reset: Type.Array(Id, { maxItems: 40, uniqueItems: true }) }, closed),
  Type.Object({ type: Type.Literal("pool.remove"), character: Id, pool: Id }, closed),
  /** A pre-made sheet's owner picks one of the options of its goal block, once. */
  Type.Object({ type: Type.Literal("goal.pick"), character: Id, text: Type.String({ minLength: 1, maxLength: 1000 }) }, closed),
  /** The owner of a sheet of their own says this session's goal: exactly one of the number rolled or the words. */
  Type.Object(
    {
      type: Type.Literal("goal.set"),
      character: Id,
      roll: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
      text: Type.Optional(Type.String({ minLength: 1, maxLength: 1000, pattern: "\\S" })),
    },
    closed,
  ),
  /** The GM's to say, or the owner's while nobody is in the GM's seat; `goal.allow` likewise. */
  Type.Object({ type: Type.Literal("goal.achieve"), character: Id }, closed),
  /** Lets a pre-made pick again, after an achieved goal or a wrong tap. */
  Type.Object({ type: Type.Literal("goal.allow"), character: Id }, closed),
  Type.Object({ type: Type.Literal("undo"), event: Id }, closed),
]);

export type Command = Static<typeof Command>;
export type ShareAudience = Static<typeof Audience_>;
export type Target = Static<typeof Target>;

export interface PoolValue {
  value: number;
  max: number;
  /** The name of a pool the definition does not have. */
  label?: string;
  /** There is no real maximum; `max` only bounds what can be typed. */
  unbounded?: true;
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
  /** Derived values printed on the sheet or typed over; any other follows from its formula. */
  derived?: Record<string, number>;
  abilities: { id: string; label: string; text?: string }[];
  items: { id?: string; label: string; note?: string }[];
  /** Scores the book does not name. */
  own?: { id: string; kind: "attribute" | "skill"; label: string; value: number }[];
  /** Owner-only text such as secrets and objectives. */
  background: BackgroundSection[];
  pools: Record<string, PoolValue>;
  /** How it came to be. Absent on older characters: read it through `originOf`. */
  origin?: "imported" | "entered";
}

export const originOf = ({ origin, background }: Pick<CharacterData, "origin" | "background">): "imported" | "entered" =>
  origin ?? (background.some((section) => section.choices) ? "imported" : "entered");

/** A character being copied in by one phone, which nobody else sees until it is done. */
export interface CharacterDraft extends Omit<CharacterData, "origin"> {
  preset?: string;
}

/**
 * One save of a draft. A part that is named replaces what was saved; the others stay. Another preset,
 * or "" for none, fills the sheet in again.
 */
export type CharacterDraftChange = { name: string } & Partial<
  Pick<CharacterDraft, "preset" | "fields" | "intro" | "attributes" | "skills" | "derived" | "items">
> & {
    abilities?: { id?: string; label: string; text?: string }[];
    own?: { id?: string; kind: "attribute" | "skill"; label: string; value: number }[];
    background?: Pick<BackgroundSection, "heading" | "text" | "choices" | "choose" | "most">[];
    /** Maximums by pool. A pool the definition does not have is named `own-…` and needs a label. */
    pools?: Record<string, { max: number; label?: string }>;
  };

/** What can be read of a character nobody has held yet. Never background, conditions or sharing. */
export interface CharacterPreview
  extends Pick<
    CharacterData,
    "name" | "fields" | "portrait" | "intro" | "attributes" | "skills" | "derived" | "own" | "abilities" | "items"
  > {
  id: string;
  /** Maximums only. */
  pools: Record<string, { max: number; label?: string }>;
}

/**
 * A block of owner-only text. With `choices`, the text holds the kept ones and at least `choose` stay kept.
 * Others, a GM included, get only the kept options, and nothing of a `gmHidden` block.
 */
export interface BackgroundSection {
  heading: string;
  text: string;
  choices?: { text: string; kept: boolean }[];
  choose?: number;
  most?: number;
  note?: string;
  gmHidden?: boolean;
}

export interface CharacterGoal {
  text: string;
  /** Picked from the sheet, or drawn or written for one session. */
  source: "sheet" | "roll" | "typed";
  achieved?: true;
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
  derived?: Record<string, number>;
  abilities?: CharacterData["abilities"];
  own?: CharacterData["own"];
  items?: CharacterData["items"];
  background?: CharacterData["background"];
  /** The owner and the GM only. */
  origin?: CharacterData["origin"];
  /** Only for who may read the goal block: the owner, the GM unless it is hidden from them, others once shared. */
  goal?: CharacterGoal;
  goalsAchieved?: string[];
  /** For a GM who may not read the goal block: how far the goal is, without its words. */
  goalHidden?: "none" | "set" | "achieved";
  /** The owner may pick again. The owner and the GM only. */
  goalAllowed?: true;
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

export interface ReminderView {
  id: string;
  ability: string;
  /** Who is acting. */
  actor: string;
  type: "informational" | "cta";
  text: string;
  /** Present when a person has to say whether the actor is near enough. */
  range?: { distance: number; unit: string };
  cost?: { pool: string; amount: number };
  /** Listed without drawing attention. */
  quiet?: boolean;
}

/** An ability on a sheet the viewer may set reminders up for. */
export interface AbilityRuleView {
  character: string;
  ability: string;
  setting: "always" | "quiet" | "off";
  triggers: Trigger[];
}

export interface TestView {
  id: string;
  character: string;
  test: string;
  skill?: string;
  /** The name of a skill only that character's sheet has. */
  skillName?: string;
  /** What the GM called it. The GM's view only. */
  name?: string;
  outcome?: "passed" | "failed" | "skipped";
  /** This viewer declared it or owns the character. */
  mine: boolean;
}

export interface ZoneView {
  id: string;
  name: string;
  /** The characters in it. */
  characters: string[];
  /** The zones next to it, for those who may change them. */
  next?: string[];
}

export interface SessionView {
  session: {
    number: number;
    status: "open" | "paused" | "ended";
    /** When it was paused or ended. */
    since?: string;
    /** The line left at the end of the session before, or of this one once ended. */
    note?: string;
    /** When the session before ended. */
    lastPlayed?: string;
  };
  /** Pools that go back to their start value when the next session begins, if confirmed. */
  resets: string[];
  /** Open reminders for this viewer's own abilities, oldest first. They stay until answered. */
  reminders: ReminderView[];
  /** The latest declarations this viewer made or is part of; the GM gets all of them. */
  tests: TestView[];
  /** For the viewer's own abilities; the GM gets everyone's. */
  abilityRules: AbilityRuleView[];
  me: { seat: string; kind: "player" | "gm" };
  /** The seats whose phone is connected right now. The GM's view only. */
  connected?: string[];
  hasGm: boolean;
  /** The GM's seat while somebody holds it, so that a note can be addressed to it. */
  gmSeat?: string;
  characters: CharacterView[];
  npcs: NpcView[];
  /** The GM's list; without a GM, everyone's. With a GM, players never learn a scene's name. */
  /** `sealed` marks a scene whose notes this viewer may neither read nor write. */
  scenes: { id: string; name: string; current: boolean; notes?: string; source?: string; sealed?: true }[];
  /** The current scene's zones. */
  zones: ZoneView[];
  sharedPools: Record<string, PoolValue>;
  /** Who last changed each shared pool the viewer sees, by character name or "GM". */
  sharedChanges: Record<string, { by: string; mine: boolean }>;
  /** Who last changed which scene runs. `count` grows with each change and names no scene. */
  sceneChange?: { count: number; by: string; mine: boolean };
  /** Who last moved each character of the current scene, by character id. */
  placeChanges?: Record<string, { by: string; mine: boolean }>;
  /** Grows when the rules of the table changed, so that a phone reads them again. */
  revision?: number;
  /** The viewer's own logged hits; without a GM, the whole party's. */
  tally: TallyView[];
  /** `to` and `meant`, a character, are the GM's alone. */
  facts: { id: string; text: string; to?: string[]; meant?: string }[];
  notes: { id: string; text: string; author: string; audience?: ShareAudience; mine: boolean }[];
}

/** The parts of a system definition a table screen draws from. Never rule entries or entities. */
export interface PublicDefinition {
  system: { id: string; name: string; attribution?: string };
  attributes: SystemDefinition["attributes"];
  pools: (Omit<SystemDefinition["pools"][number], "thresholds"> & {
    thresholds?: { above: number; label: string }[];
  })[];
  conditions: { id: string; label: string; ruleEntry?: string; modifiers?: { target: string; value: number }[] }[];
  testCategories: Pick<
    SystemDefinition["testCategories"][number],
    "id" | "label" | "attribute" | "picksSkill" | "outcomes" | "ruleEntry"
  >[];
  /** Names, and the section that explains them: enough to pick or look one up, never its text or rules. */
  skills: { id: string; label: string; ruleEntry?: string }[];
  abilities: { id: string; label: string; ruleEntry?: string }[];
  items: {
    id: string;
    label: string;
    ruleEntry?: string;
    /** Which of the book's tables it is from, such as "weapon-melee". */
    kind?: string;
    /** What the book's table says of it, by column name. */
    stats?: Record<string, string>;
    /** Labels, not keyword ids. */
    traits?: string[];
    /** The skill a test with it uses. */
    skill?: string;
  }[];
  keywords: { id: string; label: string; ruleEntry?: string }[];
  cardFields: SystemDefinition["cardFields"];
  derived?: SystemDefinition["derived"];
  goal?: SystemDefinition["goal"];
  goalTables?: SystemDefinition["goalTables"];
  /** Ready-made starts for a new character, by name. */
  presets?: { id: string; label: string }[];
}

/** A campaign a phone has joined and not removed. */
export interface RememberedCampaign {
  id: string;
  name: string;
  /** The one the table routes answer for. */
  active: boolean;
  seat: "player" | "gm" | null;
  /** The name of the character in a player's seat. */
  character?: string;
}

/** What a joined device sees before it has a seat, and what names the people at the table. */
export interface Lobby {
  campaign: { id: string; name: string; roomCode: string };
  /** This device entered the GM password, so it may manage the campaign and take the GM seat. */
  manages: boolean;
  /** False only for a campaign from before GM passwords, until the admin sets one. */
  hasPassword: boolean;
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
    /** Somebody has played it before, so a new PIN cannot be set at the claim. */
    played?: true;
    pin: boolean;
    mine?: boolean;
  }[];
}

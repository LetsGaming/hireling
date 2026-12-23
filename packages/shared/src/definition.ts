import { type Static, Type } from "typebox";

/**
 * A system definition is everything the engine knows about one game.
 * Every id is scoped to its own list; references between lists are checked by `validateDefinition`.
 */

const Id = Type.String({ pattern: "^[a-z0-9]+(-[a-z0-9]+)*$" });
const Label = Type.String({ minLength: 1 });
const closed = { additionalProperties: false } as const;

export const Audience = Type.Union([Type.Literal("player"), Type.Literal("gm")]);
export const PoolScope = Type.Union([Type.Literal("entity"), Type.Literal("party"), Type.Literal("gm")]);
export const PoolRole = Type.Union([
  Type.Literal("harm"),
  Type.Literal("own"),
  Type.Literal("party"),
  Type.Literal("gm"),
]);
export const Outcome = Type.Union([Type.Literal("passed"), Type.Literal("failed")]);

const Attribute = Type.Object(
  { id: Id, label: Label, short: Type.Optional(Label), ruleEntry: Type.Optional(Id) },
  closed,
);
const Skill = Type.Object({ id: Id, label: Label, attribute: Id, ruleEntry: Type.Optional(Id) }, closed);

const Threshold = Type.Object(
  {
    /** The state applies when the pool value is greater than this. */
    above: Type.Integer({ minimum: 0 }),
    label: Label,
    ruleEntry: Type.Optional(Id),
  },
  closed,
);

const Pool = Type.Object(
  {
    id: Id,
    label: Label,
    scope: PoolScope,
    role: PoolRole,
    /** Tells apart two pools that share a role on one sheet. */
    mark: Type.Optional(Type.Union([Type.Literal("slash"), Type.Literal("cross")])),
    /** What the value counts, shown beside it, for example "lost" or "held". */
    valueWord: Label,
    min: Type.Integer(),
    max: Type.Optional(Type.Integer()),
    /** The maximum is read from each character instead of the definition. */
    maxFrom: Type.Optional(Type.Literal("sheet")),
    thresholds: Type.Optional(Type.Array(Threshold)),
    ruleEntry: Type.Optional(Id),
    /** Where a new character's value begins. Without it: harm starts empty, everything else full. */
    start: Type.Optional(Type.Union([Type.Literal("full"), Type.Literal("empty")])),
    reset: Type.Union([Type.Literal("none"), Type.Literal("session-start"), Type.Literal("rest")]),
  },
  closed,
);

const Modifier = Type.Object(
  {
    /** An attribute, skill or test category id. */
    target: Id,
    value: Type.Integer(),
  },
  closed,
);

const Condition = Type.Object(
  { id: Id, label: Label, ruleEntry: Type.Optional(Id), modifiers: Type.Optional(Type.Array(Modifier)) },
  closed,
);

const TestCategory = Type.Object(
  {
    id: Id,
    label: Label,
    attribute: Type.Optional(Id),
    /** The player picks a skill after picking this category. */
    picksSkill: Type.Optional(Type.Boolean()),
    ruleEntry: Type.Optional(Id),
    outcomes: Type.Array(Outcome),
  },
  closed,
);

const Setting = Type.Optional(Type.Literal(true));
const Keyword = Type.Object({ id: Id, label: Label, ruleEntry: Type.Optional(Id), setting: Setting }, closed);

const Subject = Type.Union([Type.Literal("owner"), Type.Literal("actor")]);
const Bounds = {
  subject: Type.Optional(Subject),
  id: Id,
  atLeast: Type.Optional(Type.Integer()),
  atMost: Type.Optional(Type.Integer()),
};

/** The declarative predicate vocabulary. `owner` has the ability; `actor` makes the test. */
export const Predicate = Type.Cyclic(
  {
    Predicate: Type.Union([
      Type.Object({ all: Type.Array(Type.Ref("Predicate"), { minItems: 1 }) }, closed),
      Type.Object({ any: Type.Array(Type.Ref("Predicate"), { minItems: 1 }) }, closed),
      Type.Object({ not: Type.Ref("Predicate") }, closed),
      Type.Object({ keyword: Type.Object({ subject: Subject, has: Id }, closed) }, closed),
      Type.Object({ pool: Type.Object(Bounds, closed) }, closed),
      Type.Object({ attribute: Type.Object(Bounds, closed) }, closed),
    ]),
  },
  "Predicate",
);

export const TriggerEvent = Type.Union([
  Type.Object(
    { test: Id, on: Type.Union([Type.Literal("declared"), Type.Literal("passed"), Type.Literal("failed")]) },
    closed,
  ),
  /** Fires when the value of this pool rises above its threshold. */
  Type.Object({ threshold: Id }, closed),
]);

export const TriggerScope = Type.Union([
  Type.Object({ kind: Type.Literal("self") }, closed),
  Type.Object({ kind: Type.Literal("party") }, closed),
  Type.Object(
    { kind: Type.Literal("ally-aura"), range: Type.Number({ exclusiveMinimum: 0 }), unit: Label },
    closed,
  ),
]);

export const Trigger = Type.Object(
  {
    event: TriggerEvent,
    scope: TriggerScope,
    condition: Type.Union([Predicate, Type.Null()]),
    type: Type.Union([Type.Literal("informational"), Type.Literal("cta")]),
    cost: Type.Optional(Type.Object({ pool: Id, amount: Type.Integer({ minimum: 1 }) }, closed)),
    text: Label,
  },
  closed,
);

const Ability = Type.Object(
  {
    id: Id,
    label: Label,
    text: Type.Optional(Type.String()),
    triggers: Type.Array(Trigger),
    ruleEntry: Type.Optional(Id),
    setting: Setting,
  },
  closed,
);

const Item = Type.Object(
  {
    id: Id,
    label: Label,
    kind: Type.Optional(Label),
    traits: Type.Array(Id),
    stats: Type.Optional(Type.Record(Type.String(), Type.String())),
    /** The skill a test with this item uses. */
    skill: Type.Optional(Id),
    ruleEntry: Type.Optional(Id),
    setting: Setting,
  },
  closed,
);

const EntityType = Type.Object(
  { id: Id, label: Label, attributes: Type.Array(Id), pools: Type.Array(Id) },
  closed,
);

const Entity = Type.Object(
  {
    setting: Setting,
    id: Id,
    label: Label,
    type: Id,
    audience: Audience,
    /** A ready-made start a new character may be filled in from. */
    preset: Type.Optional(Type.Literal(true)),
    /** What a ready-made start brings along. */
    abilities: Type.Optional(Type.Array(Id)),
    attributes: Type.Optional(Type.Record(Type.String(), Type.Integer())),
    pools: Type.Optional(Type.Record(Type.String(), Type.Object({ max: Type.Integer({ minimum: 0 }) }, closed))),
    keywords: Type.Array(Id),
  },
  closed,
);

/** A publicly visible field of a character. Every field except the name is optional on a character. */
const CardField = Type.Object(
  {
    id: Id,
    label: Label,
    kind: Type.Union([
      Type.Literal("text"),
      Type.Literal("list"),
      Type.Literal("image"),
      /** Longer text the owner may hide. */
      Type.Literal("intro"),
    ]),
  },
  closed,
);

const Factor = Type.Optional(Type.Integer());
const Term = Type.Union([
  Type.Object({ attribute: Id, factor: Factor }, closed),
  Type.Object({ skill: Id, factor: Factor }, closed),
  /** A card field, read as a number where it holds one. */
  Type.Object({ field: Id, factor: Factor }, closed),
]);

/** Summed and added to `plus`, then halved with halves rounded up, then raised to `min`. */
const Formula = Type.Object(
  {
    terms: Type.Array(Term, { minItems: 1 }),
    plus: Type.Optional(Type.Integer()),
    halve: Type.Optional(Type.Literal(true)),
    min: Type.Optional(Type.Integer()),
  },
  closed,
);

/** A number of a sheet that follows from others. Without a formula it is only ever printed or typed. */
const Derived = Type.Object(
  {
    id: Id,
    label: Label,
    /** The value is the maximum of this pool, not a number of its own. */
    pool: Type.Optional(Id),
    formula: Type.Optional(Formula),
    ruleEntry: Type.Optional(Id),
  },
  closed,
);

/** A personal goal a character may hold, and what achieving it pays. */
const Goal = Type.Object(
  {
    label: Label,
    /** The heading of the sheet block whose options are a pre-made's goals. */
    block: Label,
    pool: Id,
    amount: Type.Integer({ minimum: 1, maximum: 999 }),
    /** The sides of the die rolled to draw a goal from a table. */
    die: Type.Integer({ minimum: 2, maximum: 100 }),
    /** The card field whose value picks the table. */
    field: Id,
  },
  closed,
);

const GoalTable = Type.Object(
  {
    id: Id,
    /** The value of the card field this table is for. */
    value: Label,
    rows: Type.Array(
      Type.Object({ roll: Type.Integer({ minimum: 1, maximum: 100 }), text: Type.String({ minLength: 1, maxLength: 1000 }) }, closed),
    ),
  },
  closed,
);

const Edge = Type.Object(
  {
    type: Type.Union([
      Type.Literal("reference"),
      Type.Literal("triggers"),
      Type.Literal("prerequisite"),
      Type.Literal("modifies"),
    ]),
    to: Id,
  },
  closed,
);

const RuleEntry = Type.Object(
  {
    id: Id,
    title: Label,
    audience: Audience,
    /** Part of the setting chapter, which a campaign may close to players. */
    setting: Type.Optional(Type.Literal(true)),
    /** The section this one is part of. */
    parent: Type.Optional(Id),
    summary: Type.String(),
    text: Type.Optional(Type.String()),
    page: Type.Optional(Type.Integer({ minimum: 1 })),
    pageEnd: Type.Optional(Type.Integer({ minimum: 1 })),
    edges: Type.Array(Edge),
  },
  closed,
);

export const SystemDefinition = Type.Object(
  {
    system: Type.Object(
      {
        id: Id,
        name: Label,
        schemaVersion: Type.Literal("0"),
        /** The notice the licence of the content asks to be shown with it. */
        attribution: Type.Optional(Type.String({ minLength: 1, maxLength: 2000 })),
      },
      closed,
    ),
    attributes: Type.Array(Attribute),
    skills: Type.Array(Skill),
    pools: Type.Array(Pool),
    conditions: Type.Array(Condition),
    testCategories: Type.Array(TestCategory),
    keywords: Type.Array(Keyword),
    abilities: Type.Array(Ability),
    items: Type.Array(Item),
    entityTypes: Type.Array(EntityType),
    entities: Type.Array(Entity),
    cardFields: Type.Array(CardField),
    ruleEntries: Type.Array(RuleEntry),
    derived: Type.Optional(Type.Array(Derived)),
    goal: Type.Optional(Goal),
    goalTables: Type.Optional(Type.Array(GoalTable)),
  },
  closed,
);

export type SystemDefinition = Static<typeof SystemDefinition>;
export type Predicate = Static<typeof Predicate>;
export type Derived = Static<typeof Derived>;
export type DerivedFormula = Static<typeof Formula>;
export type Trigger = Static<typeof Trigger>;
export type Audience = Static<typeof Audience>;

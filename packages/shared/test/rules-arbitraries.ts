import * as fc from "fast-check";
import type { DerivedFormula, Predicate, SystemDefinition, Trigger } from "../src/definition.js";
import type { DerivedSource } from "../src/derived.js";
import type { RuleHappening, RuleMoment, RuleSheet } from "../src/rules/evaluate.js";
import { GRAMMAR, type GrammarNode } from "../src/rules/grammar.js";
import { printNumber } from "../src/rules/print.js";

/** How many cases each property runs. */
export const CASES = Number(process.env["RULES_CASES"] ?? 100_000);

const WORDS_OF_THE_LANGUAGE = ["all", "any", "not", "owner", "actor", "has", "pool", "attribute", "skill", "field"];
const MORE_WORDS = ["self", "party", "when", "ask", "cost", "remind", "test", "threshold", "halve", "min", "on", "for"];
const LONE_HIGH = String.fromCharCode(0xd800);
const LONE_LOW = String.fromCharCode(0xdfff);
const LINE_SEPARATOR = String.fromCharCode(0x2028);

export const anyId = fc.oneof(
  fc.constantFrom(...WORDS_OF_THE_LANGUAGE, ...MORE_WORDS, "2", "0-0", "a", "b"),
  fc.stringMatching(/^[a-z0-9]{1,4}(-[a-z0-9]{1,3}){0,2}$/),
);
export const anyText = fc.oneof(
  fc.string({ minLength: 1 }),
  fc.string({ minLength: 1, unit: "binary" }),
  fc.string({ minLength: 1, unit: "grapheme" }),
  fc.constantFrom('"', "\\", "a\nb", LONE_HIGH, "x" + LONE_LOW, " ", LINE_SEPARATOR, "Add 1d4."),
);
export const anyInteger = fc.oneof(
  fc.integer({ min: -5, max: 5 }),
  fc.integer(),
  fc.constantFrom(-0, 1e21, -1e300, 2 ** 53, Number.MAX_VALUE, -(2 ** 31)),
  fc.double({ noNaN: true, noDefaultInfinity: true }).map(Math.trunc),
);
const anyAmount = fc.oneof(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1 }), fc.constantFrom(1e21, 2 ** 53));
const anyRange = fc.oneof(
  fc.integer({ min: 1, max: 30 }),
  fc.double({ min: Number.MIN_VALUE, noNaN: true, noDefaultInfinity: true }),
  fc.constantFrom(Number.MIN_VALUE, 0.1, 1e-7, 1e21, Number.MAX_VALUE),
);

export interface Parts {
  id: fc.Arbitrary<string>;
  integer: fc.Arbitrary<number>;
  depth: number;
  amount?: fc.Arbitrary<number>;
}

export function predicates({ id, integer, depth }: Parts): fc.Arbitrary<Predicate> {
  const subject = fc.constantFrom("owner" as const, "actor" as const);
  const bounds = fc.record({ subject, id, atLeast: integer, atMost: integer }, { requiredKeys: ["id"] });
  const leaf = fc.oneof(
    fc.record({ keyword: fc.record({ subject, has: id }) }),
    fc.record({ pool: bounds }),
    fc.record({ attribute: bounds }),
  );
  const { predicate } = fc.letrec<{ predicate: unknown }>((tie) => ({
    predicate: fc.oneof(
      { maxDepth: depth },
      leaf,
      fc.record({ all: fc.array(tie("predicate"), { minLength: 1, maxLength: 3 }) }),
      fc.record({ any: fc.array(tie("predicate"), { minLength: 1, maxLength: 3 }) }),
      fc.record({ not: tie("predicate") }),
    ),
  }));
  return predicate as fc.Arbitrary<Predicate>;
}

export function triggers(parts: Parts, text: fc.Arbitrary<string> = anyText): fc.Arbitrary<Trigger> {
  const { id } = parts;
  const event = fc.oneof(
    fc.record({ test: id, on: fc.constantFrom("declared" as const, "passed" as const, "failed" as const) }),
    fc.record({ threshold: id }),
  );
  const scope = fc.oneof(
    fc.constant({ kind: "self" as const }),
    fc.constant({ kind: "party" as const }),
    fc.record({ kind: fc.constant("ally-aura" as const), range: anyRange, unit: text }),
  );
  const condition = fc.option(predicates(parts), { nil: null });
  const cost = fc.record({ pool: id, amount: parts.amount ?? anyAmount });
  return fc.oneof(
    fc.record({ event, scope, condition, type: fc.constant("informational" as const), text }),
    fc.record({ event, scope, condition, type: fc.constant("cta" as const), cost, text }, {
      requiredKeys: ["event", "scope", "condition", "type", "text"],
    }),
  );
}

export function formulas(id: fc.Arbitrary<string>, integer: fc.Arbitrary<number>): fc.Arbitrary<DerivedFormula> {
  const term = fc.oneof(
    fc.record({ attribute: id, factor: integer }, { requiredKeys: ["attribute"] }),
    fc.record({ skill: id, factor: integer }, { requiredKeys: ["skill"] }),
    fc.record({ field: id, factor: integer }, { requiredKeys: ["field"] }),
  );
  return fc.record(
    { terms: fc.array(term, { minLength: 1, maxLength: 4 }), plus: integer, halve: fc.constant(true as const), min: integer },
    { requiredKeys: ["terms"] },
  );
}

export const anyTrigger = triggers({ id: anyId, integer: anyInteger, depth: 3 });
export const anyFormula = formulas(anyId, anyInteger);

function namesOf(predicate: Predicate, into: Record<"pools" | "keywords" | "attributes", Set<string>>): void {
  if ("all" in predicate) for (const p of predicate.all) namesOf(p as Predicate, into);
  else if ("any" in predicate) for (const p of predicate.any) namesOf(p as Predicate, into);
  else if ("not" in predicate) namesOf(predicate.not as Predicate, into);
  else if ("keyword" in predicate) into.keywords.add(predicate.keyword.has);
  else if ("pool" in predicate) into.pools.add(predicate.pool.id);
  else into.attributes.add(predicate.attribute.id);
}

/** The smallest definition that has everything these triggers and formulas name. */
export function hostOf(rules: readonly Trigger[], values: readonly DerivedFormula[] = []): SystemDefinition {
  const names = {
    pools: new Set<string>(),
    keywords: new Set<string>(),
    attributes: new Set<string>(["host"]),
    tests: new Set<string>(),
    skills: new Set<string>(),
    fields: new Set<string>(),
  };
  for (const { event, cost, condition } of rules) {
    if ("test" in event) names.tests.add(event.test);
    else names.pools.add(event.threshold);
    if (cost) names.pools.add(cost.pool);
    if (condition) namesOf(condition, names);
  }
  for (const { terms } of values) {
    for (const term of terms) {
      if ("attribute" in term) names.attributes.add(term.attribute);
      else if ("skill" in term) names.skills.add(term.skill);
      else names.fields.add(term.field);
    }
  }
  const list = <T>(ids: Set<string>, more: (id: string) => T) => [...ids].map((id) => ({ id, label: id, ...more(id) }));
  return {
    system: { id: "host", name: "Host", schemaVersion: "0" },
    attributes: list(names.attributes, () => ({})),
    skills: list(names.skills, () => ({ attribute: "host" })),
    pools: list(names.pools, () => ({
      scope: "entity" as const,
      role: "own" as const,
      valueWord: "held",
      min: 0,
      max: 10,
      reset: "none" as const,
    })),
    conditions: [],
    testCategories: list(names.tests, () => ({ outcomes: ["passed" as const, "failed" as const] })),
    keywords: list(names.keywords, () => ({})),
    abilities: [{ id: "host", label: "Host", triggers: [...rules] }],
    items: [],
    entityTypes: [],
    entities: [],
    cardFields: list(names.fields, () => ({ kind: "text" as const })),
    ruleEntries: [],
    derived: values.map((formula, index) => ({ id: "value-" + index, label: "Value", formula })),
  };
}

const someOf = <T>(ids: readonly string[], value: fc.Arbitrary<T>): fc.Arbitrary<Record<string, T>> =>
  fc.record(Object.fromEntries(ids.map((id) => [id, value])), { requiredKeys: [] }) as fc.Arbitrary<Record<string, T>>;
const idsOf = (list: readonly { id: string }[]): string[] => list.map(({ id }) => id);

/** Sheets and happenings that touch what a definition names, so that its rules are read to the end. */
export function moments(definition: SystemDefinition): fc.Arbitrary<RuleMoment> {
  const score = fc.integer({ min: -2, max: 6 });
  const words = definition.keywords.flatMap(({ id, label }) => [label, label.toUpperCase(), " " + label + " ", id]);
  const sheet: fc.Arbitrary<RuleSheet> = fc.record({
    attributes: someOf(idsOf(definition.attributes), score),
    pools: someOf(idsOf(definition.pools), score),
    keywords: fc.subarray(words),
  });
  const happenings: RuleHappening[] = [
    { test: "no-such-test", on: "declared" },
    ...definition.pools.map(({ id }) => ({ threshold: id })),
    ...definition.testCategories.flatMap(({ id }) =>
      (["declared", "passed", "failed"] as const).map((on) => ({ test: id, on })),
    ),
  ];
  const labels = Object.fromEntries(definition.keywords.map(({ id, label }) => [id, label]));
  return fc
    .tuple(fc.constantFrom(...happenings), sheet, fc.option(sheet, { nil: undefined }))
    .map(([happening, owner, other]) => ({ happening, owner, actor: other ?? owner, labels }));
}

/** What a formula may read, with fields that hold a number and fields that do not. */
export function sources(definition: SystemDefinition): fc.Arbitrary<DerivedSource> {
  const score = fc.integer({ min: -3, max: 12 });
  const written = fc.oneof(
    fc.integer({ min: 0, max: 1200 }).map(String),
    fc.constantFrom(" 7 ", "x", "", "07", "1e2"),
    fc.array(fc.constant("3"), { minLength: 1, maxLength: 2 }),
  );
  return fc.record({
    attributes: someOf(idsOf(definition.attributes), score),
    skills: someOf(idsOf(definition.skills), score),
    fields: someOf(idsOf(definition.cardFields), written),
  });
}

const recurs = (node: GrammarNode): boolean => {
  switch (node.kind) {
    case "ref":
      return node.name === "predicate" || recurs(GRAMMAR[node.name]);
    case "seq":
      return node.parts.some(recurs);
    case "alt":
      return node.options.some(recurs);
    case "opt":
      return recurs(node.part);
    case "list":
      return recurs(node.item);
    default:
      return false;
  }
};

const gap = fc.constantFrom(" ", "  ", "\n", "\t", " \n ");

/** Texts derived from the grammar table itself, so that no form of the language is left out by hand. */
export function sentences(node: GrammarNode, depth = 3): fc.Arbitrary<string> {
  const joined = (parts: fc.Arbitrary<string>[]) =>
    fc.tuple(fc.tuple(...parts), gap).map(([texts, space]) => texts.filter((t) => t !== "").join(space));
  switch (node.kind) {
    case "word":
      return fc.constant(node.word);
    case "punct":
      return fc.constant(node.text);
    case "id":
      return anyId;
    case "string":
      return anyText.map((value) => JSON.stringify(value));
    case "number": {
      const value = node.above !== undefined ? anyRange : node.min !== undefined ? anyAmount : anyInteger;
      return value.map(printNumber);
    }
    case "seq":
      return joined(node.parts.map((part) => sentences(part, depth)));
    case "alt": {
      const options = depth > 0 ? node.options : node.options.filter((option) => !recurs(option));
      return fc.oneof(...options.map((option) => sentences(option, depth)));
    }
    case "opt":
      return fc.oneof(fc.constant(""), sentences(node.part, depth));
    case "list":
      return fc
        .array(sentences(node.item, depth), { minLength: 1, maxLength: 3 })
        .map((items) => items.join(" " + node.separator + " "));
    case "ref":
      return sentences(GRAMMAR[node.name], node.name === "predicate" ? depth - 1 : depth);
  }
}

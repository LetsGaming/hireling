import * as fc from "fast-check";
import { expect, test } from "vitest";
import { calculate } from "../src/derived.js";
import {
  evaluateFormula,
  evaluateRule,
  formulaSize,
  GRAMMAR,
  type GrammarNode,
  parseFormula,
  parseRule,
  type RuleName,
  ruleSize,
  tokenCount,
} from "../src/rules/index.js";
import { CASES, hostOf, moments, sentences, sources } from "./rules-arbitraries.js";

const LONG = 600_000;
const NAMES = Object.keys(GRAMMAR) as RuleName[];

function nodesOf(node: GrammarNode): GrammarNode[] {
  const inner =
    node.kind === "seq" ? node.parts : node.kind === "alt" ? node.options : node.kind === "opt" ? [node.part] : node.kind === "list" ? [node.item] : [];
  return [node, ...inner.flatMap(nodesOf)];
}
const namedIn = (name: RuleName): RuleName[] => nodesOf(GRAMMAR[name]).flatMap((node) => (node.kind === "ref" ? [node.name] : []));

function reachedFrom(name: RuleName): Set<RuleName> {
  const reached = new Set<RuleName>();
  const visit = (from: RuleName) => {
    for (const next of namedIn(from)) {
      if (reached.has(next)) continue;
      reached.add(next);
      visit(next);
    }
  };
  visit(name);
  return reached;
}

test("no part of the grammar leads back to itself, except a condition inside a condition", () => {
  expect(NAMES.filter((name) => reachedFrom(name).has(name))).toEqual(["predicate"]);
});

test("an id names a test, a pool, a keyword, an attribute, a skill or a card field, and never a rule", () => {
  const named = NAMES.flatMap((name) => nodesOf(GRAMMAR[name]).flatMap((node) => (node.kind === "id" ? [node.refers] : [])));
  expect([...new Set(named)].sort()).toEqual(["attribute", "field", "keyword", "pool", "skill", "test"]);
});

test("the language has these words and no other", () => {
  const words = NAMES.flatMap((name) => nodesOf(GRAMMAR[name]).flatMap((node) => (node.kind === "word" ? [node.word] : [])));
  expect([...new Set(words)].sort()).toEqual(
    [
      ["on", "for", "when"],
      ["test", "declared", "passed", "failed", "threshold"],
      ["self", "party", "allies", "within"],
      ["all", "any", "not", "owner", "actor", "has", "pool", "attribute"],
      ["remind", "ask", "cost"],
      ["skill", "field", "halve", "min"],
    ]
      .flat()
      .sort(),
  );
});

test("a rule does one thing, at its end: it reminds, or it asks and may name a cost", () => {
  const { rule, effect } = GRAMMAR;
  expect(rule.kind === "seq" && rule.parts.at(-1)).toEqual({ kind: "ref", name: "effect" });
  expect(NAMES.flatMap(namedIn).filter((name) => name === "effect")).toHaveLength(1);
  const starts = effect.kind === "alt" ? effect.options.map((option) => nodesOf(option)[1]) : [];
  expect(starts).toEqual([
    { kind: "word", word: "remind" },
    { kind: "word", word: "ask" },
  ]);
});

test("nothing repeats but the parts of a condition and the terms of a sum", () => {
  const repeated = NAMES.flatMap((name) => nodesOf(GRAMMAR[name]).flatMap((node) => (node.kind === "list" ? [node.item] : [])));
  expect(repeated).toEqual([
    { kind: "ref", name: "predicate" },
    { kind: "ref", name: "predicate" },
    { kind: "ref", name: "term" },
  ]);
});

test("a rule is decided in no more steps than it has parts, and it has no more parts than words", { timeout: LONG }, async () => {
  let most = 0;
  const cases = sentences(GRAMMAR.rule).chain((text) => {
    const parsed = parseRule(text);
    if (!parsed.ok) throw new Error("the grammar gave a text the parser refuses: " + text);
    return moments(hostOf([parsed.value])).map((moment) => ({ text, rule: parsed.value, moment }));
  });
  await fc.assert(
    fc.property(cases, ({ text, rule, moment }) => {
      const { steps } = evaluateRule(rule, moment);
      const size = ruleSize(rule);
      most = Math.max(most, steps / size);
      return steps <= size && size <= (tokenCount(text) ?? 0);
    }),
    { numRuns: CASES },
  );
  expect(most).toBe(1);
});

test("a formula is worked out in no more steps than it has parts, as the sheet works it out", { timeout: LONG }, async () => {
  const cases = sentences(GRAMMAR.formula).chain((text) => {
    const parsed = parseFormula(text);
    if (!parsed.ok) throw new Error("the grammar gave a text the parser refuses: " + text);
    return sources(hostOf([], [parsed.value])).map((source) => ({ text, formula: parsed.value, source }));
  });
  await fc.assert(
    fc.property(cases, ({ text, formula, source }) => {
      const { value, steps } = evaluateFormula(formula, source);
      const size = formulaSize(formula);
      return Object.is(value, calculate(formula, source)) && steps <= size && size <= (tokenCount(text) ?? 0);
    }),
    { numRuns: CASES },
  );
});

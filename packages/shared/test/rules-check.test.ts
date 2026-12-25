import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { SystemDefinition, Trigger } from "../src/definition.js";
import { checkDefinition, parseRule } from "../src/rules/index.js";
import { validateDefinition } from "../src/validate.js";
import { hostOf } from "./rules-arbitraries.js";

const rule = (text: string): Trigger => {
  const parsed = parseRule(text);
  if (!parsed.ok) throw new Error(text + ": " + parsed.fault.code);
  return parsed.value;
};

/** A definition with a keyword field, a pool that marks a value of 3 as hurt, and the given rules. */
function withRules(texts: string[], change: (definition: SystemDefinition) => SystemDefinition = (d) => d): SystemDefinition {
  const host = hostOf(texts.map(rule));
  const definition = change({
    ...host,
    pools: host.pools.map((pool) => (pool.id === "harm" ? { ...pool, thresholds: [{ above: 3, label: "Hurt" }] } : pool)),
    cardFields: [{ id: "keywords", label: "Keywords", kind: "list" }],
  });
  expect(validateDefinition(definition).ok).toBe(true);
  return definition;
}
const codes = (definition: SystemDefinition): string[] => checkDefinition(definition).map(({ code }) => code);

test.each([
  ['on test save failed for self when owner has warden remind "x"', []],
  ['on test save failed for self when all(pool luck >= 3, pool luck <= 2) remind "x"', ["never-fires"]],
  ['on test save failed for self when all(owner pool luck >= 1, actor pool luck <= 0) remind "x"', ["never-fires"]],
  ['on test save failed for party when all(owner pool luck >= 1, actor pool luck <= 0) remind "x"', []],
  ['on test save failed for self when attribute might >= 1000 remind "x"', ["never-fires"]],
  ['on threshold luck for self remind "x"', ["never-fires"]],
  ['on threshold harm for self remind "x"', []],
  ['on threshold harm for self when pool harm >= 4 remind "x"', ["never-fires"]],
  ['on threshold harm for party when owner pool harm >= 4 remind "x"', []],
  ['on test save failed for self ask "x" cost 1 luck', []],
  ['on test save failed for self ask "x" cost 1000 luck', ["unpayable"]],
  ['on test save failed for self when pool luck <= 0 ask "x" cost 1 luck', ["unpayable"]],
])("%s gives %j", (text, expected) => {
  expect(codes(withRules([text]))).toEqual(expected);
});

test("a keyword nobody can write on a sheet never holds", () => {
  const text = 'on test save failed for self when owner has warden remind "x"';
  expect(codes(withRules([text], (d) => ({ ...d, cardFields: [] })))).toEqual(["never-fires"]);
  const padded = (d: SystemDefinition) => ({ ...d, keywords: [{ id: "warden", label: "Warden " }] });
  expect(codes(withRules([text], padded))).toEqual(["never-fires"]);
});

test("a cost on a pool that no character has cannot be paid", () => {
  const shared = (d: SystemDefinition): SystemDefinition => ({
    ...d,
    pools: d.pools.map((pool) => ({ ...pool, scope: "party", role: "party" })),
  });
  expect(codes(withRules(['on test save failed for self ask "x" cost 1 luck'], shared))).toEqual(["unpayable"]);
});

test("two rules that can ask for the same pool at one happening are found, and two that cannot are not", () => {
  const first = 'on test save failed for self when pool luck >= 2 ask "x" cost 1 luck';
  expect(checkDefinition(withRules([first, 'on test save failed for party ask "y" cost 2 luck']))).toEqual([
    { code: "double-spend", ability: "host", index: 0, other: { ability: "host", index: 1 }, pool: "luck" },
  ]);
  expect(codes(withRules([first, 'on test save failed for self when pool luck <= 1 ask "y" cost 1 luck']))).toEqual([]);
  expect(codes(withRules([first, 'on test save passed for self ask "y" cost 1 luck']))).toEqual([]);
});

test.each(["apps/api/definitions/srd-5-2-1.json", "fixtures/systems/d20-fragment.json"])(
  "%s has no finding",
  (path) => {
    const definition = JSON.parse(readFileSync(new URL("../../../" + path, import.meta.url), "utf8")) as SystemDefinition;
    expect(checkDefinition(definition)).toEqual([]);
  },
);

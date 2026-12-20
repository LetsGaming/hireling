import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { calculate, derivedValues, validateDefinition, type DerivedFormula } from "../src/index.js";

const sheet = { attributes: { grit: 3, nerve: 1 }, skills: { listen: 5 }, fields: { rank: " 2 ", calling: "Warden" } };

test.each<[string, DerivedFormula, number | undefined]>([
  ["adds terms and a constant", { terms: [{ attribute: "grit" }, { skill: "listen" }], plus: -1 }, 7],
  ["applies a factor to a card field that reads as a number", { terms: [{ field: "rank", factor: 2 }, { attribute: "grit" }] }, 7],
  ["halves and rounds up", { terms: [{ skill: "listen" }], halve: true }, 3],
  ["keeps to the minimum", { terms: [{ attribute: "nerve" }], plus: -1, min: 1 }, 1],
  ["needs every attribute", { terms: [{ attribute: "grit" }, { attribute: "wit" }] }, undefined],
  ["needs every skill", { terms: [{ skill: "climb" }] }, undefined],
  ["needs a card field that is a number", { terms: [{ field: "calling" }] }, undefined],
])("a formula %s", (_name, formula, value) => {
  expect(calculate(formula, sheet)).toBe(value);
});

test("a sheet without attributes or skills calculates nothing", () => {
  expect(calculate({ terms: [{ attribute: "grit" }] }, { fields: {} })).toBeUndefined();
});

const derived = [
  { id: "guard", label: "Guard", formula: { terms: [{ attribute: "grit" }] } },
  { id: "pace", label: "Pace" },
  { id: "vigour-max", label: "Vigour", pool: "vigour", formula: { terms: [{ attribute: "grit" }] } },
];

test("a value on the sheet wins over the calculated one, and pool targets are left to the pool", () => {
  expect(derivedValues(derived, { ...sheet, derived: { guard: 9 } })).toEqual([
    { id: "guard", label: "Guard", value: 9, stored: 9, calculated: 3 },
    { id: "pace", label: "Pace" },
  ]);
  expect(derivedValues(derived, sheet)[0]).toEqual({ id: "guard", label: "Guard", value: 3, calculated: 3 });
});

// Tests break the fragment in ways the types forbid.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
const fragment = (): Loose =>
  JSON.parse(readFileSync(new URL("../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8"));

test("a definition may hold derived values, and may leave them out", () => {
  const definition = fragment();
  expect(validateDefinition(definition)).toMatchObject({ ok: true });
  const [attribute] = definition.attributes;
  definition.derived = [
    { id: "guard", label: "Guard", formula: { terms: [{ attribute: attribute.id }], plus: 1, halve: true, min: 1 } },
    { id: "pace", label: "Pace" },
    { id: "most-hits", label: "Hits", pool: definition.pools[0].id, formula: { terms: [{ attribute: attribute.id }] } },
  ];
  expect(validateDefinition(definition)).toMatchObject({ ok: true });
});

test.each([
  ["an unknown attribute", { formula: { terms: [{ attribute: "nope" }] } }, /unknown attributes id "nope"/],
  ["an unknown skill", { formula: { terms: [{ skill: "nope" }] } }, /unknown skills id "nope"/],
  ["an unknown card field", { formula: { terms: [{ field: "nope" }] } }, /unknown cardFields id "nope"/],
  ["an unknown pool", { pool: "nope" }, /unknown pools id "nope"/],
  ["a term naming two things", { formula: { terms: [{ attribute: "a", skill: "b" }] } }, /derived/],
  ["a formula without terms", { formula: { terms: [] } }, /derived/],
])("rejects a derived value with %s", (_name, over, message) => {
  const definition = fragment();
  definition.derived = [{ id: "guard", label: "Guard", ...over }];
  const result = validateDefinition(definition);
  expect(result.ok ? "" : result.errors.join("\n")).toMatch(message);
});

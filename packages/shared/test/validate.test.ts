import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { validateDefinition } from "../src/index.js";

const read = (path: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8"));
// Tests break the fragment in ways the types forbid.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
const fragment = (): Loose => structuredClone(read("fixtures/systems/d20-fragment.json"));

test("accepts the second-system fragment", () => {
  expect(validateDefinition(fragment())).toMatchObject({ ok: true });
});

test.each([
  ["an unknown field", (d: Loose) => (d.pools[0].colour = "red"), /additional properties/],
  ["a duplicate id", (d: Loose) => d.pools.push(d.pools[0]), /duplicate id "hit-points"/],
  ["a trigger on an unknown test", (d: Loose) => (d.abilities[0].triggers[0].event.test = "nope"), /unknown testCategories/],
  ["a cost on an informational trigger", (d: Loose) => (d.abilities[0].triggers[0].cost = { pool: "spell-slots", amount: 1 }), /only a cta/],
  ["a predicate on an unknown keyword", (d: Loose) => (d.abilities[0].triggers[0].condition = { not: { keyword: { subject: "actor", has: "nope" } } }), /unknown keywords/],
  ["a pool without a maximum", (d: Loose) => delete d.pools[0].maxFrom, /no maximum/],
  ["an entity without an audience", (d: Loose) => delete d.entities[0].audience, /audience/],
  ["an edge to nothing", (d: Loose) => (d.ruleEntries[0].edges[0].to = "nope"), /unknown edge target/],
  ["a goal paying into no pool", (d: Loose) => (d.goal.pool = "nope"), /goal: unknown pools id "nope"/],
  ["a goal choosing by no card field", (d: Loose) => (d.goal.field = "nope"), /goal: unknown cardFields id "nope"/],
  ["a goal paying into a pool of the GM's", (d: Loose) => (d.pools[1].scope = "gm"), /goal: pool "[a-z-]+" is the GM's/],
  ["a number twice in a goal table", (d: Loose) => (d.goalTables[0].rows[1].roll = 1), /goal table warden-vows: number 1 twice/],
  ["a number above the die", (d: Loose) => (d.goalTables[0].rows[1].roll = 7), /goal table warden-vows: number 7 is above the die/],
  ["two goal tables for one card value", (d: Loose) => d.goalTables.push({ ...d.goalTables[0], id: "more-vows", value: " warden" }), /goal table more-vows: same card value as "warden-vows"/],
  ["two goal tables of one id", (d: Loose) => d.goalTables.push({ ...d.goalTables[0], value: "Ferrier" }), /duplicate id "warden-vows"/],
])("rejects %s", (_name, mutate, message) => {
  const definition = fragment();
  mutate(definition);
  const result = validateDefinition(definition);
  expect(result.ok ? "" : result.errors.join("\n")).toMatch(message);
});

// The first system's fragment is local data and is absent in CI.
const local = "docs/private/fixtures/systems/wg-fragment.json";
test.skipIf(!existsSync(new URL(`../../../${local}`, import.meta.url)))("accepts the local fragment", () => {
  expect(validateDefinition(read(local))).toMatchObject({ ok: true });
});

test("accepts a definition without a goal kind", () => {
  const definition = fragment();
  delete definition.goal;
  delete definition.goalTables;
  expect(validateDefinition(definition)).toMatchObject({ ok: true });
});

test("describes each problem in parts, beside its sentence", () => {
  const definition = fragment();
  definition.skills[0].attribute = "nope";
  definition.ruleEntries[0].edges[0].to = "gone";
  delete definition.pools[0].maxFrom;
  const result = validateDefinition(definition);
  expect(result.ok ? [] : result.issues).toEqual([
    { code: "unknown-reference", list: "skills", id: "climb", targetLists: ["attributes"], targetId: "nope" },
    { code: "no-maximum", list: "pools", id: "hit-points" },
    {
      code: "unknown-reference",
      list: "ruleEntries",
      id: "frightened",
      targetLists: ["ruleEntries", "testCategories", "conditions"],
      targetId: "gone",
    },
  ]);
});

test("places a shape problem by its path", () => {
  const definition = fragment();
  delete definition.entities[0].audience;
  const result = validateDefinition(definition);
  expect(result.ok ? [] : result.issues).toContainEqual(expect.objectContaining({ code: "shape", path: "/entities/0" }));
});

import { expect, test } from "vitest";
import type { SystemDefinition } from "../src/definition.js";
import { checkDefinition, compileRule, draftRules } from "../src/rules/index.js";
import { validateDefinition } from "../src/validate.js";
import { hostOf } from "./rules-arbitraries.js";

const pool = (id: string, label: string, scope: "entity" | "party" | "gm") => ({
  id,
  label,
  scope,
  role: scope === "entity" ? ("own" as const) : scope,
  valueWord: "held",
  min: 0,
  max: 6,
  reset: "none" as const,
});

const game: SystemDefinition = {
  ...hostOf([]),
  attributes: [{ id: "grit", label: "Grit" }],
  skills: [{ id: "climb", label: "Climb", attribute: "grit" }],
  pools: [pool("spark", "Spark", "entity"), pool("tide", "Tide", "party"), pool("gloom", "Gloom", "gm")],
  conditions: [{ id: "shaken", label: "Shaken" }],
  testCategories: [
    { id: "skill-test", label: "Skill Test", picksSkill: true, outcomes: ["passed", "failed"] },
    { id: "dread-test", label: "Dread Test", outcomes: ["passed", "failed"] },
  ],
  cardFields: [{ id: "keywords", label: "Keywords", kind: "list" }],
  derived: [{ id: "guard", label: "Guard" }],
  abilities: [],
};

const draft = (text: string) => draftRules({ text }, game);

test("a sentence about a test of a whole category becomes a rule, in the book's own words", () => {
  expect(draft("Cost: 20 XP Effect: When you fail a Dread Test, you may take 2 Daze. It is an old habit.")).toEqual({
    rules: ['on test dread-test failed\nfor self\nremind "When you fail a Dread Test, you may take 2 Daze."'],
    missing: [],
  });
  expect(draft("Allies within 10 metres of you gain +2 dice on Dread Tests.").rules).toEqual([
    'on test dread-test declared\nfor allies within 10 "metres"\nremind "Allies within 10 metres of you gain +2 dice on Dread Tests."',
  ]);
  expect(draft("Allies within 10 metres of a lamp you tend gain +2 dice on Dread Tests.").rules).toEqual([
    'on test dread-test declared\nfor party\nremind "Allies within 10 metres of a lamp you tend gain +2 dice on Dread Tests."',
  ]);
});

test("a spend the sentence offers becomes a question with its cost", () => {
  expect(draft("When an ally within 5 metres fails a Skill Test, you may spend 1 Spark.").rules).toEqual([
    [
      "on test skill-test failed",
      'for allies within 5 "metres"',
      "when owner pool spark >= 1",
      'ask "When an ally within 5 metres fails a Skill Test, you may spend 1 Spark." cost 1 spark',
    ].join("\n"),
  ]);
});

test.each([
  ["When you fail a Skill Test to Climb, you do not fall.", ["one-skill", "fiction-moment"]],
  ["When you become Shaken, you may spend 1 Spark to shrug it off.", ["condition", "own-action", "fiction-moment"]],
  ["Your Guard rises by 1.", ["derived-change"]],
  ["Once in a scene, spend 1 Spark to stand up.", ["limit", "own-action"]],
  ["The Keeper may spend 2 Gloom so that the wind rises.", ["gm-pool", "own-action"]],
  ["Whenever you ring, allies gain +1 die on Dread Tests until the round is over.", ["duration", "fiction-moment"]],
  ["Lasts: One scene Effect: Allies add 2 dice to Dread Tests.", ["duration"]],
  ["You roll with 3 dice.", ["not-understood"]],
  ["The bell is older than the guild that keeps it.", []],
])("%s has no rule and needs %j", (text, missing) => {
  expect(draft(text)).toEqual({ rules: [], missing });
});

test("every draft compiles, and the checker refuses one that spends what no character holds", () => {
  const texts = [
    "When you fail a Dread Test, you may spend 1 Spark.",
    "When you fail a Dread Test, you may spend 1 Tide.",
    "You gain 2 dice on Dread Tests and Skill Tests.",
  ];
  const triggers = texts.flatMap((text) =>
    draft(text).rules.map((rule) => {
      const compiled = compileRule(rule, game);
      if (!compiled.ok) throw new Error(rule);
      return compiled.value;
    }),
  );
  const drafted = { ...game, abilities: [{ id: "drafts", label: "Drafts", triggers }] };
  expect(validateDefinition(drafted).ok).toBe(true);
  // The draft asks only an owner who holds the pool, and no character holds a pool of the party.
  expect(checkDefinition(drafted)).toEqual([
    { code: "never-fires", ability: "drafts", index: 1 },
    { code: "unpayable", ability: "drafts", index: 1 },
  ]);
});

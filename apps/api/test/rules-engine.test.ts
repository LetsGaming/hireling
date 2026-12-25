import { evaluateRule } from "@hireling/shared";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { CASES, hostOf, moments, triggers } from "../../../packages/shared/test/rules-arbitraries.js";
import { remindersFor } from "../src/session/reminders.js";
import { emptyState } from "../src/session/state.js";
import { characterOf } from "./rules-fixtures.js";

const few = fc.constantFrom("a", "b", "c");
const cases = triggers({ id: few, integer: fc.integer({ min: -1, max: 5 }), depth: 2 }, fc.constant("x")).chain((rule) => {
  const host = hostOf([rule]);
  const definition = { ...host, keywords: host.keywords.map((k) => ({ ...k, label: "The " + k.id.toUpperCase() })) };
  return fc.tuple(moments(definition), fc.boolean()).map(([moment, asText]) => ({ rule, definition, moment, asText }));
});

test("the session raises a reminder exactly when the rule's own evaluation says so", { timeout: 600_000 }, async () => {
  let raised = 0;
  await fc.assert(
    fc.property(cases, ({ rule, definition, moment, asText }) => {
      const state = emptyState();
      const alone = moment.actor === moment.owner;
      state.characters["owner"] = characterOf(moment.owner, [{ id: "host", label: "Host" }], asText);
      if (!alone) state.characters["other"] = characterOf(moment.actor, [], asText);
      const happening = { ...moment.happening, actor: alone ? "owner" : "other" };
      const reminders = remindersFor(happening, state, definition, () => "id");
      const expected = evaluateRule(rule, moment).value;
      raised += expected ? 1 : 0;
      return reminders.some((reminder) => reminder.owner === "owner") === expected;
    }),
    { numRuns: CASES },
  );
  expect(raised).toBeGreaterThan(CASES / 100);
});

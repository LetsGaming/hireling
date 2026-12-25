import { checkDefinition, type Finding, type Predicate, type SystemDefinition, type Trigger, validateDefinition } from "@hireling/shared";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { CASES, hostOf } from "../../../packages/shared/test/rules-arbitraries.js";
import { crossed, remindersFor } from "../src/session/reminders.js";
import { emptyState } from "../src/session/state.js";
import { characterOf } from "./rules-fixtures.js";

/** Bounds a small search can step past, and the ones at the end of what a sheet holds. */
const bound = fc.oneof(
  { weight: 8, arbitrary: fc.integer({ min: 0, max: 2 }) },
  { weight: 1, arbitrary: fc.constantFrom(-1, 998, 999, 1000) },
);
const VALUES = [undefined, 0, 1, 2, 3, 998, 999];
const LABELS = ["Ward", "ward", "Ward ", " j", "J", "X".repeat(121)];
const OWN_POOL = /^own-[a-z0-9-]{1,60}$/i;
// Trying every state takes minutes at the full count. RULES_CASES=100000 runs it.
const TRIED = process.env["RULES_CASES"] === undefined ? 5_000 : CASES;

function smallRules(other: string): fc.Arbitrary<Trigger> {
  const subject = fc.constantFrom("owner" as const, "actor" as const);
  const pool = fc.constantFrom("p", other);
  const bounds = (id: fc.Arbitrary<string>) => fc.record({ subject, id, atLeast: bound, atMost: bound }, { requiredKeys: ["id"] });
  const leaf: fc.Arbitrary<Predicate> = fc.oneof(
    fc.record({ keyword: fc.record({ subject, has: fc.constantFrom("k", "l") }) }),
    fc.record({ pool: bounds(pool) }),
    fc.record({ attribute: bounds(fc.constant("a")) }),
  );
  const two = fc.tuple(leaf, leaf);
  const condition: fc.Arbitrary<Predicate | null> = fc.oneof(
    fc.constant(null),
    leaf,
    leaf.map((not) => ({ not })),
    two.map((all) => ({ all })),
    two.map((any) => ({ any })),
    two.map((any) => ({ not: { any } })),
  );
  const event = fc.oneof(
    fc.record({ test: fc.constant("t"), on: fc.constantFrom("declared" as const, "passed" as const, "failed" as const) }),
    fc.record({ threshold: pool }),
  );
  const scope = fc.constantFrom<Trigger["scope"]>({ kind: "self" }, { kind: "party" }, { kind: "ally-aura", range: 5, unit: "m" });
  const cost = fc.record({ pool, amount: fc.constantFrom(1, 2, 3, 999, 1000) });
  return fc.oneof(
    fc.record({ event, scope, condition, type: fc.constant("informational" as const), text: fc.constant("-") }),
    fc.record({ event, scope, condition, type: fc.constant("cta" as const), cost, text: fc.constant("-") }),
  );
}

const thresholds = fc.array(fc.constantFrom(0, 1, 2, 998, 999), { maxLength: 2 });
const smallDefinitions = fc.constantFrom("q", "own-q").chain((other) =>
  fc
    .record({
      rules: fc.array(smallRules(other), { minLength: 1, maxLength: 2 }),
      apart: fc.boolean(),
      twin: fc.boolean(),
      marks: fc.tuple(thresholds, thresholds),
      scope: fc.constantFrom("entity" as const, "party" as const, "gm" as const),
      labels: fc.tuple(fc.constantFrom(...LABELS), fc.constantFrom(...LABELS)),
      field: fc.constantFrom("list" as const, "text" as const, "image" as const, undefined),
      start: fc.constantFrom(undefined, -3, 1, 1000),
    })
    .map(({ rules, apart, twin, marks, scope, labels, field, start }): SystemDefinition => {
      const [asking, second] = rules;
      // Often two rules that ask for the same pool at the same event, which chance alone seldom gives.
      const paired =
        twin && asking?.cost && second
          ? [asking, { ...second, event: asking.event, type: "cta" as const, cost: { pool: asking.cost.pool, amount: second.cost?.amount ?? 1 } }]
          : rules;
      const named = paired.map((rule, index) => ({ ...rule, text: "rule " + index }));
      const [first, ...rest] = named;
      const host = hostOf(named);
      const pools = ["p", other].map((id, index) => ({
        id,
        label: id,
        scope: index === 0 ? ("entity" as const) : scope,
        role: "own" as const,
        valueWord: "held",
        min: 0,
        max: 10,
        reset: "none" as const,
        thresholds: (marks[index] ?? []).map((above) => ({ above, label: "Marked" })),
      }));
      return {
        ...host,
        attributes: [{ id: "a", label: "A" }],
        pools,
        keywords: [
          { id: "k", label: labels[0] },
          { id: "l", label: labels[1] },
        ],
        testCategories: [{ id: "t", label: "T", outcomes: ["passed", "failed"] }],
        cardFields: field ? [{ id: "keywords", label: "Keywords", kind: field }] : [],
        abilities:
          apart && first
            ? [
                { id: "one", label: "One", triggers: [first] },
                { id: "two", label: "Two", triggers: rest },
              ]
            : [{ id: "one", label: "One", triggers: named }],
        entityTypes: [{ id: "kind", label: "Kind", attributes: ["a"], pools: [] }],
        entities:
          start === undefined
            ? []
            : [{ id: "made", label: "Made", type: "kind", audience: "player", preset: true, attributes: { a: start }, keywords: [] }],
      };
    }),
);

type Who = "owner" | "other";
interface Slot {
  who: Who;
  kind: "pool" | "attribute" | "keywords";
  id: string;
}

/** Everything of a sheet the rules read, each with every value the search tries. */
function slotsOf(definition: SystemDefinition, rules: Trigger[], alone: boolean): { slot: Slot; values: unknown[] }[] {
  const found = new Map<string, Slot>();
  const add = (subject: "owner" | "actor" | undefined, kind: Slot["kind"], id: string) => {
    const who: Who = alone || subject !== "actor" ? "owner" : "other";
    found.set([who, kind, id].join(" "), { who, kind, id });
  };
  const read = (predicate: Predicate): void => {
    if ("all" in predicate) predicate.all.forEach((p) => read(p as Predicate));
    else if ("any" in predicate) predicate.any.forEach((p) => read(p as Predicate));
    else if ("not" in predicate) read(predicate.not as Predicate);
    else if ("keyword" in predicate) add(predicate.keyword.subject, "keywords", "");
    else if ("pool" in predicate) add(predicate.pool.subject, "pool", predicate.pool.id);
    else add(predicate.attribute.subject, "attribute", predicate.attribute.id);
  };
  for (const { event, cost, condition } of rules) {
    if (condition) read(condition);
    if (cost) add("owner", "pool", cost.pool);
    if ("threshold" in event) add("actor", "pool", event.threshold);
  }
  const hasField = definition.cardFields.some((f) => f.id === "keywords" && (f.kind === "text" || f.kind === "list"));
  const typed = definition.keywords.flatMap((k) => [k.label, k.label.trim()]).filter((word) => /\S/.test(word) && [...word].length <= 120);
  const words = hasField ? [...new Set(typed)] : [];
  const sets = words.reduce<string[][]>((all, word) => all.flatMap((set) => [set, [...set, word]]), [[]]);
  const given = definition.entities.flatMap((e) => (e.preset && e.attributes?.["a"] !== undefined ? [e.attributes["a"]] : []));
  return [...found.values()].map((slot) => {
    if (slot.kind === "keywords") return { slot, values: sets };
    if (slot.kind === "attribute") return { slot, values: [...VALUES, ...given] };
    const held = definition.pools.some((p) => p.id === slot.id && (p.scope === "entity" || OWN_POOL.test(p.id)));
    return { slot, values: held ? VALUES : [undefined] };
  });
}

/** Runs the session's own reminder code on every sheet the slots allow and every happening there is. */
function everyOutcome(
  definition: SystemDefinition,
  rules: Trigger[],
  see: (raised: Set<string>, pools: Record<string, { value: number }>) => void,
): void {
  const abilities = definition.abilities.map(({ id, label }) => ({ id, label }));
  for (const alone of [true, false]) {
    const slots = slotsOf(definition, rules, alone);
    const chosen: unknown[] = [];
    const visit = (index: number): void => {
      const next = slots[index];
      if (next) {
        for (const value of next.values) {
          chosen[index] = value;
          visit(index + 1);
        }
        return;
      }
      const sheet = (who: Who) => {
        const made = { attributes: {} as Record<string, number>, pools: {} as Record<string, number>, keywords: [] as string[] };
        slots.forEach(({ slot }, at) => {
          const value = chosen[at];
          if (slot.who !== who || value === undefined) return;
          if (slot.kind === "keywords") made.keywords = value as string[];
          else if (slot.kind === "pool") made.pools[slot.id] = value as number;
          else made.attributes[slot.id] = value as number;
        });
        return made;
      };
      const state = emptyState();
      state.characters["owner"] = characterOf(sheet("owner"), abilities);
      if (!alone) state.characters["other"] = characterOf(sheet("other"), []);
      const pools = state.characters["owner"].data.pools;
      for (const [actor, character] of Object.entries(state.characters)) {
        const happenings = [
          ...definition.testCategories.flatMap(({ id }) => (["declared", "passed", "failed"] as const).map((on) => ({ test: id, on, actor }))),
          ...definition.pools.flatMap(({ id }) => {
            const held = character.data.pools[id];
            // A change can lift a value to anything up to the most a pool takes.
            return held && crossed(definition, id, held.value, held.max) ? [{ threshold: id, actor }] : [];
          }),
        ];
        for (const happening of happenings) {
          const mine = remindersFor(happening, state, definition, () => "id").filter((r) => r.owner === "owner");
          see(new Set(mine.map((r) => r.text)), pools);
        }
      }
    };
    visit(0);
  }
}

function bruteForce(definition: SystemDefinition): Finding[] {
  const rules = definition.abilities.flatMap((ability) => ability.triggers.map((trigger, index) => ({ ability: ability.id, index, trigger })));
  const findings: Finding[] = [];
  for (const { trigger, ...place } of rules) {
    let fires = false;
    let paid = false;
    everyOutcome(definition, [trigger], (raised, pools) => {
      if (!raised.has(trigger.text)) return;
      fires = true;
      const { cost } = trigger;
      paid ||= cost !== undefined && (pools[cost.pool]?.value ?? -1) >= cost.amount;
    });
    if (!fires) findings.push({ code: "never-fires", ...place });
    if (trigger.cost && !paid) findings.push({ code: "unpayable", ...place });
  }
  rules.forEach(({ trigger, ...place }, at) => {
    for (const { trigger: later, ...other } of rules.slice(at + 1)) {
      const pool = trigger.cost?.pool;
      if (pool === undefined || pool !== later.cost?.pool) continue;
      let both = false;
      everyOutcome(definition, [trigger, later], (raised) => {
        both ||= raised.has(trigger.text) && raised.has(later.text);
      });
      if (both) findings.push({ code: "double-spend", ...place, other, pool });
    }
  });
  return findings;
}

test("the checker finds exactly what trying every state of a small definition finds", { timeout: 3_600_000 }, async () => {
  const seen = { "never-fires": 0, unpayable: 0, "double-spend": 0, none: 0 };
  await fc.assert(
    fc.property(smallDefinitions, (definition) => {
      fc.pre(validateDefinition(definition).ok);
      const found = checkDefinition(definition);
      for (const { code } of found) seen[code] += 1;
      if (found.length === 0) seen.none += 1;
      expect(found).toEqual(bruteForce(definition));
    }),
    { numRuns: TRIED },
  );
  // Every kind of finding, and its absence, must be common enough to have been compared.
  for (const count of Object.values(seen)) expect(count).toBeGreaterThan(TRIED / 100);
  console.log("compared", seen);
});

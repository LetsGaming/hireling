import { readdirSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import type { DerivedFormula, SystemDefinition, Trigger } from "../src/definition.js";
import {
  compileFormula,
  compileRule,
  GRAMMAR,
  parseFormula,
  parseRule,
  printFormula,
  printRule,
  UnprintableRuleError,
} from "../src/rules/index.js";
import { validateDefinition } from "../src/validate.js";
import { anyFormula, anyId, anyText, anyTrigger, CASES, hostOf, sentences } from "./rules-arbitraries.js";

const runs = { numRuns: CASES };
const LONG = 600_000;
const FAULTS = [
  "bad-character",
  "bad-string",
  "unterminated-string",
  "unexpected-token",
  "unexpected-end",
  "bad-id",
  "bad-number",
  "empty-text",
  "out-of-range",
];

const sound = (definition: SystemDefinition): boolean => validateDefinition(definition).ok;
// The generator's objects have no prototype, which is no difference in the data.
const same = (one: unknown, other: unknown): boolean => isDeepStrictEqual(structuredClone(one), structuredClone(other));

test("a trigger of a sound definition reads back from its text as itself", { timeout: LONG }, async () => {
  await fc.assert(
    fc.property(anyTrigger, (trigger) => {
      const parsed = parseRule(printRule(trigger));
      return sound(hostOf([trigger])) && parsed.ok && same(parsed.value, trigger);
    }),
    runs,
  );
});

test("a formula of a sound definition reads back from its text as itself", { timeout: LONG }, async () => {
  await fc.assert(
    fc.property(anyFormula, (formula) => {
      const parsed = parseFormula(printFormula(formula));
      return sound(hostOf([], [formula])) && parsed.ok && same(parsed.value, formula);
    }),
    runs,
  );
});

test("a cost on a trigger that only informs has no text, as the validator has no place for it", { timeout: LONG }, async () => {
  const costly = fc.tuple(anyTrigger, anyId).map(
    ([trigger, pool]): Trigger => ({ ...trigger, type: "informational", cost: { pool, amount: 1 } }),
  );
  await fc.assert(
    fc.property(costly, (trigger) => {
      const refused = validateDefinition(hostOf([trigger]));
      expect(() => printRule(trigger)).toThrow(UnprintableRuleError);
      return !refused.ok && refused.issues.every((issue) => issue.code === "cost-without-action");
    }),
    { numRuns: Math.min(CASES, 10_000) },
  );
});

test("every text of the grammar is a trigger that a definition with its names accepts", { timeout: LONG }, async () => {
  await fc.assert(
    fc.property(sentences(GRAMMAR.rule), (text) => {
      const parsed = parseRule(text);
      if (!parsed.ok) return false;
      const compiled = compileRule(text, hostOf([parsed.value]));
      const again = parseRule(printRule(parsed.value));
      return compiled.ok && again.ok && same(again.value, parsed.value);
    }),
    runs,
  );
});

test("every text of the grammar is a formula that a definition with its names accepts", { timeout: LONG }, async () => {
  await fc.assert(
    fc.property(sentences(GRAMMAR.formula), (text) => {
      const parsed = parseFormula(text);
      if (!parsed.ok) return false;
      const compiled = compileFormula(text, hostOf([], [parsed.value]));
      const again = parseFormula(printFormula(parsed.value));
      return compiled.ok && again.ok && same(again.value, parsed.value);
    }),
    runs,
  );
});

const fewIds = fc.constantFrom("a", "b", "c");
const smallDefinition = fc
  .record({
    names: fc.array(fewIds, { maxLength: 3 }),
    outcomes: fc.subarray(["passed" as const, "failed" as const]),
  })
  .map(({ names, outcomes }): SystemDefinition => {
    const host = hostOf(
      names.flatMap((id): Trigger[] => [
        { event: { test: id, on: "declared" }, scope: { kind: "self" }, condition: { keyword: { subject: "owner", has: id } }, type: "informational", text: "x" },
        { event: { threshold: id }, scope: { kind: "self" }, condition: { attribute: { id } }, type: "informational", text: "x" },
      ]),
      names.map((id) => ({ terms: [{ skill: id }, { field: id }] })),
    );
    return { ...host, testCategories: host.testCategories.map((t) => ({ ...t, outcomes })), abilities: [], derived: [] };
  });
const smallText = (start: "rule" | "formula") =>
  sentences(GRAMMAR[start], 2).chain((text) =>
    fc.array(fewIds, { maxLength: 6 }).map((ids) => {
      // Shorter names, so that a text often names what a small definition has.
      let next = 0;
      return text.replace(/\b(test|threshold|has|pool|attribute|skill|field) [a-z0-9-]+/g, (found, kind: string) =>
        next < ids.length ? kind + " " + ids[next++] : found,
      );
    }),
  );

test("a text and a definition give a trigger the validator accepts, or a refusal with a name", { timeout: LONG }, async () => {
  const seen = new Set<string>();
  await fc.assert(
    fc.property(smallText("rule"), smallDefinition, (text, definition) => {
      const compiled = compileRule(text, definition);
      if (compiled.ok) {
        seen.add("ok");
        const abilities = [{ id: "held", label: "Held", triggers: [compiled.value] }];
        return sound({ ...definition, abilities });
      }
      if (compiled.refusal.kind === "syntax") {
        seen.add("syntax");
        return FAULTS.includes(compiled.refusal.fault.code);
      }
      seen.add(compiled.refusal.issue.code);
      return ["unknown-reference", "missing-outcome"].includes(compiled.refusal.issue.code);
    }),
    runs,
  );
  expect([...seen].sort()).toEqual(["missing-outcome", "ok", "syntax", "unknown-reference"]);
});

test("a text and a definition give a formula the validator accepts, or a refusal with a name", { timeout: LONG }, async () => {
  await fc.assert(
    fc.property(smallText("formula"), smallDefinition, (text, definition) => {
      const compiled = compileFormula(text, definition);
      if (compiled.ok) return sound({ ...definition, derived: [{ id: "held", label: "Held", formula: compiled.value }] });
      return compiled.refusal.kind === "syntax"
        ? FAULTS.includes(compiled.refusal.fault.code)
        : compiled.refusal.issue.code === "unknown-reference";
    }),
    runs,
  );
});

const damaged = fc.oneof(
  fc.string(),
  fc.string({ unit: "binary" }),
  fc
    .tuple(sentences(GRAMMAR.rule, 2), fc.nat(), fc.nat(), fc.oneof(anyText, fc.constantFrom("", '"', "(", ")", ",", "+", "|", "*", ">=", " cost ", " when ")))
    .map(([text, from, length, put]) => {
      const at = from % (text.length + 1);
      return text.slice(0, at) + put + text.slice(at + (length % 4));
    }),
);

test("a damaged text is a trigger the validator accepts or a fault with a name, and never a crash", { timeout: LONG }, async () => {
  await fc.assert(
    fc.property(damaged, (text) => {
      for (const parse of [parseRule, parseFormula]) {
        const parsed = parse(text);
        if (!parsed.ok) {
          if (!FAULTS.includes(parsed.fault.code) || parsed.fault.at < 0 || parsed.fault.at > text.length) return false;
        } else {
          const value = parsed.value;
          const host = "terms" in value ? hostOf([], [value]) : hostOf([value]);
          if (!sound(host)) return false;
        }
      }
      return true;
    }),
    runs,
  );
});

test.each([
  ["bad-character", 'on test a declared for self remind "x" ;', ";"],
  ["bad-string", 'on test a declared for self remind "\\q"', '"\\q'],
  ["unterminated-string", 'on test a declared for self remind "x', '"x'],
  ["unexpected-token", 'on test a declared for self remind "x" cost 1 a', "cost"],
  ["unexpected-token", "on test a declared for everyone", "everyone"],
  ["bad-id", 'on test A declared for self remind "x"', "A"],
  ["bad-number", 'on test a declared for self when pool a >= 1.5 remind "x"', "1.5"],
  ["empty-text", 'on test a declared for self remind ""', '""'],
  ["empty-text", 'on test a declared for allies within 2 "" remind "x"', '""'],
  ["out-of-range", 'on test a declared for self ask "x" cost 0 a', "0 a"],
  ["out-of-range", 'on test a declared for allies within 0 "m" remind "x"', "0"],
])("a text that is not in the language is refused as %s", (code, text, where) => {
  expect(parseRule(text)).toMatchObject({ ok: false, fault: { code, at: text.indexOf(where) } });
});

test("a text that stops early is refused at its end", () => {
  const text = "on test a declared for self";
  expect(parseRule(text)).toMatchObject({ ok: false, fault: { code: "unexpected-end", at: text.length } });
});

const ROOT = new URL("../../../", import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, ROOT), "utf8");
const filesIn = (folder: string, ending: string): string[] =>
  readdirSync(new URL(folder, ROOT))
    .filter((name) => name.endsWith(ending))
    .map((name) => folder + name);

/** A flow mapping of a profile, which holds only plain words and whole numbers. */
function formulasOfProfile(path: string): DerivedFormula[] {
  const text = read(path);
  const found: DerivedFormula[] = [];
  for (let at = text.indexOf("formula:"); at >= 0; at = text.indexOf("formula:", at + 1)) {
    const open = text.indexOf("{", at);
    let depth = 0;
    let end = open;
    do {
      const char = text.charAt(end++);
      depth += char === "{" ? 1 : char === "}" ? -1 : 0;
    } while (depth > 0);
    const json = text.slice(open, end).replace(/[A-Za-z][\w-]*/g, (word) => (word === "true" ? word : JSON.stringify(word)));
    found.push(JSON.parse(json) as DerivedFormula);
  }
  return found;
}

test("every trigger and formula the repository holds reads back as itself", () => {
  const definitions = [...filesIn("apps/api/definitions/", ".json"), ...filesIn("fixtures/systems/", ".json")].map(
    (path) => JSON.parse(read(path)) as SystemDefinition,
  );
  const profiles = filesIn("services/importer/src/hireling_importer/profiles/", ".yaml");
  const mentions = profiles.reduce((count, path) => count + read(path).split("formula:").length - 1, 0);
  const rules = definitions.flatMap((d) => d.abilities.flatMap((a) => a.triggers));
  const values = [
    ...definitions.flatMap((d) => (d.derived ?? []).flatMap((v) => (v.formula ? [v.formula] : []))),
    ...profiles.flatMap(formulasOfProfile),
  ];
  expect({ rules: rules.length, values: values.length, mentions }).toEqual({ rules: 2, values: 13, mentions: 13 });
  for (const rule of rules) expect(parseRule(printRule(rule))).toEqual({ ok: true, value: rule });
  for (const value of values) expect(parseFormula(printFormula(value))).toEqual({ ok: true, value });
  expect(rules.map(printRule)).toMatchInlineSnapshot(`
    [
      "on test saving-throw declared
    for allies within 10 "m"
    when owner has warden
    remind "Add 1d4 to the saving throw if within 10 m."",
      "on test saving-throw failed
    for self
    when owner pool spell-slots >= 1
    ask "Spend 1 spell slot to reroll the saving throw?" cost 1 spell-slots",
    ]
  `);
});

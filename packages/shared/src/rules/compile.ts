import type { DerivedFormula, SystemDefinition, Trigger } from "../definition.js";
import { type Issue, validateDefinition } from "../validate.js";
import { parseFormula, parseRule, type RuleFault } from "./grammar.js";

/** A text is refused for its form, or for what it names in this definition. */
export type Refusal = { kind: "syntax"; fault: RuleFault } | { kind: "definition"; issue: Issue };
export type Compiled<T> = { ok: true; value: T } | { ok: false; refusal: Refusal };

const PROBE = "rule-probe";

function unused(definition: SystemDefinition, list: "abilities" | "derived"): string {
  const taken = new Set((definition[list] ?? []).map((entry) => entry.id));
  let probe = PROBE;
  for (let n = 2; taken.has(probe); n += 1) probe = PROBE + "-" + n;
  return probe;
}

/** What the validator says about one entry put into a definition that is sound without it. */
function issueOf(definition: SystemDefinition, list: "abilities" | "derived", probe: string): Issue | undefined {
  const result = validateDefinition(definition);
  if (result.ok) return undefined;
  return result.issues.find((issue) => issue.code === "shape" || (issue.list === list && issue.id === probe));
}

/** The trigger a text stands for, when the definition has everything it names. */
export function compileRule(source: string, definition: SystemDefinition): Compiled<Trigger> {
  const parsed = parseRule(source);
  if (!parsed.ok) return { ok: false, refusal: { kind: "syntax", fault: parsed.fault } };
  const probe = unused(definition, "abilities");
  const abilities = [...definition.abilities, { id: probe, label: probe, triggers: [parsed.value] }];
  const issue = issueOf({ ...definition, abilities }, "abilities", probe);
  return issue ? { ok: false, refusal: { kind: "definition", issue } } : { ok: true, value: parsed.value };
}

/** The formula a text stands for, when the definition has everything it names. */
export function compileFormula(source: string, definition: SystemDefinition): Compiled<DerivedFormula> {
  const parsed = parseFormula(source);
  if (!parsed.ok) return { ok: false, refusal: { kind: "syntax", fault: parsed.fault } };
  const probe = unused(definition, "derived");
  const derived = [...(definition.derived ?? []), { id: probe, label: probe, formula: parsed.value }];
  const issue = issueOf({ ...definition, derived }, "derived", probe);
  return issue ? { ok: false, refusal: { kind: "definition", issue } } : { ok: true, value: parsed.value };
}
